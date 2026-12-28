package expo.modules.pulselistener

import expo.modules.pulselistener.Messages.Kept
import expo.modules.pulselistener.Messages.Shown
import expo.modules.pulselistener.Messages.Waiting
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class MessagesTest {
  private val gone = "🚫 This message was deleted"
  private val kept = listOf(Kept(1, "hi", 1000), Kept(2, "secret", 2000), Kept(3, "bye", 3000))

  @Test fun deletedNoticesAreRecognised() {
    assertTrue(Messages.isDeletedNotice("This message was deleted"))
    assertTrue(Messages.isDeletedNotice(gone))
    assertTrue(Messages.isDeletedNotice("Ali: $gone."))
    assertTrue(Messages.isDeletedNotice("This message was deleted by admin Sara"))
    assertTrue(Messages.isDeletedNotice("یہ پیغام حذف کر دیا گیا"))
    assertFalse(Messages.isDeletedNotice("I think this message was deleted yesterday"))
    assertFalse(Messages.isDeletedNotice("ok"))
    assertFalse(Messages.isDeletedNotice(""))
  }

  @Test fun aNoticeFindsTheMessageItReplaced() {
    val byTime = Messages.changes(kept, listOf(Shown("hi", 1000), Shown(gone, 2000), Shown("bye", 3000)))
    assertEquals(listOf(2L), byTime.map { it.kept.id })
    assertTrue(byTime[0].deleted)
    val byPlace = Messages.changes(kept, listOf(Shown("hi", 0), Shown(gone, 0), Shown("bye", 0)))
    assertEquals(listOf(2L), byPlace.map { it.kept.id })
    assertEquals("only one message, deleted", listOf(3L), Messages.changes(kept, listOf(Shown(gone, 0))).map { it.kept.id })
    assertEquals("first in the list", listOf(1L), Messages.changes(kept, listOf(Shown(gone, 0), Shown("secret", 0), Shown("bye", 0))).map { it.kept.id })
  }

  @Test fun aNoticeForAMessageNeverSeenMatchesNothing() {
    assertEquals(emptyList<Messages.Change>(), Messages.changes(emptyList(), listOf(Shown(gone, 5000))))
    assertEquals(emptyList<Messages.Change>(), Messages.changes(kept, listOf(Shown("bye", 3000), Shown(gone, 4000))))
  }

  @Test fun editsKeepTheOriginal() {
    val edit = Messages.changes(kept, listOf(Shown("hi", 1000), Shown("nothing", 2000), Shown("bye", 3000)))
    assertEquals(listOf(2L), edit.map { it.kept.id })
    assertFalse(edit[0].deleted)
    assertEquals("two messages in one second are not an edit", emptyList<Messages.Change>(),
      Messages.changes(listOf(Kept(1, "a", 1000)), listOf(Shown("a", 1000), Shown("b", 1000))))
  }

  @Test fun messagesTakenOutOfTheListAreDeletions() {
    assertEquals(listOf(2L), Messages.dropped(listOf(1, 2, 3), listOf(1, 3)))
    assertEquals(listOf(3L), Messages.dropped(listOf(1, 2, 3), listOf(1, 2)))
    assertEquals("old ones fall off the front", emptyList<Long>(), Messages.dropped(listOf(1, 2, 3), listOf(2, 3, 4)))
    assertEquals("deleted while another arrived", listOf(2L), Messages.dropped(listOf(1, 2, 3), listOf(1, 3, 4)))
    assertEquals("a chat read and started again", emptyList<Long>(), Messages.dropped(listOf(1, 2), listOf(9)))
  }

  @Test fun mediaIsReadFromTheMessage() {
    assertEquals("voice", Messages.mediaKind("🎤 Voice message (0:12)"))
    assertEquals(12, Messages.mediaSeconds("🎤 Voice message (0:12)"))
    assertEquals(75, Messages.mediaSeconds("🎤 وائس میسج (1:15)"))
    assertEquals("photo", Messages.mediaKind("📷 Photo"))
    assertEquals("photo", Messages.mediaKind("📷 our new house"))
    assertEquals("video", Messages.mediaKind("🎥 Video (0:31)"))
    assertEquals("document", Messages.mediaKind("📄 invoice.pdf"))
    assertNull(Messages.mediaKind("Photo day is on Friday"))
    assertNull("view once is left alone", Messages.mediaKind("📷 View once photo"))
    assertNull(Messages.mediaKind("Lunch?"))
  }

  @Test fun onlyMediaFoldersAreRead() {
    assertEquals("voice", Messages.folderKind("WhatsApp Voice Notes"))
    assertEquals("voice", Messages.folderKind("WhatsApp Business Voice Notes"))
    assertEquals("photo", Messages.folderKind("WhatsApp Images"))
    assertEquals("video", Messages.folderKind("WhatsApp Video Notes"))
    assertNull(Messages.folderKind(".Statuses"))
    assertNull(Messages.folderKind("WhatsApp Stickers"))
    assertNull(Messages.folderKind("WhatsApp Profile Photos"))
  }

  @Test fun filesOfOtherAppsGoByTheirType() {
    assertEquals("photo", Messages.fileKind("IMG_1.jpg", "image/jpeg"))
    assertEquals("voice", Messages.fileKind("voice_1.ogg", "audio/ogg"))
    assertEquals("audio", Messages.fileKind("song.mp3", "audio/mpeg"))
    assertEquals("video", Messages.fileKind("clip.mp4", "video/mp4"))
    assertEquals("document", Messages.fileKind("invoice.pdf", "application/pdf"))
    assertEquals("document", Messages.fileKind("unknown", null))
  }

  @Test fun filesFindTheirMessage() {
    val t = 10_000_000L
    val ali = Waiting(1, "Ali", "voice", t, 12)
    val sara = Waiting(2, "Sara", "voice", t + 5_000, 40)
    assertEquals(Messages.Link(1, true), Messages.match("voice", t + 2_000, 12, listOf(ali, sara)))
    assertEquals("rounding", Messages.Link(2, true), Messages.match("voice", t + 6_000, 41, listOf(ali, sara)))
    assertNull("a voice note of another length is not theirs", Messages.match("voice", t, 25, listOf(ali, sara)))
    assertEquals("downloaded hours later", Messages.Link(1, false), Messages.match("voice", t + 7_200_000, 12, listOf(ali, sara)))
    assertNull("the wrong kind", Messages.match("photo", t, null, listOf(ali)))
    val p1 = Waiting(3, "Ali", "photo", t, null)
    val p2 = Waiting(4, "Ali", "photo", t + 1_000, null)
    val p3 = Waiting(5, "Sara", "photo", t + 1_000, null)
    assertEquals("a photo is only probable", Messages.Link(3, false), Messages.match("photo", t + 3_000, null, listOf(p1)))
    assertEquals("an album keeps its order", Messages.Link(3, false), Messages.match("photo", t + 3_000, null, listOf(p2, p1)))
    assertNull("two chats fit: do not guess", Messages.match("photo", t + 3_000, null, listOf(p1, p3)))
    assertNull("a file from before the message", Messages.match("photo", t - 600_000, null, listOf(p1)))
  }
}
