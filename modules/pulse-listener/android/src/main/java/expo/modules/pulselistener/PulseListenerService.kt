package expo.modules.pulselistener

import android.app.Notification
import android.content.ComponentName
import android.content.pm.PackageManager
import android.net.Uri
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import java.util.concurrent.Executors

/**
 * Receives every notification posted on the phone once the user grants notification access.
 * Callbacks arrive on the main thread, so all work is handed to one background thread.
 */
class PulseListenerService : NotificationListenerService() {
  private val worker = Executors.newSingleThreadExecutor()
  private val labels = HashMap<String, String>()
  private var inserts = 0

  /** Rows for what each chat notification showed last, to notice a message being taken out of it. */
  private val lastShown = HashMap<String, List<Long>>()

  /** `text` has the sender in front in groups; `body` is the message alone; `sent` is the chat app's own time (0 = none). */
  private data class Message(val text: String, val at: Long, val sent: Long = 0, val body: String = text, val sender: String? = null, val image: Uri? = null, val mime: String? = null)

  /** `messages` is filled for chats only: every unread message the app is showing, oldest first. */
  private data class Content(val title: String, val text: String, val latest: String, val messages: List<Message> = emptyList())

  private fun appLabel(pkg: String): String = labels.getOrPut(pkg) {
    try {
      packageManager.getApplicationLabel(packageManager.getApplicationInfo(pkg, 0)).toString()
    } catch (e: PackageManager.NameNotFoundException) {
      pkg
    }
  }

  /**
   * Chat apps use MessagingStyle, where EXTRA_TEXT may only say "3 new messages". Read the messages
   * themselves (with the sender in group chats) so search, rules and code detection see real content.
   */
  private fun contentOf(n: Notification): Content {
    val extras = n.extras
    val style = try {
      NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(n)
    } catch (e: Exception) {
      null
    }
    val newest = style?.messages?.lastOrNull()
    if (style != null && newest != null && (newest.text != null || newest.dataUri != null)) {
      val sender = newest.person?.name?.toString()
      val group = style.isGroupConversation
      val messages = style.messages.mapNotNull { m ->
        val image = m.dataUri?.takeIf { m.dataMimeType?.startsWith("image/") == true }
        val body = m.text?.toString()?.trim().orEmpty().ifEmpty { if (image != null) "\uD83D\uDCF7 Photo" else "" }
        val from = m.person?.name?.toString()?.takeIf { group }
        if (body.isEmpty()) null else Message(if (from != null) "$from: $body" else body, m.timestamp, m.timestamp, body, from, image, m.dataMimeType)
      }
      val conversation = style.conversationTitle?.toString()
      val title = Matching.conversationName((conversation ?: extras.getCharSequence(Notification.EXTRA_TITLE)?.toString() ?: sender ?: "").trim())
      val text = messages.lastOrNull()?.text ?: ""
      return Content(title, text, text, messages)
    }
    val title = (extras.getCharSequence(Notification.EXTRA_TITLE_BIG) ?: extras.getCharSequence(Notification.EXTRA_TITLE))?.toString()?.trim() ?: ""
    val lines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)
    val big = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()
    val plain = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()
    val long = big ?: lines?.takeIf { it.isNotEmpty() }?.joinToString("\n") ?: ""
    val text = Worth.fullText(plain ?: "", long, n.tickerText?.toString() ?: "")
    // Rules match only the newest line, so one "urgent" in an inbox-style thread does not match every update.
    val latest = (lines?.lastOrNull()?.toString() ?: plain ?: text).trim()
    return Content(title, text, latest)
  }

  override fun onNotificationPosted(sbn: StatusBarNotification) {
    worker.execute {
      try {
        handle(sbn)
      } catch (e: Exception) {
        // Never let one malformed notification stop the listener.
      }
    }
  }

  private fun handle(sbn: StatusBarNotification) {
    if (sbn.packageName == packageName) return
    val n = sbn.notification ?: return
    val prefs = Pulse.prefs(this)
    if (!Pulse.savesApp(this, sbn.packageName)) return
    if (n.flags and Notification.FLAG_GROUP_SUMMARY != 0) return
    if (!prefs.getBoolean("includeOngoing", false) && (sbn.isOngoing || n.flags and Notification.FLAG_FOREGROUND_SERVICE != 0)) return
    val whole = contentOf(n)
    if (whole.title.isEmpty() && whole.text.isEmpty()) return
    // "Ali is typing" is over a moment later: leave it out, but keep the real messages around it.
    val said = whole.messages.filter { it.image != null || Worth.ofMessage(sbn.packageName, it.body) != Worth.NOISE }
    if (if (whole.messages.isEmpty()) Worth.of(whole.title, whole.text) == Worth.NOISE else said.isEmpty()) {
      if (quiets(Pulse.match(Pulse.rules(this), sbn.packageName, whole.title, whole.latest, sbn.postTime))) {
        cancelNotification(sbn.key)
        cancelOrphanSummary(sbn)
      }
      return
    }
    val content = if (said.size == whole.messages.size) whole else Content(whole.title, said.last().text, said.last().text, said)
    Pulse.rememberIntent(sbn.key, n.contentIntent)

    val app = appLabel(sbn.packageName)
    val db = PulseDb.get(this)
    // Judge a notification by when it was posted, not by when Android reconnected this listener: one that
    // arrived outside a rule's hours must stay in the shade.
    val postedAt = sbn.postTime
    val chat = content.messages
    val kept = db.recent(sbn.key)
    val shown = if (chat.isEmpty()) listOf(Messages.Shown(content.text, 0)) else chat.map { Messages.Shown(it.text, it.at) }
    // Outside chats, only the "deleted" notice is telling: other notifications change their text all the time.
    val changes = Messages.changes(kept.messages, shown).filter { chat.isNotEmpty() || it.deleted }
    val deleted = changes.filter { it.deleted }.associateBy { it.index }
    val edited = changes.filter { !it.deleted }.map { it.index }
    changes.forEach { recordGone(db, it.kept.id, if (it.deleted) "deleted" else "edited") }

    val fresh: List<Message> = if (chat.isEmpty()) (if (deleted.isEmpty()) listOf(Message(content.text, postedAt)) else emptyList()) else {
      // A notice stands where the deleted message was, so put the original back before looking for new ones.
      val texts = chat.mapIndexed { i, m -> deleted[i]?.kept?.text ?: m.text }
      val repeat = chat.last().at.let { at -> at > kept.lastAt && kept.messages.none { it.at == at } }
      (Matching.unseen(kept.messages.map { it.text }, texts, repeat) + edited).distinct().sorted().filter { it !in deleted }.map { i ->
        val at = if (i == chat.lastIndex || chat[i].at <= 0) postedAt else chat[i].at.coerceIn(minOf(kept.lastAt, postedAt), postedAt)
        chat[i].copy(at = at)
      }
    }

    val rules = Pulse.rules(this)
    fun ruleFor(text: String) = Pulse.match(rules, sbn.packageName, content.title, text, postedAt)
    val newestRule = ruleFor(content.latest)
    // Several chat messages can arrive at once: an urgent one counts even when it is not the last.
    val urgent = if (newestRule?.action == "alert" || chat.isEmpty()) null else fresh.lastOrNull { ruleFor(it.text)?.action == "alert" }
    val rule = urgent?.let { ruleFor(it.text) } ?: newestRule

    val findCodes = prefs.getBoolean("codes", true)
    fun codeIn(text: String) = if (findCodes) Pulse.extractCode(content.title, text) else null
    val newestCode = codeIn(content.latest)
    val state = if (quiets(rule)) "muted" else "shown"
    val ruleName = rule?.name
    val chatName = if (chat.isNotEmpty() || n.category == Notification.CATEGORY_MESSAGE) Matching.conversationName(content.title).ifEmpty { null } else null

    val carried = mutableSetOf<String>()
    val stored = fresh.mapNotNull { message ->
      val code = if (chat.isEmpty()) newestCode else codeIn(message.text)
      val kind = if (chatName != null) Messages.mediaKind(message.body) else null
      val worth = if (chat.isEmpty()) Worth.of(content.title, message.text) else Worth.ofMessage(sbn.packageName, message.body)
      val hint = worth != Worth.READ && message.image == null && code == null
      val entry = PulseDb.Entry(
        sbn.key, sbn.packageName, app, content.title, message.text, n.category, message.at, state, ruleName, code,
        chatName, message.sender, message.sent, kind, if (kind != null) Messages.mediaSeconds(message.body) else null, hint
      )
      val id = db.insert(entry, checkRepost = chat.isEmpty())
      if (id < 0) return@mapNotNull null
      // Android lets us read an attached photo only while the notification is showing, so copy it now.
      if (message.image != null && !Messages.isViewOnce(message.body)) MediaVault.get(this).savePreview(id, sbn.packageName, message.image, message.mime ?: "image/jpeg")
      if (kind != null) carried.add(kind)
      id to code
    }

    // Rules apply even to an unchanged re-post, otherwise a quieted notification would reappear.
    if (state == "muted") {
      if (stored.isEmpty()) db.markQuieted(sbn.key, state, ruleName ?: "Notivault")
      cancelNotification(sbn.key)
      cancelOrphanSummary(sbn)
    }
    if (chat.isNotEmpty()) noticeDropped(db, sbn.key, chat, changes)
    if (stored.isEmpty()) return
    if (carried.isNotEmpty()) MediaVault.get(this).expect(sbn.packageName, carried)
    if (rule?.action == "alert") Pulse.postAlert(this, stored.last().first, sbn.key, app, content.title, urgent?.text ?: content.latest, rule.name)
    // A code found while catching up after a reconnect has usually expired: keep it, but do not announce it.
    val code = stored.mapNotNull { it.second }.lastOrNull()
    if (code != null && System.currentTimeMillis() - postedAt < CODE_FRESH_MS) Pulse.postCode(this, app, code)

    inserts += stored.size
    if (inserts >= 200) {
      inserts = 0
      prune()
    }
    stored.forEach { Pulse.emit(db.byId(it.first)) }
  }

  /** "digest" is what rules made before 2.0 may still say. */
  private fun quiets(rule: Pulse.Rule?): Boolean = rule?.action == "mute" || rule?.action == "digest"

  /** Some apps take a deleted message out of the notification without a word. */
  private fun noticeDropped(db: PulseDb, key: String, chat: List<Message>, changes: List<Messages.Change>) {
    val rows = db.recent(key).messages
    // For each message on show: the one it was before, and the one it is now. Only an edit makes them differ.
    val now = chat.mapIndexedNotNull { i, m ->
      val original = changes.firstOrNull { it.index == i }
      if (original?.deleted == true) return@mapIndexedNotNull original.kept.id to original.kept.id
      val id = (rows.lastOrNull { m.at > 0 && it.at == m.at && it.text == m.text } ?: rows.lastOrNull { it.text == m.text })?.id ?: return@mapIndexedNotNull null
      (original?.kept?.id ?: id) to id
    }
    val gone = Messages.dropped(lastShown[key].orEmpty(), now.map { it.first }).toSet()
    // One that was edited is already marked; its new wording took its place.
    rows.filter { it.id in gone && !it.gone }.forEach { recordGone(db, it.id, "deleted") }
    lastShown[key] = now.map { it.second }
  }

  private fun recordGone(db: PulseDb, id: Long, how: String) {
    if (!db.markGone(id, how, System.currentTimeMillis())) return
    if (how == "deleted") db.byId(id)?.let { Pulse.postDeleted(this, it) }
    Pulse.changed()
  }

  private fun prune() {
    val days = Pulse.prefs(this).getInt("retentionDays", 30)
    if (days > 0) PulseDb.get(this).prune(System.currentTimeMillis() - days * 24L * 60 * 60 * 1000)
    PulseDb.get(this).deleteHints(System.currentTimeMillis() - HINT_DAYS * 24L * 60 * 60 * 1000)
    MediaVault.get(this).pruneSoon()
  }

  /** When every child of a group has been removed, the app's own summary would linger: remove it too. */
  private fun cancelOrphanSummary(sbn: StatusBarNotification) {
    val group = sbn.groupKey ?: return
    val active = try { activeNotifications } catch (e: Exception) { null } ?: return
    val sameGroup = active.filter { it.groupKey == group && it.key != sbn.key }
    if (sameGroup.isNotEmpty() && sameGroup.all { it.notification.flags and Notification.FLAG_GROUP_SUMMARY != 0 }) {
      sameGroup.forEach { cancelNotification(it.key) }
    }
  }

  override fun onNotificationRemoved(sbn: StatusBarNotification, rankingMap: RankingMap, reason: Int) {
    if (sbn.packageName == packageName) return
    val by = when (reason) {
      REASON_CLICK -> "opened"
      REASON_CANCEL, REASON_CANCEL_ALL -> "dismissed"
      REASON_APP_CANCEL, REASON_APP_CANCEL_ALL -> "app"
      REASON_LISTENER_CANCEL -> "pulse"
      REASON_TIMEOUT -> "expired"
      else -> "other"
    }
    val key = sbn.key
    worker.execute {
      try {
        lastShown.remove(key)
        val reason = PulseDb.get(this).markRemoved(key, System.currentTimeMillis(), by)
        // A priority alert goes away with the notification it was raised for.
        if (reason != "pulse") Pulse.cancelAlert(this, key)
      } catch (e: Exception) {
        // Ignore.
      }
    }
  }

  /** Capture what was posted while the listener was disconnected. Duplicates are skipped by the store. */
  override fun onListenerConnected() {
    Pulse.prefs(this).edit().putLong("connectedAt", System.currentTimeMillis()).apply()
    MediaVault.get(this).start()
    val active = try { activeNotifications } catch (e: Exception) { null } ?: return
    active.forEach { sbn -> worker.execute { runCatching { handle(sbn) } } }
    worker.execute { runCatching { prune() } }
  }

  override fun onListenerDisconnected() {
    try {
      requestRebind(ComponentName(this, PulseListenerService::class.java))
    } catch (e: Exception) {
      // The system will rebind when it can.
    }
  }

  override fun onDestroy() {
    worker.shutdown()
    super.onDestroy()
  }

  private companion object {
    /** Alerts with nothing to read lose their use quickly. */
    const val HINT_DAYS = 7
    const val CODE_FRESH_MS = 10 * 60 * 1000L
  }
}
