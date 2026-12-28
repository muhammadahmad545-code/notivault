package expo.modules.pulselistener

import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper

/** Local store for captured notifications and saved media, with a full-text index over app, title and text. */
class PulseDb private constructor(context: Context) : SQLiteOpenHelper(context, "pulse.db", null, 4) {

  override fun onConfigure(db: SQLiteDatabase) {
    db.enableWriteAheadLogging()
  }

  override fun onCreate(db: SQLiteDatabase) {
    db.execSQL(
      """
      CREATE TABLE notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nkey TEXT NOT NULL,
        package TEXT NOT NULL,
        app TEXT NOT NULL,
        title TEXT NOT NULL,
        text TEXT NOT NULL,
        category TEXT,
        posted_at INTEGER NOT NULL,
        removed_at INTEGER,
        removed_by TEXT,
        state TEXT NOT NULL,
        rule_name TEXT,
        code TEXT
      )
      """.trimIndent()
    )
    db.execSQL("CREATE INDEX idx_posted ON notifications (posted_at DESC)")
    db.execSQL("CREATE INDEX idx_package ON notifications (package, posted_at DESC)")
    db.execSQL("CREATE INDEX idx_key ON notifications (nkey, posted_at DESC)")
    createFts(db)
    db.execSQL("ALTER TABLE notifications ADD COLUMN starred INTEGER NOT NULL DEFAULT 0")
    addMessages(db)
    addHints(db)
  }

  /** Version 4: hint = 1 for an alert with nothing to read ("sent you a Snap"), which is listed apart. */
  private fun addHints(db: SQLiteDatabase) {
    db.execSQL("ALTER TABLE notifications ADD COLUMN hint INTEGER NOT NULL DEFAULT 0")
    db.execSQL("CREATE INDEX idx_hint ON notifications (hint, posted_at DESC)")
  }

  /** For rows saved before hints were told apart. msg_at is set only for messages of a chat. */
  private fun isHint(pkg: String, title: String, text: String, sender: String?, inChat: Boolean, code: String?): Boolean = code == null &&
    (if (inChat) Worth.ofMessage(pkg, if (sender != null) text.removePrefix("$sender: ") else text) else Worth.of(title, text)) != Worth.READ

  /**
   * Version 3: chats, deleted and edited messages, and saved media.
   * chat = the chat's name (null for anything that is not a chat); sender = who wrote it, in a group;
   * msg_at = the chat app's own time for the message; gone = 'deleted' or 'edited'.
   * A media row with no path is a file that was removed here on purpose, kept so it is not saved again.
   */
  private fun addMessages(db: SQLiteDatabase) {
    for (column in listOf("chat TEXT", "sender TEXT", "msg_at INTEGER", "gone TEXT", "gone_at INTEGER", "media_kind TEXT", "media_seconds INTEGER")) {
      db.execSQL("ALTER TABLE notifications ADD COLUMN $column")
    }
    db.execSQL("CREATE INDEX idx_chat ON notifications (package, chat, posted_at DESC)")
    db.execSQL("CREATE INDEX idx_gone ON notifications (gone, posted_at DESC)")
    db.execSQL(
      """
      CREATE TABLE media (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source TEXT NOT NULL UNIQUE,
        folder TEXT NOT NULL,
        package TEXT NOT NULL,
        kind TEXT NOT NULL,
        name TEXT,
        mime TEXT,
        size INTEGER NOT NULL DEFAULT 0,
        path TEXT,
        duration_ms INTEGER,
        received_at INTEGER NOT NULL,
        gone_at INTEGER,
        gone_by TEXT,
        notification_id INTEGER,
        sure INTEGER NOT NULL DEFAULT 0,
        preview INTEGER NOT NULL DEFAULT 0,
        starred INTEGER NOT NULL DEFAULT 0
      )
      """.trimIndent()
    )
    db.execSQL("CREATE INDEX idx_media_note ON media (notification_id)")
    db.execSQL("CREATE INDEX idx_media_time ON media (received_at DESC)")
    db.execSQL("CREATE INDEX idx_media_folder ON media (folder)")
  }

  /** FTS4 index with Unicode-aware tokenizing and prefix indexes so "a*"-style queries stay fast. */
  private fun createFts(db: SQLiteDatabase) {
    db.execSQL("DROP TRIGGER IF EXISTS fts_ai")
    db.execSQL("DROP TRIGGER IF EXISTS fts_bd")
    db.execSQL("DROP TABLE IF EXISTS notifications_fts")
    db.execSQL("CREATE VIRTUAL TABLE notifications_fts USING fts4(content='notifications', app, title, text, tokenize=unicode61, prefix=\"2,3\")")
    db.execSQL("CREATE TRIGGER fts_ai AFTER INSERT ON notifications BEGIN INSERT INTO notifications_fts(docid, app, title, text) VALUES (new.id, new.app, new.title, new.text); END")
    db.execSQL("CREATE TRIGGER fts_bd BEFORE DELETE ON notifications BEGIN DELETE FROM notifications_fts WHERE docid = old.id; END")
    db.execSQL("INSERT INTO notifications_fts(notifications_fts) VALUES('rebuild')")
  }

  override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
    if (oldVersion < 2) {
      db.execSQL("ALTER TABLE notifications ADD COLUMN starred INTEGER NOT NULL DEFAULT 0")
      createFts(db)
    }
    if (oldVersion < 3) {
      addMessages(db)
      // Digests are gone: what they held back counts as quieted.
      db.execSQL("UPDATE notifications SET state = 'muted' WHERE state = 'digest'")
      // Group the messages already saved into chats.
      val titles = db.rawQuery("SELECT DISTINCT title FROM notifications WHERE category = 'msg' AND title != ''", null).use { c ->
        generateSequence { if (c.moveToNext()) c.getString(0) else null }.toList()
      }
      titles.forEach { db.execSQL("UPDATE notifications SET chat = ? WHERE category = 'msg' AND title = ?", arrayOf<Any>(Matching.conversationName(it), it)) }
    }
    if (oldVersion < 4) {
      addHints(db)
      val hints = db.rawQuery("SELECT id, package, title, text, sender, msg_at, code FROM notifications WHERE length(text) < 400", null).use { c ->
        generateSequence { if (c.moveToNext()) c else null }.mapNotNull {
          if (isHint(c.getString(1), c.getString(2), c.getString(3), c.getString(4), !c.isNull(5), c.getString(6))) c.getLong(0) else null
        }.toList()
      }
      hints.forEach { db.execSQL("UPDATE notifications SET hint = 1 WHERE id = ?", arrayOf<Any>(it)) }
    }
  }

  data class Entry(
    val key: String,
    val pkg: String,
    val app: String,
    val title: String,
    val text: String,
    val category: String?,
    val postedAt: Long,
    val state: String,
    val ruleName: String?,
    val code: String?,
    val chat: String? = null,
    val sender: String? = null,
    val messageAt: Long = 0,
    val mediaKind: String? = null,
    val mediaSeconds: Int? = null,
    val hint: Boolean = false
  )

  /**
   * Returns the new row id, or -1 when this is an unchanged re-post of a notification that is still
   * showing. A repeat of something already dismissed (a second "ok" from the same chat) is stored.
   */
  @Synchronized
  fun insert(entry: Entry, checkRepost: Boolean = true): Long {
    val db = writableDatabase
    if (checkRepost) db.rawQuery("SELECT title, text, removed_at FROM notifications WHERE nkey = ? ORDER BY posted_at DESC, id DESC LIMIT 1", arrayOf(entry.key)).use { c ->
      if (c.moveToFirst() && c.isNull(2) && c.getString(0) == entry.title && c.getString(1) == entry.text) return -1
    }
    val values = ContentValues().apply {
      put("nkey", entry.key)
      put("package", entry.pkg)
      put("app", entry.app)
      put("title", entry.title)
      put("text", entry.text)
      put("category", entry.category)
      put("posted_at", entry.postedAt)
      put("state", entry.state)
      put("rule_name", entry.ruleName)
      put("code", entry.code)
      put("chat", entry.chat)
      put("sender", entry.sender)
      if (entry.messageAt > 0) put("msg_at", entry.messageAt)
      put("media_kind", entry.mediaKind)
      put("media_seconds", entry.mediaSeconds)
      put("hint", if (entry.hint) 1 else 0)
    }
    return db.insert("notifications", null, values)
  }

  data class Recent(val messages: List<Messages.Kept>, val lastAt: Long)

  /** The newest messages kept for one notification key, oldest first, and when the last one was posted. */
  fun recent(key: String): Recent = readableDatabase.rawQuery(
    "SELECT id, text, msg_at, gone, posted_at FROM notifications WHERE nkey = ? ORDER BY posted_at DESC, id DESC LIMIT 50", arrayOf(key)
  ).use { c ->
    val messages = mutableListOf<Messages.Kept>()
    var lastAt = 0L
    while (c.moveToNext()) {
      if (messages.isEmpty()) lastAt = c.getLong(4)
      messages.add(Messages.Kept(c.getLong(0), c.getString(1), if (c.isNull(2)) 0L else c.getLong(2), !c.isNull(3)))
    }
    Recent(messages.reversed(), lastAt)
  }

  /** Records that the sender deleted or edited a message. False when that was already known. */
  @Synchronized
  fun markGone(id: Long, how: String, at: Long): Boolean {
    val values = ContentValues().apply { put("gone", how); put("gone_at", at) }
    // An edited message can still be deleted later.
    val open = if (how == "deleted") "(gone IS NULL OR gone = 'edited')" else "gone IS NULL"
    return writableDatabase.update("notifications", values, "id = ? AND $open", arrayOf(id.toString())) > 0
  }

  /** A notification that was showing has now been quieted (a new rule, then a re-post): record that. */
  @Synchronized
  fun markQuieted(key: String, state: String, ruleName: String) {
    writableDatabase.execSQL(
      "UPDATE notifications SET state = ?, rule_name = ? WHERE id = (SELECT id FROM notifications WHERE nkey = ? ORDER BY posted_at DESC, id DESC LIMIT 1) AND state = 'shown'",
      arrayOf<Any>(state, ruleName, key)
    )
  }

  /**
   * Records how the newest row of a key left the shade, and returns the reason stored. Android reports
   * "a listener removed it" for a paired watch or car too, so only a quieted row is counted as ours.
   */
  @Synchronized
  fun markRemoved(key: String, at: Long, by: String): String {
    val db = writableDatabase
    val row = db.rawQuery("SELECT id, state FROM notifications WHERE nkey = ? ORDER BY posted_at DESC, id DESC LIMIT 1", arrayOf(key))
      .use { c -> if (c.moveToFirst()) c.getLong(0) to c.getString(1) else null } ?: return by
    val reason = if (by == "pulse" && row.second == "shown") "dismissed" else by
    db.execSQL("UPDATE notifications SET removed_at = ?, removed_by = ? WHERE id = ? AND removed_at IS NULL", arrayOf<Any>(at, reason, row.first))
    return reason
  }

  /** Deletes in batches inside transactions so a big retention change never blocks for long. */
  @Synchronized
  fun prune(olderThan: Long): Int {
    val db = writableDatabase
    var total = 0
    while (true) {
      db.beginTransaction()
      val n = try {
        db.execSQL("DELETE FROM notifications WHERE id IN (SELECT id FROM notifications WHERE posted_at < ? AND starred = 0 LIMIT 2000)", arrayOf<Any>(olderThan))
        val changed = db.rawQuery("SELECT changes()", null).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }
        db.setTransactionSuccessful()
        changed
      } finally {
        db.endTransaction()
      }
      total += n
      if (n < 2000) return total
    }
  }

  @Synchronized
  fun setStarred(id: Long, starred: Boolean) {
    writableDatabase.execSQL("UPDATE notifications SET starred = ? WHERE id = ?", arrayOf<Any>(if (starred) 1 else 0, id))
  }

  @Synchronized
  fun deleteAll() {
    writableDatabase.delete("notifications", null, null)
    writableDatabase.execSQL("INSERT INTO notifications_fts(notifications_fts) VALUES('rebuild')")
    // Rewrite the file so the deleted text does not linger in unused pages.
    runCatching { writableDatabase.execSQL("VACUUM") }
  }

  @Synchronized
  fun delete(id: Long) {
    writableDatabase.delete("notifications", "id = ?", arrayOf(id.toString()))
  }

  /** Every stored notification, oldest first, in the backup file's shape. */
  fun backupRows(): org.json.JSONArray {
    val out = org.json.JSONArray()
    readableDatabase.rawQuery(
      "SELECT nkey, package, app, title, text, category, posted_at, removed_at, removed_by, state, rule_name, code, starred, chat, sender, msg_at, gone, gone_at, media_kind, media_seconds FROM notifications ORDER BY posted_at, id",
      null
    ).use { c ->
      while (c.moveToNext()) {
        out.put(org.json.JSONObject().apply {
          put("key", c.getString(0))
          put("package", c.getString(1))
          put("app", c.getString(2))
          put("title", c.getString(3))
          put("text", c.getString(4))
          if (!c.isNull(5)) put("category", c.getString(5))
          put("postedAt", c.getLong(6))
          if (!c.isNull(7)) put("removedAt", c.getLong(7))
          if (!c.isNull(8)) put("removedBy", c.getString(8))
          put("state", c.getString(9))
          if (!c.isNull(10)) put("ruleName", c.getString(10))
          if (!c.isNull(11)) put("code", c.getString(11))
          if (c.getInt(12) == 1) put("starred", true)
          if (!c.isNull(13)) put("chat", c.getString(13))
          if (!c.isNull(14)) put("sender", c.getString(14))
          if (!c.isNull(15)) put("messageAt", c.getLong(15))
          if (!c.isNull(16)) put("gone", c.getString(16))
          if (!c.isNull(17)) put("goneAt", c.getLong(17))
          if (!c.isNull(18)) put("mediaKind", c.getString(18))
          if (!c.isNull(19)) put("mediaSeconds", c.getInt(19))
        })
      }
    }
    return out
  }

  /**
   * Adds backed-up notifications in one transaction. A row already on this phone (same key, time,
   * title and text) is skipped, so importing the same backup twice adds nothing. Returns (added, skipped).
   */
  @Synchronized
  fun importRows(items: org.json.JSONArray): Pair<Int, Int> {
    val db = writableDatabase
    var added = 0
    var skipped = 0
    db.beginTransaction()
    try {
      for (i in 0 until items.length()) {
        val o = items.optJSONObject(i)
        val key = o?.optString("key").orEmpty()
        val pkg = o?.optString("package").orEmpty()
        val postedAt = o?.optLong("postedAt", 0L) ?: 0L
        if (o == null || key.isEmpty() || pkg.isEmpty() || postedAt <= 0) { skipped++; continue }
        val title = o.optString("title")
        val text = o.optString("text")
        val exists = db.rawQuery(
          "SELECT 1 FROM notifications WHERE nkey = ? AND posted_at = ? AND title = ? AND text = ? LIMIT 1",
          arrayOf(key, postedAt.toString(), title, text)
        ).use { it.moveToFirst() }
        if (exists) { skipped++; continue }
        // Backups from before 2.0 have "digest" for what a digest held back, and no chats.
        val state = if (o.optString("state") == "muted" || o.optString("state") == "digest") "muted" else "shown"
        val chat = o.optStringOrNull("chat") ?: if (o.optString("category") == "msg" && title.isNotEmpty()) Matching.conversationName(title) else null
        val values = ContentValues().apply {
          put("nkey", key)
          put("package", pkg)
          put("app", o.optString("app").ifEmpty { pkg })
          put("title", title)
          put("text", text)
          put("category", o.optStringOrNull("category"))
          put("posted_at", postedAt)
          if (o.has("removedAt") && !o.isNull("removedAt")) put("removed_at", o.getLong("removedAt")) else put("removed_at", postedAt)
          put("removed_by", o.optStringOrNull("removedBy") ?: "other")
          put("state", state)
          put("rule_name", o.optStringOrNull("ruleName"))
          put("code", o.optStringOrNull("code"))
          put("starred", if (o.optBoolean("starred", false)) 1 else 0)
          put("chat", chat)
          put("sender", o.optStringOrNull("sender"))
          if (o.optLong("messageAt", 0L) > 0) put("msg_at", o.getLong("messageAt"))
          o.optStringOrNull("gone")?.takeIf { it == "deleted" || it == "edited" }?.let { put("gone", it); put("gone_at", o.optLong("goneAt", postedAt)) }
          put("media_kind", o.optStringOrNull("mediaKind"))
          if (o.has("mediaSeconds")) put("media_seconds", o.optInt("mediaSeconds"))
          put("hint", if (isHint(pkg, title, text, o.optStringOrNull("sender"), o.optLong("messageAt", 0L) > 0, o.optStringOrNull("code"))) 1 else 0)
        }
        if (db.insert("notifications", null, values) >= 0) added++ else skipped++
      }
      db.setTransactionSuccessful()
    } finally {
      db.endTransaction()
    }
    return added to skipped
  }

  private fun org.json.JSONObject.optStringOrNull(name: String): String? = if (has(name) && !isNull(name)) optString(name) else null

  private fun rows(cursor: Cursor): List<Map<String, Any?>> = cursor.use { c ->
    val out = mutableListOf<Map<String, Any?>>()
    while (c.moveToNext()) {
      out.add(mapOf(
        "id" to c.getLong(0).toDouble(),
        "key" to c.getString(1),
        "package" to c.getString(2),
        "app" to c.getString(3),
        "title" to c.getString(4),
        "text" to c.getString(5),
        "category" to c.getString(6),
        "postedAt" to c.getLong(7).toDouble(),
        "removedAt" to if (c.isNull(8)) null else c.getLong(8).toDouble(),
        "removedBy" to c.getString(9),
        "state" to c.getString(10),
        "ruleName" to c.getString(11),
        "code" to c.getString(12),
        "starred" to (c.getInt(13) == 1),
        "versions" to c.getInt(14),
        "chat" to c.getString(15),
        "sender" to c.getString(16),
        "gone" to c.getString(17),
        "goneAt" to if (c.isNull(18)) null else c.getLong(18).toDouble(),
        "mediaKind" to c.getString(19),
        "media" to if (c.isNull(20)) null else mediaMap(c, 20),
        "hint" to (c.getInt(33) == 1)
      ))
    }
    out
  }

  private val mediaColumns = "m.id, m.kind, m.name, m.mime, m.size, m.path, m.duration_ms, m.received_at, m.gone_at, m.gone_by, m.sure, m.preview, m.starred"

  private fun mediaMap(c: Cursor, i: Int): Map<String, Any?> = mapOf(
    "id" to c.getLong(i).toDouble(),
    "kind" to c.getString(i + 1),
    "name" to (c.getString(i + 2) ?: ""),
    "mime" to c.getString(i + 3),
    "size" to c.getLong(i + 4).toDouble(),
    "uri" to "file://${c.getString(i + 5)}",
    "durationMs" to if (c.isNull(i + 6)) null else c.getLong(i + 6).toDouble(),
    "receivedAt" to c.getLong(i + 7).toDouble(),
    "goneAt" to if (c.isNull(i + 8)) null else c.getLong(i + 8).toDouble(),
    "goneBy" to c.getString(i + 9),
    "sure" to (c.getInt(i + 10) == 1),
    "preview" to (c.getInt(i + 11) == 1),
    "starred" to (c.getInt(i + 12) == 1)
  )

  private val columns = "n.id, n.nkey, n.package, n.app, n.title, n.text, n.category, n.posted_at, n.removed_at, n.removed_by, n.state, n.rule_name, n.code, n.starred, " +
    "(SELECT COUNT(*) FROM notifications v WHERE v.nkey = n.nkey), n.chat, n.sender, n.gone, n.gone_at, n.media_kind, $mediaColumns, n.hint"

  /** Every notification with the file saved for it, if there is one. */
  private val source = "notifications n LEFT JOIN media m ON m.id = (SELECT x.id FROM media x WHERE x.notification_id = n.id AND x.path IS NOT NULL ORDER BY x.preview LIMIT 1)"

  /**
   * Builds an FTS query that matches every word as a prefix: "inv pay" -> "inv* pay*". Punctuation
   * splits words the way the tokenizer does, so "G-482913" finds "g" and "482913".
   */
  private fun ftsQuery(search: String): String? {
    val words = search.replace(Regex("[^\\p{L}\\p{N}]+"), " ").trim().split(Regex("\\s+")).filter { it.isNotEmpty() }.take(8)
    return if (words.isEmpty()) null else words.joinToString(" ") { "$it*" }
  }

  /** Keyset paging on (posted_at, id), so rows sharing a timestamp are never skipped. */
  fun query(search: String?, pkg: String?, state: String?, chat: String?, beforeAt: Long?, beforeId: Long?, limit: Int): List<Map<String, Any?>> {
    val where = mutableListOf<String>()
    val args = mutableListOf<String>()
    val fts = search?.let(::ftsQuery)
    if (fts != null) {
      where.add("n.id IN (SELECT docid FROM notifications_fts WHERE notifications_fts MATCH ?)")
      args.add(fts)
    }
    if (!pkg.isNullOrEmpty()) { where.add("n.package = ?"); args.add(pkg) }
    if (!chat.isNullOrEmpty()) { where.add("n.chat = ?"); args.add(chat) }
    // Alerts with nothing to read have their own list. A search, a chat or a filter still finds them.
    if (fts == null && chat.isNullOrEmpty() && state.isNullOrEmpty()) where.add("n.hint = 0")
    when (state) {
      "starred" -> where.add("n.starred = 1")
      "muted" -> where.add("n.state != 'shown'")
      "codes" -> where.add("n.code IS NOT NULL")
      // Deleted or edited in the chat, or its file was taken out of WhatsApp.
      "gone" -> where.add("(n.gone IS NOT NULL OR n.id IN (SELECT notification_id FROM media WHERE gone_by = 'removed' AND path IS NOT NULL))")
    }
    if (beforeAt != null && beforeId != null) {
      where.add("(n.posted_at < ? OR (n.posted_at = ? AND n.id < ?))")
      args.add(beforeAt.toString()); args.add(beforeAt.toString()); args.add(beforeId.toString())
    }
    val clause = if (where.isEmpty()) "" else "WHERE " + where.joinToString(" AND ")
    val sql = "SELECT $columns FROM $source $clause ORDER BY n.posted_at DESC, n.id DESC LIMIT ${limit.coerceIn(1, 500)}"
    return rows(readableDatabase.rawQuery(sql, args.toTypedArray()))
  }

  /** The newest one-time code captured since `since`, with the app it came from. */
  fun latestCode(since: Long): Pair<String, String>? = readableDatabase.rawQuery(
    "SELECT code, app FROM notifications WHERE code IS NOT NULL AND posted_at >= ? ORDER BY posted_at DESC, id DESC LIMIT 1",
    arrayOf(since.toString())
  ).use { c -> if (c.moveToFirst()) c.getString(0) to (c.getString(1) ?: "") else null }

  /** The latest messages that share this notification's key (a chat thread, an edited message). */
  fun versions(key: String): List<Map<String, Any?>> =
    rows(readableDatabase.rawQuery("SELECT $columns FROM $source WHERE n.nkey = ? ORDER BY n.posted_at DESC, n.id DESC LIMIT 100", arrayOf(key))).reversed()

  fun byId(id: Long): Map<String, Any?>? =
    rows(readableDatabase.rawQuery("SELECT $columns FROM $source WHERE n.id = ?", arrayOf(id.toString()))).firstOrNull()

  fun apps(): List<Map<String, Any?>> = readableDatabase.rawQuery(
    "SELECT package, app, COUNT(*), MAX(posted_at) FROM notifications WHERE hint = 0 GROUP BY package ORDER BY COUNT(*) DESC", null
  ).use { c ->
    val out = mutableListOf<Map<String, Any?>>()
    while (c.moveToNext()) out.add(mapOf("package" to c.getString(0), "app" to c.getString(1), "count" to c.getInt(2), "lastAt" to c.getLong(3).toDouble()))
    out
  }

  /** One line per chat, newest first: its last message and how many of its messages were deleted. */
  fun chats(): List<Map<String, Any?>> = readableDatabase.rawQuery(
    // SQLite fills the plain columns from the row that has the MAX.
    "SELECT package, app, chat, text, gone, media_kind, MAX(posted_at), COUNT(*), SUM(CASE WHEN gone = 'deleted' THEN 1 ELSE 0 END) " +
      "FROM notifications WHERE chat IS NOT NULL AND hint = 0 GROUP BY package, chat ORDER BY 7 DESC LIMIT 500", null
  ).use { c ->
    val out = mutableListOf<Map<String, Any?>>()
    while (c.moveToNext()) out.add(mapOf(
      "package" to c.getString(0), "app" to c.getString(1), "chat" to c.getString(2), "text" to c.getString(3), "gone" to c.getString(4),
      "mediaKind" to c.getString(5), "lastAt" to c.getLong(6).toDouble(), "count" to c.getInt(7), "deleted" to c.getInt(8)
    ))
    out
  }

  /** Alerts with nothing to read, the same ones counted together, newest first. */
  fun hints(): List<Map<String, Any?>> = readableDatabase.rawQuery(
    "SELECT MAX(id), package, app, title, text, COUNT(*), (SELECT MAX(posted_at) FROM notifications x WHERE x.hint = 1 AND x.package = n.package AND x.title = n.title AND x.text = n.text) AS last " +
      "FROM notifications n WHERE hint = 1 GROUP BY package, title, text ORDER BY last DESC LIMIT 200", null
  ).use { c ->
    val out = mutableListOf<Map<String, Any?>>()
    while (c.moveToNext()) out.add(mapOf(
      "id" to c.getLong(0).toDouble(), "package" to c.getString(1), "app" to c.getString(2), "title" to c.getString(3), "text" to c.getString(4),
      "count" to c.getInt(5), "lastAt" to c.getLong(6).toDouble()
    ))
    out
  }

  @Synchronized
  fun deleteHints(olderThan: Long) {
    writableDatabase.delete("notifications", "hint = 1 AND starred = 0 AND posted_at < ?", arrayOf(olderThan.toString()))
  }

  fun chatIds(pkg: String, chat: String): List<Long> = ids("SELECT id FROM notifications WHERE package = ? AND chat = ?", arrayOf(pkg, chat))

  @Synchronized
  fun deleteChat(pkg: String, chat: String) {
    writableDatabase.delete("notifications", "package = ? AND chat = ?", arrayOf(pkg, chat))
  }

  private fun ids(sql: String, args: Array<String>): List<Long> = readableDatabase.rawQuery(sql, args).use { c ->
    generateSequence { if (c.moveToNext()) c.getLong(0) else null }.toList()
  }

  // ---- saved media ------------------------------------------------------------------------------

  data class NewMedia(
    val source: String, val folder: String, val pkg: String, val kind: String, val name: String, val mime: String?,
    val size: Long, val durationMs: Long?, val receivedAt: Long, val noteId: Long? = null, val preview: Boolean = false
  )

  /** Adds a media row without its file yet. Returns -1 when this file is known already. */
  @Synchronized
  fun addMedia(m: NewMedia): Long = writableDatabase.insertWithOnConflict("media", null, ContentValues().apply {
    put("source", m.source); put("folder", m.folder); put("package", m.pkg); put("kind", m.kind); put("name", m.name); put("mime", m.mime)
    put("size", m.size); put("duration_ms", m.durationMs); put("received_at", m.receivedAt); put("notification_id", m.noteId)
    put("preview", if (m.preview) 1 else 0); put("sure", if (m.preview) 1 else 0)
  }, SQLiteDatabase.CONFLICT_IGNORE)

  @Synchronized
  fun setMediaPath(id: Long, path: String) {
    writableDatabase.execSQL("UPDATE media SET path = ? WHERE id = ?", arrayOf<Any>(path, id))
  }

  /** Files of one folder already dealt with: source -> still in WhatsApp as far as we know. */
  fun knownIn(folder: String): Map<String, Boolean> = readableDatabase.rawQuery("SELECT source, gone_at FROM media WHERE folder = ?", arrayOf(folder)).use { c ->
    val out = HashMap<String, Boolean>()
    while (c.moveToNext()) out[c.getString(0)] = c.isNull(1)
    out
  }

  /** These files are no longer in WhatsApp's folder. Our copies stay; markers for removed copies are not needed any more. */
  @Synchronized
  fun markMediaGone(sources: List<String>, by: String, at: Long) {
    val db = writableDatabase
    db.beginTransaction()
    try {
      for (s in sources) {
        db.execSQL("DELETE FROM media WHERE source = ? AND path IS NULL", arrayOf<Any>(s))
        db.execSQL("UPDATE media SET gone_at = ?, gone_by = ? WHERE source = ? AND gone_at IS NULL", arrayOf<Any>(at, by, s))
      }
      db.setTransactionSuccessful()
    } finally {
      db.endTransaction()
    }
  }

  data class Loose(val id: Long, val pkg: String, val kind: String, val at: Long, val seconds: Int?)

  /** Recent files not matched to a message yet, oldest first. */
  fun looseMedia(since: Long): List<Loose> = readableDatabase.rawQuery(
    "SELECT id, package, kind, received_at, duration_ms FROM media WHERE notification_id IS NULL AND path IS NOT NULL AND received_at >= ? ORDER BY received_at, id", arrayOf(since.toString())
  ).use { c ->
    val out = mutableListOf<Loose>()
    while (c.moveToNext()) out.add(Loose(c.getLong(0), c.getString(1), c.getString(2), c.getLong(3), if (c.isNull(4)) null else Math.round(c.getLong(4) / 1000.0).toInt()))
    out
  }

  /** Messages that said they carry a file, and have none yet (a small preview does not count). */
  fun waitingMessages(pkg: String, since: Long): List<Messages.Waiting> = readableDatabase.rawQuery(
    "SELECT n.id, n.chat, n.media_kind, n.posted_at, n.media_seconds FROM notifications n WHERE n.package = ? AND n.media_kind IS NOT NULL AND n.posted_at >= ? " +
      "AND NOT EXISTS (SELECT 1 FROM media m WHERE m.notification_id = n.id AND m.preview = 0)", arrayOf(pkg, since.toString())
  ).use { c ->
    val out = mutableListOf<Messages.Waiting>()
    while (c.moveToNext()) out.add(Messages.Waiting(c.getLong(0), c.getString(1) ?: "", c.getString(2), c.getLong(3), if (c.isNull(4)) null else c.getInt(4)))
    out
  }

  @Synchronized
  fun linkMedia(id: Long, noteId: Long, sure: Boolean) {
    writableDatabase.execSQL("UPDATE media SET notification_id = ?, sure = ? WHERE id = ?", arrayOf<Any>(noteId, if (sure) 1 else 0, id))
  }

  fun previewsOf(noteId: Long): List<Long> = ids("SELECT id FROM media WHERE notification_id = ? AND preview = 1", arrayOf(noteId.toString()))
  fun mediaOf(noteId: Long): List<Long> = ids("SELECT id FROM media WHERE notification_id = ?", arrayOf(noteId.toString()))
  fun allMedia(): List<Long> = ids("SELECT id FROM media", emptyArray())

  /** Copies past their time. Starred ones, and those of starred messages, stay. */
  fun expiredMedia(olderThan: Long): List<Long> = ids("SELECT id FROM media m WHERE path IS NOT NULL AND received_at < ? AND $notKept", arrayOf(olderThan.toString()))

  private val notKept = "m.starred = 0 AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.id = m.notification_id AND n.starred = 1)"

  /** The oldest copies to remove so that at most `limit` bytes stay. */
  fun mediaOverLimit(limit: Long): List<Long> {
    var over = mediaBytes() - limit
    if (over <= 0) return emptyList()
    return readableDatabase.rawQuery("SELECT id, size FROM media m WHERE path IS NOT NULL AND $notKept ORDER BY received_at, id", null).use { c ->
      val out = mutableListOf<Long>()
      while (over > 0 && c.moveToNext()) { out.add(c.getLong(0)); over -= c.getLong(1) }
      out
    }
  }

  fun mediaBytes(): Long = readableDatabase.rawQuery("SELECT COALESCE(SUM(size), 0) FROM media WHERE path IS NOT NULL", null).use { c -> if (c.moveToFirst()) c.getLong(0) else 0 }
  fun mediaCount(): Int = readableDatabase.rawQuery("SELECT COUNT(*) FROM media WHERE path IS NOT NULL", null).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }

  data class Stored(val id: Long, val path: String, val name: String, val mime: String?, val kind: String)

  fun mediaFile(id: Long): Stored? = readableDatabase.rawQuery("SELECT id, path, name, mime, kind FROM media WHERE id = ? AND path IS NOT NULL", arrayOf(id.toString())).use { c ->
    if (c.moveToFirst()) Stored(c.getLong(0), c.getString(1), c.getString(2) ?: "", c.getString(3), c.getString(4)) else null
  }

  /** Forgets a copy. What is still in WhatsApp keeps a bare marker, so it is not saved again. */
  @Synchronized
  fun forgetMedia(id: Long) {
    val db = writableDatabase
    db.execSQL("DELETE FROM media WHERE id = ? AND (gone_at IS NOT NULL OR preview = 1)", arrayOf<Any>(id))
    db.execSQL("UPDATE media SET path = NULL, name = NULL, mime = NULL, size = 0, duration_ms = NULL, notification_id = NULL WHERE id = ?", arrayOf<Any>(id))
  }

  @Synchronized
  fun starMedia(id: Long, starred: Boolean) {
    writableDatabase.execSQL("UPDATE media SET starred = ? WHERE id = ?", arrayOf<Any>(if (starred) 1 else 0, id))
  }

  /** Saved files with who they are from, newest first. `filter` is a kind, "gone" for loose files taken out of WhatsApp, or null for all. */
  fun media(filter: String?, beforeAt: Long?, beforeId: Long?, limit: Int): List<Map<String, Any?>> {
    val where = mutableListOf("m.path IS NOT NULL")
    val args = mutableListOf<String>()
    when (filter) {
      null, "" -> Unit
      "gone" -> where.add("m.gone_by = 'removed' AND n.id IS NULL")
      Messages.VOICE -> where.add("m.kind IN ('voice', 'audio')")
      else -> { where.add("m.kind = ?"); args.add(filter) }
    }
    if (beforeAt != null && beforeId != null) {
      where.add("(m.received_at < ? OR (m.received_at = ? AND m.id < ?))")
      args.add(beforeAt.toString()); args.add(beforeAt.toString()); args.add(beforeId.toString())
    }
    return readableDatabase.rawQuery(
      "SELECT $mediaColumns, m.package, n.id, n.app, n.chat, n.sender, n.gone FROM media m LEFT JOIN notifications n ON n.id = m.notification_id " +
        "WHERE ${where.joinToString(" AND ")} ORDER BY m.received_at DESC, m.id DESC LIMIT ${limit.coerceIn(1, 500)}", args.toTypedArray()
    ).use { c ->
      val out = mutableListOf<Map<String, Any?>>()
      while (c.moveToNext()) out.add(mediaMap(c, 0) + mapOf(
        "package" to c.getString(13), "noteId" to if (c.isNull(14)) null else c.getLong(14).toDouble(),
        "app" to c.getString(15), "chat" to c.getString(16), "sender" to c.getString(17), "gone" to c.getString(18)
      ))
      out
    }
  }

  companion object {
    @Volatile private var instance: PulseDb? = null
    fun get(context: Context): PulseDb = instance ?: synchronized(this) {
      instance ?: PulseDb(context.applicationContext).also { instance = it }
    }
  }
}
