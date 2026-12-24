package expo.modules.pulselistener

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Calendar

class MatchingTest {
  private fun rule(id: String, apps: Set<String> = emptySet(), keywords: List<String> = emptyList(), action: String = "mute",
    from: List<String> = emptyList(), except: List<String> = emptyList(), hours: Pair<Int, Int>? = null, exact: Boolean = false) =
    Pulse.Rule(id, id, apps, keywords, action, from, except, hours, exact)

  private fun at(hour: Int, minute: Int) = Calendar.getInstance().apply { set(2026, 11, 9, hour, minute, 0) }.timeInMillis

  @Test fun wholeWordsOnly() {
    assertTrue(Matching.hasWord("mega sale today", "sale"))
    assertTrue(Matching.hasWord("winter sales!", "sale"))
    assertTrue(Matching.hasWord("get 50% off", "% off"))
    assertTrue(Matching.hasWord("paid rs500", "500"))
    assertTrue(Matching.hasWord("آج سیل ہے", "سیل"))
    assertFalse(Matching.hasWord("saleem: hello", "sale"))
    assertFalse(Matching.hasWord("an ideal day", "deal"))
    assertFalse(Matching.hasWord("khalid", "ali"))
    assertFalse(Matching.hasWord("anything", ""))
  }

  @Test fun messageCountIsNotPartOfTheChatName() {
    assertEquals("Family Group", Matching.conversationName("Family Group (3 messages)"))
    assertEquals("Family Group", Matching.conversationName("Family Group (2 new messages): Ali"))
    assertEquals("Class (2019)", Matching.conversationName("Class (2019)"))
  }

  @Test fun everyNewChatMessageIsFoundOnce() {
    assertEquals(listOf(0, 1, 2), Matching.unseen(emptyList(), listOf("a", "b", "c"), true))
    assertEquals(listOf(2, 3), Matching.unseen(listOf("a", "b"), listOf("a", "b", "c", "d"), true))
    assertEquals(listOf(1), Matching.unseen(listOf("a", "b"), listOf("b", "c"), true))
    assertEquals(emptyList<Int>(), Matching.unseen(listOf("a", "b"), listOf("a", "b"), false))
    assertEquals("the same word again", listOf(1), Matching.unseen(listOf("ok"), listOf("ok", "ok"), true))
    assertEquals("the same word after it was dismissed", listOf(0), Matching.unseen(listOf("ok"), listOf("ok"), true))
    assertEquals("an edited message", listOf(1), Matching.unseen(listOf("a", "b"), listOf("a", "b edited"), false))
    assertEquals("a deleted message", emptyList<Int>(), Matching.unseen(listOf("a", "b"), listOf("a"), false))
  }

  @Test fun rulesMatchLikeTheAppsPreview() {
    val rules = listOf(
      rule("a", setOf("com.whatsapp"), listOf("urgent"), "alert"),
      rule("b", setOf("com.whatsapp"), action = "digest"),
      rule("c", keywords = listOf("sale", "offer"), except = listOf("order")),
    )
    assertEquals("a", Pulse.match(rules, "com.whatsapp", "Mom", "URGENT call me")?.id)
    assertEquals("b", Pulse.match(rules, "com.whatsapp", "Group", "lunch?")?.id)
    assertEquals("c", Pulse.match(rules, "com.daraz", "Mega Sale", "50% off")?.id)
    assertNull(Pulse.match(rules, "com.daraz", "Mega Sale", "Your order is on the way"))
    assertNull(Pulse.match(rules, "com.sms", "Saleem", "Salaam"))
    val night = listOf(rule("n", keywords = listOf("ping"), hours = 22 * 60 to 7 * 60))
    assertEquals("n", Pulse.match(night, "x", "ping", "", at(23, 30))?.id)
    assertNull(Pulse.match(night, "x", "ping", "", at(12, 0)))
    val family = listOf(rule("f", from = listOf("family group")))
    assertEquals("f", Pulse.match(family, "x", "Family Group (2 messages)", "hi")?.id)
    assertNull(Pulse.match(family, "x", "Ali", "Family Group says hi"))
    val ali = listOf(rule("ali", from = listOf("ali"), exact = true))
    assertEquals("ali", Pulse.match(ali, "x", "Ali (2 messages)", "hi")?.id)
    assertNull("another Ali is not quieted", Pulse.match(ali, "x", "Ali Khan", "hi"))
  }

  @Test fun codesAreReadLikeTheReferenceInOtpTs() {
    assertEquals("482913", Pulse.extractCode("Google", "G-482913 is your Google verification code."))
    assertEquals("123456", Pulse.extractCode("WhatsApp", "Your WhatsApp code: 123-456"))
    assertEquals("839201", Pulse.extractCode("Bank", "Your OTP for IBFT of Rs.25000 is 839201. Valid for 5 minutes."))
    assertEquals("4410", Pulse.extractCode("Portal", "Your 2026 code is 4410"))
    assertEquals("551902", Pulse.extractCode("Your OTP", "Use 551902 to continue"))
    assertNull(Pulse.extractCode("Ali", "Meet at 1830 near gate 4"))
    assertNull(Pulse.extractCode("Daraz", "Deliver to pin code 54000 tomorrow"))
    assertNull(Pulse.extractCode("Code Club", "See you at 1730 in room 4412"))
  }
}
