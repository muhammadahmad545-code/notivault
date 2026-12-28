package expo.modules.pulselistener

/**
 * Works out what happened to chat messages: deleted, edited, or carrying a voice note or photo.
 * There is no Android in here, so it runs in plain unit tests.
 */
object Messages {
  /** What chat apps put in place of a message its sender deleted, in the languages we know. */
  private val DELETED = listOf(
    "This message was deleted", "This message was deleted by admin", "This message has been deleted", "Message deleted", "Deleted message",
    "This message was unsent", "Unsent a message",
    "یہ پیغام حذف کر دیا گیا", "یہ پیغام حذف کر دیا گیا تھا", "اس پیغام کو حذف کر دیا گیا", "یہ میسج ڈیلیٹ کر دیا گیا",
    "यह संदेश मिटाया गया", "यह मैसेज मिटा दिया गया", "यह संदेश हटा दिया गया था",
    "تم حذف هذه الرسالة", "تم حذف الرسالة", "این پیام حذف شد",
    "Se eliminó este mensaje", "Este mensaje fue eliminado", "Mensagem apagada", "Esta mensagem foi apagada",
    "Ce message a été supprimé", "Diese Nachricht wurde gelöscht", "Questo messaggio è stato eliminato",
    "Pesan ini telah dihapus", "Mesej ini telah dipadamkan", "Bu mesaj silindi", "Данное сообщение удалено", "Это сообщение удалено",
    "এই মেসেজটি ডিলিট করা হয়েছে",
  ).map(::plain).toSet()

  /** Letters only at both ends, lower case: drops "🚫 ", quotes and full stops around the sentence. */
  private fun plain(text: String): String = text.trim { !it.isLetter() }.lowercase()

  /** True for the notice itself, also with a sender in front ("Ali: This message was deleted"). */
  fun isDeletedNotice(text: String): Boolean {
    if (text.length > 160) return false
    if (plain(text) in DELETED || plain(text.substringAfter(": ")) in DELETED) return true
    return plain(text.substringAfter(": ")).startsWith("this message was deleted by admin")
  }

  /** `id` is the stored row, `at` the time the chat app gave the message (0 = not known). */
  data class Kept(val id: Long, val text: String, val at: Long, val gone: Boolean = false)
  data class Shown(val text: String, val at: Long)
  data class Change(val index: Int, val kept: Kept, val deleted: Boolean)

  /**
   * Compares what a chat notification shows now with what is stored (oldest first), and finds stored
   * messages that were replaced by a "deleted" notice or by new wording. A message keeps its time when
   * that happens, so the time decides; without one, a notice is placed by its neighbours in the list.
   */
  fun changes(kept: List<Kept>, shown: List<Shown>): List<Change> {
    val out = mutableListOf<Change>()
    val texts = shown.map { it.text }
    shown.forEachIndexed { i, s ->
      val notice = isDeletedNotice(s.text)
      val sameTime = if (s.at > 0) kept.filter { it.at == s.at } else emptyList()
      if (sameTime.any { it.text == s.text }) return@forEachIndexed
      // Two messages can share a second: one that is still shown has not been replaced.
      val replaced = sameTime.filter { k -> !isDeletedNotice(k.text) && shown.none { it.at == k.at && it.text == k.text } }
      val original = replaced.firstOrNull { !it.gone } ?: replaced.firstOrNull() ?: if (notice) byPosition(kept, texts, i) else null
      if (original != null && out.none { it.kept.id == original.id }) out.add(Change(i, original, notice))
    }
    return out
  }

  private fun byPosition(kept: List<Kept>, texts: List<String>, i: Int): Kept? {
    val stored = kept.map { it.text }
    val before = (i - 1 downTo 0).firstOrNull { !isDeletedNotice(texts[it]) && texts[it] in stored }
    val after = (i + 1 until texts.size).firstOrNull { !isDeletedNotice(texts[it]) && texts[it] in stored }
    val at = when {
      before != null -> stored.lastIndexOf(texts[before]) + (i - before)
      after != null -> stored.lastIndexOf(texts[after]) - (after - i)
      texts.all(::isDeletedNotice) -> stored.size - (texts.size - i)
      else -> return null
    }
    return kept.getOrNull(at)?.takeIf { !isDeletedNotice(it.text) && it.text !in texts }
  }

  /**
   * Some apps drop a deleted message from the notification instead of leaving a notice. Given the
   * messages shown before and now, returns the ones taken out. Old messages also fall off the front
   * when new ones arrive, and a list with nothing in common is a fresh start: neither is a deletion.
   */
  fun dropped(before: List<Long>, now: List<Long>): List<Long> {
    val still = now.toSet()
    val first = before.indexOfFirst { it in still }
    if (first < 0) return emptyList()
    val grew = now.any { it !in before }
    return before.filterIndexed { i, id -> id !in still && (!grew || i > first) }
  }

  // ---- voice notes, photos, videos, documents ---------------------------------------------------

  const val VOICE = "voice"
  const val AUDIO = "audio"
  const val PHOTO = "photo"
  const val VIDEO = "video"
  const val DOCUMENT = "document"

  private val MARKS = listOf(
    "\uD83C\uDFA4" to VOICE, "\uD83C\uDF99" to VOICE, // microphone, studio microphone
    "\uD83C\uDFB5" to AUDIO, "\uD83C\uDFA7" to AUDIO, // note, headphones
    "\uD83D\uDCF7" to PHOTO, "\uD83D\uDCF8" to PHOTO, // camera
    "\uD83C\uDFA5" to VIDEO, "\uD83D\uDCF9" to VIDEO, // film camera, video camera
    "\uD83D\uDCC4" to DOCUMENT, "\uD83D\uDCCE" to DOCUMENT, // page, paperclip
  )
  private val WORDS = listOf(
    Regex("(?i)^voice (message|note)\\b.*") to VOICE,
    Regex("(?i)^(photo|image)$") to PHOTO,
    Regex("(?i)^video( note)?( \\([0-9:]+\\))?$") to VIDEO,
  )
  private val ONCE = Regex("(?i)view once|\u2460|1\uFE0F?\u20E3")
  private val LENGTH = Regex("\\(([0-9]{1,3}):([0-9]{2})\\)")

  fun isViewOnce(body: String) = ONCE.containsMatchIn(body)

  /** What a chat message says it carries ("🎤 Voice message (0:12)"), or null. View-once media is left alone. */
  fun mediaKind(body: String): String? {
    val text = body.trim()
    if (isViewOnce(text)) return null
    return MARKS.firstOrNull { text.startsWith(it.first) }?.second ?: WORDS.firstOrNull { it.first.matches(text) }?.second
  }

  /** "(0:12)" -> 12. */
  fun mediaSeconds(body: String): Int? = LENGTH.find(body)?.let { it.groupValues[1].toInt() * 60 + it.groupValues[2].toInt() }

  /** Which kind of file a WhatsApp media folder holds. Other folders (stickers, statuses...) are not saved. */
  fun folderKind(name: String): String? = when {
    !name.startsWith("WhatsApp") -> null
    name.endsWith("Voice Notes") -> VOICE
    name.endsWith("Audio") -> AUDIO
    name.endsWith("Images") -> PHOTO
    name.endsWith("Video") || name.endsWith("Video Notes") -> VIDEO
    name.endsWith("Documents") -> DOCUMENT
    else -> null
  }

  /** What a file from any other app's folder is, by its type. */
  fun fileKind(name: String, mime: String?): String = when {
    mime == "audio/ogg" || name.endsWith(".opus", true) || name.endsWith(".oga", true) -> VOICE
    mime?.startsWith("audio/") == true -> AUDIO
    mime?.startsWith("image/") == true -> PHOTO
    mime?.startsWith("video/") == true -> VIDEO
    else -> DOCUMENT
  }

  /** A chat message still waiting for its file. */
  data class Waiting(val id: Long, val chat: String, val kind: String, val at: Long, val seconds: Int?)
  data class Link(val id: Long, val sure: Boolean)

  private const val EARLY_MS = 90_000L
  private const val NEAR_MS = 3 * 60_000L
  private const val LATE_MS = 24 * 60 * 60_000L

  /**
   * Which message a saved file belongs to. WhatsApp names files without the sender, so this goes by
   * kind, time and length, and gives no answer when two chats fit equally well. `sure` is only for a
   * voice note whose length matches; everything else is shown to the user as "probably".
   */
  fun match(kind: String, at: Long, seconds: Int?, waiting: List<Waiting>): Link? {
    fun sameLength(w: Waiting) = seconds != null && w.seconds != null && Math.abs(seconds - w.seconds) <= 1
    val possible = waiting.filter { w ->
      w.kind == kind && at - w.at in -EARLY_MS..LATE_MS && (sameLength(w) || seconds == null || w.seconds == null)
    }
    val near = possible.filter { at - it.at <= NEAR_MS }
    val exact = near.filter(::sameLength)
    if (exact.size == 1) return Link(exact[0].id, true)
    val pool = exact.ifEmpty { near }
    // Several from one chat arrive in order, so the oldest one waiting comes first.
    if (pool.isNotEmpty()) return if (pool.map { it.chat }.distinct().size == 1) Link(pool.minByOrNull { it.at }!!.id, false) else null
    // Downloaded later: only an exact length says enough.
    return possible.filter(::sameLength).singleOrNull()?.let { Link(it.id, false) }
  }

  /** One or a few files gone is a deletion; many at once is the user freeing up space in WhatsApp. */
  fun isCleanUp(gone: Int): Boolean = gone > 5
}
