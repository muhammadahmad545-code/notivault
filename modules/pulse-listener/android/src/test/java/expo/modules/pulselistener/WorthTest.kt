package expo.modules.pulselistener

import org.junit.Assert.assertEquals
import org.junit.Test

class WorthTest {
  private fun check(expected: Int, vararg texts: String) = texts.forEach { assertEquals(it, expected, Worth.of("Ali", it)) }

  @Test fun typingIsNotKept() {
    check(Worth.NOISE, "Ali is typing…", "is typing...", "typing…", "Ali is typing a chat", "Checking for new messages", "WhatsApp Web is currently active")
    assertEquals("only a title", Worth.NOISE, Worth.of("Ali is typing…", ""))
  }

  @Test fun alertsThatOnlyPointAtTheAppAreHints() {
    check(
      Worth.HINT, "sent you a Snap", "Ali sent you a Snap 👻", "sent you a Chat", "Sara sent a photo.", "Sara sent 3 photos", "You have 3 new messages", "2 new messages",
      "New message", "New Chat from Ali", "rabia commented on DP-2345", "Rabia Khan commented on your post", "Rabia mentioned you in a comment", "Omar liked your photo",
      "Omar reacted ❤️ to your message", "Omar started following you", "Hina added to their story", "Rabia updated DP-2345", "Rabia replied to your comment",
    )
    assertEquals("several at once", Worth.HINT, Worth.of("Snapchat", "Ali sent you a Snap\nSara is typing…"))
  }

  @Test fun anythingWithContentIsKept() {
    check(
      Worth.READ, "Lunch at 2 tomorrow?", "Rabia commented on DP-2345: please check the login page", "Rabia commented on DP-2345\nPlease check the login page",
      "Rabia commented: “looks good”", "Missed call from Ali", "I sent you a photo", "I am typing this on the bus", "Your code is 482913", "PKR 1,500.00 debited from your A/C",
      "Rabia changed the status of DP-2345 to Done", "Ali sent you Rs 2,000", "Weekend deals inside", "ok", "👍", "Ali sent you a Snap\nand here is the caption",
    )
    assertEquals(Worth.READ, Worth.of("New message", "👍"))
    assertEquals(Worth.READ, Worth.of("", ""))
  }

  @Test fun peoplesOwnWordsAreNeverJudged() {
    assertEquals(Worth.READ, Worth.ofMessage("com.whatsapp", "typing…"))
    assertEquals(Worth.READ, Worth.ofMessage("com.whatsapp", "new message"))
    assertEquals(Worth.HINT, Worth.ofMessage("com.snapchat.android", "sent you a Snap"))
    assertEquals(Worth.NOISE, Worth.ofMessage("com.snapchat.android", "is typing…"))
    assertEquals(Worth.READ, Worth.ofMessage("com.instagram.android", "see you at 5"))
  }

  @Test fun theFullestTextIsKept() {
    assertEquals("the whole email", "Invoice\nPlease pay by Friday", Worth.fullText("Invoice", "Invoice\nPlease pay by Friday", ""))
    assertEquals("cut short", "Please pay the invoice by Friday", Worth.fullText("Please pay the…", "Please pay the invoice by Friday", ""))
    assertEquals("two halves", "Login page is broken\nI can reproduce it", Worth.fullText("Login page is broken", "I can reproduce it", ""))
    assertEquals("who commented, and what", "Rabia commented on DP-2345\nI can reproduce it", Worth.fullText("Rabia commented on DP-2345", "I can reproduce it", ""))
    assertEquals("a count adds nothing", "Ali: hi\nSara: yes", Worth.fullText("2 new messages", "Ali: hi\nSara: yes", ""))
    assertEquals("Rabia: I can reproduce it", Worth.fullText("New comment", "", "Rabia: I can reproduce it"))
    assertEquals("New comment", Worth.fullText("New comment", "", "Jira"))
    assertEquals("hello", Worth.fullText("hello", "", "Ali: hello"))
  }
}
