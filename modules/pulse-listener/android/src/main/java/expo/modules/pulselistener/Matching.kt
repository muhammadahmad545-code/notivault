package expo.modules.pulselistener

/** Text comparison with no Android in it, so it runs in plain unit tests. */
object Matching {
  /** 1 = a letter with upper and lower case, 2 = a digit, 0 = anything else (spaces, punctuation, Urdu, Arabic...). */
  private fun kind(c: Char): Int = when {
    c in '0'..'9' -> 2
    c.lowercaseChar() != c.uppercaseChar() -> 1
    else -> 0
  }

  private fun joined(a: Char?, b: Char?): Boolean = a != null && b != null && kind(a) != 0 && kind(a) == kind(b)

  /**
   * True when `word` appears in `text` as whole words, so "sale" finds "Sale!" and "sales" but not
   * "Saleem". Both must be lower case. Same as hasWord in src/lib/rules.ts: keep the two in step.
   */
  fun hasWord(text: String, word: String): Boolean {
    if (word.isEmpty()) return false
    var i = text.indexOf(word)
    while (i >= 0) {
      val end = i + word.length
      val startOk = !joined(text.getOrNull(i - 1), word.first())
      val endOk = listOf("", "s", "es").any { plural ->
        text.startsWith(plural, end) &&
          !joined(if (plural.isEmpty()) word.last() else plural.last(), text.getOrNull(end + plural.length)) &&
          (plural.isEmpty() || kind(word.last()) == 1)
      }
      if (startOk && endOk) return true
      i = text.indexOf(word, i + 1)
    }
    return false
  }

  private val messageCount = Regex("(?i)\\s*\\([0-9]+\\s+(?:new\\s+)?(?:messages?|msgs?)\\)\\s*(?::.*)?$")

  /** "Family Group (3 messages)" -> "Family Group": the count changes with every message, the chat does not. */
  fun conversationName(title: String): String = messageCount.replace(title, "").trim().ifEmpty { title }

  /**
   * A chat app re-posts its whole list of unread messages for every new one, and several can arrive in
   * one update. Returns the positions in `shown` that are not stored yet, oldest first.
   *
   * `stored` holds the texts already kept for this chat, oldest first. `repeat` says the newest message
   * is later than everything stored: then the same words again ("ok", "ok") are a new message.
   */
  fun unseen(stored: List<String>, shown: List<String>, repeat: Boolean): List<Int> {
    if (shown.isEmpty()) return emptyList()
    if (stored.isEmpty()) return shown.indices.toList()
    val overlap = (minOf(stored.size, shown.size) downTo 1).firstOrNull { k -> stored.takeLast(k) == shown.take(k) } ?: 0
    val anchor = if (overlap > 0) overlap else shown.lastIndexOf(stored.last()) + 1
    val fresh = if (anchor > 0) (anchor until shown.size).toList() else shown.indices.filter { shown[it] !in stored }
    return if (fresh.isEmpty() && repeat) listOf(shown.lastIndex) else fresh
  }
}
