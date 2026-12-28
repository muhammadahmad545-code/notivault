package expo.modules.pulselistener

/**
 * Decides whether a notification says anything worth keeping. "Ali is typing" is gone a second later, and
 * "Ali sent you a Snap" only says that something is waiting in another app: neither can be read back later.
 * There is no Android in here, so it runs in plain unit tests.
 */
object Worth {
  /** Has something to read: kept with everything else. */
  const val READ = 0
  /** Only points at the app ("sent you a Snap", "commented on DP-12"): listed apart, and opens the app. */
  const val HINT = 1
  /** Over as soon as it is shown ("typing"): not kept at all. */
  const val NOISE = 2

  /** Apps that write such alerts as if they were chat messages. Anywhere else, a chat message is a person's own words. */
  private val WRITES_FOR_PEOPLE = setOf(
    "com.snapchat.android", "com.instagram.android", "com.instagram.barcelona", "com.facebook.orca", "com.facebook.katana", "com.facebook.lite", "com.facebook.mlite",
    "com.zhiliaoapp.musically", "com.ss.android.ugc.trill", "com.discord", "com.linkedin.android", "com.twitter.android", "com.reddit.frontpage", "com.pinterest",
  )

  /** Who did it: a name in front, but not someone writing about themselves ("I sent a photo"). */
  private const val WHO = "(?:(?!(?:i|we|you|he|she|they|it) )[^\\n]{1,60}?:? )?"
  /** What it was about, as long as nothing is quoted: "commented: nice!" says what was said. */
  private const val WHAT = "[^\\n:\"“”«»]{1,80}"
  private const val THING = "(?:snaps?|chats?|messages?|direct messages?|dms?|photos?|pictures?|images?|videos?|voice messages?|voice notes?|audio messages?|stickers?|gifs?|attachments?|files?|links?|reels?|posts?|stor(?:y|ies)|memor(?:y|ies)|locations?)"

  private val NOISE_LINES = listOf(
    "$WHO(?:(?:is|are) )?(?:now )?typing(?: an?(?: new)? (?:chat|message|snap|reply|comment))?",
    "$WHO(?:is|are) recording(?: an?)?(?: (?:audio|voice|video))?(?: (?:message|note|snap))?",
    "checking for (?:new )?(?:messages|mail|emails|notifications)",
    "(?:whatsapp |messages |telegram )?web is (?:currently )?active",
    "(?:connecting|reconnecting|syncing|loading|updating|ringing|calling|waiting for (?:network|connection))",
  ).map(::Regex)

  private val HINT_LINES = listOf(
    "${WHO}sent (?:you )?(?:an? |the |[0-9]+ )?(?:new )?$THING",
    "${WHO}shared (?:an? |[0-9]+ )?(?:new )?$THING(?: with you)?",
    "(?:you have |you've got |you got )?(?:(?:an? |[0-9]+\\+? )(?:new |unread )*|(?:new |unread )+)(?:$THING|notifications?|emails?|mentions?|updates?|alerts?|comments?|replies)(?: (?:from|in) $WHAT)?",
    "${WHO}(?:also )?commented(?: on $WHAT)?",
    "${WHO}(?:added|left|posted) a (?:new )?(?:comment|reply)(?: (?:on|to|in) $WHAT)?",
    "${WHO}replied(?: to (?:you|your|a|the) ?(?:$WHAT)?)?",
    "${WHO}(?:mentioned|tagged) you(?: (?:in|on) $WHAT)?",
    "${WHO}(?:liked|loved|viewed|shared) your $WHAT",
    "${WHO}reacted(?: [^\\n:\"“”a-z]{1,12})?(?: to (?:you|your|a) ?(?:$WHAT)?)?",
    "${WHO}(?:started|is) (?:now )?following you",
    "${WHO}added to (?:his|her|their|your|the) (?:$WHAT)?story",
    "${WHO}(?:updated|edited) [a-z][a-z0-9]+-[0-9]+",
  ).map(::Regex)

  /** One line, lower case, without the emoji and dots around it. */
  private fun plain(line: String): String = line.trim { !it.isLetterOrDigit() }.lowercase().replace('’', '\'').replace(Regex("\\s+"), " ")

  private fun line(plain: String): Int = when {
    plain.length > 160 -> READ
    NOISE_LINES.any { it.matches(plain) } -> NOISE
    HINT_LINES.any { it.matches(plain) } -> HINT
    else -> READ
  }

  /** Every line has to be empty talk before a notification counts as empty. The most useful line decides. */
  fun of(title: String, text: String): Int {
    val name = plain(title)
    // An emoji on its own is an answer, not empty talk.
    if (text.split('\n').any { it.isNotBlank() && plain(it).isEmpty() }) return READ
    val lines = text.split('\n').map(::plain).filter { it.isNotEmpty() && it != name }
    return if (lines.isEmpty()) (if (name.isEmpty()) READ else line(name)) else lines.minOf(::line)
  }

  /** The same for one message of a chat, where the words are normally a person's own. */
  fun ofMessage(pkg: String, body: String): Int = if (pkg in WRITES_FOR_PEOPLE) of("", body) else READ

  /**
   * The fullest text a notification offers. Apps put a short line in one place and the whole comment or
   * email in another, so what the long text lacks is put in front of it. A bare count ("3 new messages") is not.
   */
  fun fullText(short: String, long: String, ticker: String): String {
    fun flat(s: String) = s.replace(Regex("\\s+"), " ").trim().trimEnd('…', '.').trim().lowercase()
    val text = when {
      long.isBlank() -> short
      short.isBlank() || flat(short) in flat(long) || short.trim().first().isDigit() && of("", short) != READ -> long
      flat(long) in flat(short) -> short
      else -> "$short\n$long"
    }.trim()
    // Some apps show "sent you a message" and still announce the words themselves for screen readers.
    return if (text.isNotEmpty() && of("", text) != READ && ticker.trim().count { it == ' ' } >= 2 && of("", ticker) == READ && flat(text) !in flat(ticker)) ticker.trim() else text
  }
}
