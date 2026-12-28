package expo.modules.pulselistener

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import org.json.JSONArray
import org.json.JSONObject

/** Settings, rules, one-time-code detection, reminders and Notivault's own notifications. */
object Pulse {
  private const val PREFS = "pulse"
  const val CHANNEL_ALERTS = "pulse_alerts"
  const val CHANNEL_CODES = "pulse_codes"
  const val CHANNEL_DELETED = "pulse_deleted"

  @Volatile var listener: ((Map<String, Any?>) -> Unit)? = null
  /** Told when something already saved changed: a message was deleted, a file was saved. */
  @Volatile var changeListener: (() -> Unit)? = null

  fun changed() {
    changeListener?.invoke()
  }

  fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  /** Android's own notices (USB, charging, screenshots) come from here, not from an app. */
  private val SYSTEM = setOf("android", "com.android.systemui")

  /** Whether the user wants notifications of this app saved. Same as saves in src/lib/savedApps.ts. */
  fun savesApp(context: Context, pkg: String): Boolean {
    if (pkg in SYSTEM) return false
    val o = try { JSONObject(prefs(context).getString("savedApps", null) ?: return true) } catch (e: Exception) { return true }
    fun has(list: String) = o.optJSONArray(list)?.let { a -> (0 until a.length()).any { a.optString(it) == pkg } } ?: false
    return if (o.optString("mode") == "chosen") has("chosen") else !has("off")
  }

  /** What tapping each notification opens. Android does not let these be stored, so they last until a restart. */
  private val intents = object : LinkedHashMap<String, PendingIntent>(64, 0.75f, true) {
    override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, PendingIntent>) = size > 400
  }

  fun rememberIntent(key: String, intent: PendingIntent?) {
    if (intent != null) synchronized(intents) { intents[key] = intent }
  }

  /**
   * Opens what the notification itself would have opened, or else the app it came from. False when the
   * app is gone or has no screen of its own.
   */
  fun openSource(context: Context, key: String, pkg: String): Boolean {
    val intent = synchronized(intents) { intents[key] }
    // Something that is not a screen might be stopped from opening one, and nobody would be told.
    if (intent != null && (Build.VERSION.SDK_INT < 31 || intent.isActivity)) {
      val options = if (Build.VERSION.SDK_INT >= 34) {
        android.app.ActivityOptions.makeBasic().setPendingIntentBackgroundActivityStartMode(android.app.ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED).toBundle()
      } else null
      try {
        intent.send(context, 0, null, null, null, null, options)
        return true
      } catch (e: PendingIntent.CanceledException) {
        synchronized(intents) { intents.remove(key) }
      }
    }
    val launch = context.packageManager.getLaunchIntentForPackage(pkg) ?: return false
    return try {
      context.startActivity(launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      true
    } catch (e: Exception) {
      false
    }
  }

  data class Rule(
    val id: String,
    val name: String,
    val apps: Set<String>,
    val keywords: List<String>,
    val action: String,
    /** Sender or chat name, matched against the title. */
    val from: List<String> = emptyList(),
    /** The rule does not apply when the notification contains any of these. */
    val except: List<String> = emptyList(),
    /** Minutes of the day the rule applies (start, end); null = all day. */
    val hours: Pair<Int, Int>? = null,
    /** `from` is the full name of one chat, so quieting "Ali" leaves "Ali Khan" alone. */
    val exact: Boolean = false,
  )

  private fun words(o: JSONObject, key: String): List<String> =
    o.optJSONArray(key)?.let { a -> (0 until a.length()).map { a.optString(it).trim().lowercase() }.filter { it.isNotEmpty() } } ?: emptyList()

  fun rules(context: Context): List<Rule> {
    val array = try { JSONArray(prefs(context).getString("rules", "[]")) } catch (e: Exception) { return emptyList() }
    val out = mutableListOf<Rule>()
    for (i in 0 until array.length()) {
      val o = array.optJSONObject(i) ?: continue
      if (!o.optBoolean("enabled", true)) continue
      val apps = o.optJSONArray("apps")?.let { a -> (0 until a.length()).map { a.optString(it) }.toSet() } ?: emptySet()
      val h = o.optJSONObject("hours")
      val hours = if (h != null && h.has("start") && h.has("end")) h.optInt("start") to h.optInt("end") else null
      out.add(Rule(o.optString("id"), o.optString("name", "Rule"), apps, words(o, "keywords"), o.optString("action", "mute"), words(o, "from"), words(o, "except"), hours, o.optBoolean("exact", false)))
    }
    return out
  }

  /** Same as rules.ts matchRule: apps, sender and keywords match, no exception word, inside its hours. */
  fun match(rules: List<Rule>, pkg: String, title: String, text: String, at: Long = System.currentTimeMillis()): Rule? {
    val haystack = "$title\n$text".lowercase()
    val sender = title.lowercase()
    val chat = Matching.conversationName(title).lowercase()
    val cal = java.util.Calendar.getInstance().apply { timeInMillis = at }
    val minute = cal.get(java.util.Calendar.HOUR_OF_DAY) * 60 + cal.get(java.util.Calendar.MINUTE)
    return rules.firstOrNull { rule ->
      (rule.apps.isEmpty() || pkg in rule.apps) &&
        (rule.from.isEmpty() || rule.from.any { if (rule.exact) chat == it else Matching.hasWord(sender, it) }) &&
        (rule.keywords.isEmpty() || rule.keywords.any { Matching.hasWord(haystack, it) }) &&
        rule.except.none { Matching.hasWord(haystack, it) } &&
        (rule.hours == null || inWindow(rule.hours.first, rule.hours.second, minute))
    }
  }

  private fun inWindow(start: Int, end: Int, minute: Int): Boolean =
    start != end && (if (start < end) minute in start until end else minute >= start || minute < end)

  private val trigger = Regex("(?i)(?:^|[^a-z])(code|otp|one[- ]time|verification|verify|passcode|pin|token)(?![a-z])")
  private val titleTrigger = Regex("(?i)(otp|verification|one[- ]time|passcode|security code)")
  private val postal = Regex("(?i)\\bpin\\s*code\\b")
  private val candidate = Regex("([0-9]{4,8}|[0-9]{3}[- ][0-9]{3})")
  private val moneyBefore = Regex("(?i)(rs\\.?|pkr|usd|\\$|amount|amt|of rs\\.?)\\s*$")

  /** Same rules as src/lib/otp.ts, which is the tested reference. Keep the two in step. */
  fun extractCode(title: String, text: String): String? {
    val body = postal.replace(text) { " ".repeat(8) }
    val triggers = trigger.findAll(body).map { it.range.first + it.value.length / 2.0 }.toList()
    if (triggers.isEmpty() && !titleTrigger.containsMatchIn(title)) return null
    data class Candidate(val code: String, val start: Int, val end: Int)
    val candidates = candidate.findAll(body).mapNotNull { m ->
      val start = m.range.first
      val end = m.range.last + 1
      val before = body.substring(maxOf(0, start - 2), start)
      val after = body.substring(end, minOf(body.length, end + 2))
      if (Regex("[0-9][- ]?$").containsMatchIn(before) || Regex("^[- ]?[0-9]").containsMatchIn(after)) return@mapNotNull null
      if (moneyBefore.containsMatchIn(body.substring(maxOf(0, start - 8), start))) return@mapNotNull null
      if (Regex("^[.,][0-9]").containsMatchIn(after)) return@mapNotNull null
      Candidate(m.value.replace(Regex("[- ]"), ""), start, end)
    }.toList()
    val nonYears = candidates.filter { !(it.code.length == 4 && it.code.toInt() in 1900..2099) }
    val pool = if (nonYears.isNotEmpty()) nonYears else candidates
    if (pool.isEmpty()) return null
    if (triggers.isEmpty()) return pool.first().code
    fun distance(c: Candidate) = triggers.minOf { t -> minOf(Math.abs(t - c.start), Math.abs(t - c.end)) }
    return pool.minByOrNull { distance(it) }?.code
  }

  fun ensureChannels(context: Context) {
    if (Build.VERSION.SDK_INT < 26) return
    val nm = context.getSystemService(NotificationManager::class.java)
    // Creating a channel that exists only refreshes its name and description; the user's choices stay.
    nm.createNotificationChannel(NotificationChannel(CHANNEL_ALERTS, "Priority alerts", NotificationManager.IMPORTANCE_HIGH).apply {
      description = "Reminders, and notifications your Notivault rules mark as important"
    })
    nm.createNotificationChannel(NotificationChannel(CHANNEL_CODES, "One-time codes", NotificationManager.IMPORTANCE_HIGH).apply {
      description = "Copy verification codes with one tap"
    })
    nm.createNotificationChannel(NotificationChannel(CHANNEL_DELETED, "Deleted messages", NotificationManager.IMPORTANCE_LOW).apply {
      description = "Tells you when someone deletes a message that Notivault kept"
    })
    // Digests were removed in 2.0.
    nm.deleteNotificationChannel("pulse_digest")
  }

  /** "Ali deleted a message". The message itself is only shown inside the app, behind the app lock. */
  fun postDeleted(context: Context, row: Map<String, Any?>) {
    if (!prefs(context).getBoolean("deletedAlerts", true) || !canNotify(context)) return
    ensureChannels(context)
    val id = (row["id"] as Double).toLong()
    val chat = (row["chat"] ?: row["title"]) as String
    val sender = row["sender"] as String?
    val title = if (sender != null) "$sender deleted a message in $chat" else "$chat deleted a message"
    val notification = NotificationCompat.Builder(context, CHANNEL_DELETED)
      .setSmallIcon(context.applicationInfo.icon)
      .setContentTitle(title)
      .setContentText("Notivault kept it. Tap to see it.")
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setAutoCancel(true)
      .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
      .apply { openApp(context, "n/$id", ("deleted:$id").hashCode())?.let { setContentIntent(it) } }
      .build()
    try {
      NotificationManagerCompat.from(context).notify(("deleted:$id").hashCode(), notification)
    } catch (e: SecurityException) {
      // Ignore: the user turned notifications off.
    }
  }

  private fun openApp(context: Context, route: String, request: Int): PendingIntent? {
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
    launch.data = android.net.Uri.parse("pulse://$route")
    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    return PendingIntent.getActivity(context, request, launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }

  private fun canNotify(context: Context) = NotificationManagerCompat.from(context).areNotificationsEnabled()

  fun postCode(context: Context, app: String, code: String) {
    if (!canNotify(context)) return
    ensureChannels(context)
    val copy = PendingIntent.getBroadcast(
      context, code.hashCode(),
      Intent(context, CopyCodeReceiver::class.java).putExtra("code", code),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    )
    val notification = NotificationCompat.Builder(context, CHANNEL_CODES)
      .setSmallIcon(context.applicationInfo.icon)
      .setContentTitle("Code $code")
      .setContentText("From $app · tap Copy")
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setTimeoutAfter(10 * 60 * 1000L)
      .setAutoCancel(true)
      .setContentIntent(copy)
      .addAction(0, "Copy", copy)
      .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
      .setPublicVersion(
        NotificationCompat.Builder(context, CHANNEL_CODES)
          .setSmallIcon(context.applicationInfo.icon)
          .setContentTitle("Verification code received")
          .setContentText("Unlock to view")
          .build()
      )
      .build()
    try {
      NotificationManagerCompat.from(context).notify(CopyCodeReceiver.NOTIFICATION_ID, notification)
    } catch (e: SecurityException) {
      // Notifications were revoked between the check and the post.
    }
  }

  /** Stable id per source notification, so updates replace the alert instead of stacking. */
  fun alertId(key: String): Int = ("alert:" + key).hashCode()

  fun cancelAlert(context: Context, key: String) {
    NotificationManagerCompat.from(context).cancel(alertId(key))
  }

  fun postAlert(context: Context, id: Long, key: String, app: String, title: String, text: String, ruleName: String) {
    if (!canNotify(context)) return
    ensureChannels(context)
    val notification = NotificationCompat.Builder(context, CHANNEL_ALERTS)
      .setSmallIcon(context.applicationInfo.icon)
      .setContentTitle(title.ifEmpty { app })
      .setContentText(text)
      .setSubText("$app · $ruleName")
      .setStyle(NotificationCompat.BigTextStyle().bigText(text))
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setAutoCancel(true)
      .apply { openApp(context, "n/$id", alertId(key))?.let { setContentIntent(it) } }
      .build()
    try {
      NotificationManagerCompat.from(context).notify(alertId(key), notification)
    } catch (e: SecurityException) {
      // Ignore: the user turned notifications off.
    }
  }

  // ---- remind me later ---------------------------------------------------------------------------

  /** Pending reminders are kept in prefs so they can be re-armed after a reboot. */
  @Synchronized
  private fun saveReminders(context: Context, list: JSONArray) {
    prefs(context).edit().putString("reminders", list.toString()).apply()
  }

  @Synchronized
  fun pendingReminders(context: Context): JSONArray = try { JSONArray(prefs(context).getString("reminders", "[]")) } catch (e: Exception) { JSONArray() }

  @Synchronized
  fun addReminder(context: Context, id: Long, at: Long, app: String, title: String, text: String) {
    val list = pendingReminders(context)
    val next = JSONArray()
    for (i in 0 until list.length()) list.optJSONObject(i)?.let { if (it.optLong("id") != id) next.put(it) }
    next.put(JSONObject().put("id", id).put("at", at).put("app", app).put("title", title).put("text", text))
    saveReminders(context, next)
    scheduleReminder(context, id, at, app, title, text)
  }

  @Synchronized
  fun removeReminder(context: Context, id: Long) {
    val list = pendingReminders(context)
    val next = JSONArray()
    for (i in 0 until list.length()) list.optJSONObject(i)?.let { if (it.optLong("id") != id) next.put(it) }
    saveReminders(context, next)
  }

  /** When this notification will be brought back, or null when no reminder is set. */
  fun reminderAt(context: Context, id: Long): Long? {
    val list = pendingReminders(context)
    return (0 until list.length()).mapNotNull { list.optJSONObject(it) }.firstOrNull { it.optLong("id") == id }?.optLong("at")
  }

  /** Forgets a reminder: its saved text, its alarm and, if it already fired, its notification. */
  fun cancelReminder(context: Context, id: Long) {
    removeReminder(context, id)
    val intent = Intent(context, ReminderReceiver::class.java)
    PendingIntent.getBroadcast(context, ("remind:$id").hashCode(), intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_NO_CREATE)?.let {
      context.getSystemService(AlarmManager::class.java).cancel(it)
      it.cancel()
    }
    NotificationManagerCompat.from(context).cancel(("remind:$id").hashCode())
  }

  fun cancelAllReminders(context: Context) {
    val list = pendingReminders(context)
    (0 until list.length()).mapNotNull { list.optJSONObject(it)?.optLong("id") }.forEach { cancelReminder(context, it) }
  }

  fun rearmReminders(context: Context) {
    val now = System.currentTimeMillis()
    val list = pendingReminders(context)
    for (i in 0 until list.length()) {
      val r = list.optJSONObject(i) ?: continue
      // Overdue ones (phone was off) fire right away.
      scheduleReminder(context, r.optLong("id"), maxOf(r.optLong("at"), now + 2000), r.optString("app"), r.optString("title"), r.optString("text"))
    }
  }

  fun scheduleReminder(context: Context, id: Long, at: Long, app: String, title: String, text: String) {
    val intent = Intent(context, ReminderReceiver::class.java)
      .putExtra("id", id).putExtra("app", app).putExtra("title", title).putExtra("text", text)
    val pending = PendingIntent.getBroadcast(context, ("remind:$id").hashCode(), intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    val alarms = context.getSystemService(AlarmManager::class.java)
    if (Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
    else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
  }

  fun postReminder(context: Context, id: Long, app: String, title: String, text: String) {
    if (!canNotify(context)) return
    ensureChannels(context)
    val notification = NotificationCompat.Builder(context, CHANNEL_ALERTS)
      .setSmallIcon(context.applicationInfo.icon)
      .setContentTitle("Reminder: ${title.ifEmpty { app }}")
      .setContentText(text)
      .setSubText(app)
      .setStyle(NotificationCompat.BigTextStyle().bigText(text))
      .setAutoCancel(true)
      .apply { openApp(context, "n/$id", ("open:$id").hashCode())?.let { setContentIntent(it) } }
      .build()
    try {
      NotificationManagerCompat.from(context).notify(("remind:$id").hashCode(), notification)
    } catch (e: SecurityException) {
      // Ignore.
    }
  }

  fun emit(row: Map<String, Any?>?) {
    if (row != null) listener?.invoke(row)
  }
}
