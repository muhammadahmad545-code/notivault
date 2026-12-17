package expo.modules.pulselistener

import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper

/** Local store for captured notifications, with a full-text index over app, title and text. */
class PulseDb private constructor(context: Context) : SQLiteOpenHelper(context, "pulse.db", null, 2) {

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
    val code: String?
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
    }
    return db.insert("notifications", null, values)
  }

  data class Recent(val texts: List<String>, val lastAt: Long)

  /** The newest texts kept for one notification key, oldest first, and when the last one was posted. */
  fun recent(key: String): Recent = readableDatabase.rawQuery(
    "SELECT text, posted_at FROM notifications WHERE nkey = ? ORDER BY posted_at DESC, id DESC LIMIT 50", arrayOf(key)
  ).use { c ->
    val texts = mutableListOf<String>()
    var lastAt = 0L
    while (c.moveToNext()) {
      if (texts.isEmpty()) lastAt = c.getLong(1)
      texts.add(c.getString(0))
    }
    Recent(texts.reversed(), lastAt)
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
      "SELECT nkey, package, app, title, text, category, posted_at, removed_at, removed_by, state, rule_name, code, starred FROM notifications ORDER BY posted_at, id",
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
        val state = o.optString("state").takeIf { it == "shown" || it == "muted" || it == "digest" } ?: "shown"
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
        "versions" to c.getInt(14)
      ))
    }
    out
  }

  private val columns = "n.id, n.nkey, n.package, n.app, n.title, n.text, n.category, n.posted_at, n.removed_at, n.removed_by, n.state, n.rule_name, n.code, n.starred, " +
    "(SELECT COUNT(*) FROM notifications v WHERE v.nkey = n.nkey)"

  /**
   * Builds an FTS query that matches every word as a prefix: "inv pay" -> "inv* pay*". Punctuation
   * splits words the way the tokenizer does, so "G-482913" finds "g" and "482913".
   */
  private fun ftsQuery(search: String): String? {
    val words = search.replace(Regex("[^\\p{L}\\p{N}]+"), " ").trim().split(Regex("\\s+")).filter { it.isNotEmpty() }.take(8)
    return if (words.isEmpty()) null else words.joinToString(" ") { "$it*" }
  }

  /** Keyset paging on (posted_at, id), so rows sharing a timestamp are never skipped. */
  fun query(search: String?, pkg: String?, state: String?, beforeAt: Long?, beforeId: Long?, limit: Int): List<Map<String, Any?>> {
    val where = mutableListOf<String>()
    val args = mutableListOf<String>()
    val fts = search?.let(::ftsQuery)
    if (fts != null) {
      where.add("n.id IN (SELECT docid FROM notifications_fts WHERE notifications_fts MATCH ?)")
      args.add(fts)
    }
    if (!pkg.isNullOrEmpty()) { where.add("n.package = ?"); args.add(pkg) }
    if (state == "starred") where.add("n.starred = 1")
    else if (!state.isNullOrEmpty()) { where.add("n.state = ?"); args.add(state) }
    if (beforeAt != null && beforeId != null) {
      where.add("(n.posted_at < ? OR (n.posted_at = ? AND n.id < ?))")
      args.add(beforeAt.toString()); args.add(beforeAt.toString()); args.add(beforeId.toString())
    }
    val clause = if (where.isEmpty()) "" else "WHERE " + where.joinToString(" AND ")
    val sql = "SELECT $columns FROM notifications n $clause ORDER BY n.posted_at DESC, n.id DESC LIMIT ${limit.coerceIn(1, 500)}"
    return rows(readableDatabase.rawQuery(sql, args.toTypedArray()))
  }

  /** The newest one-time code captured since `since`, with the app it came from. */
  fun latestCode(since: Long): Pair<String, String>? = readableDatabase.rawQuery(
    "SELECT code, app FROM notifications WHERE code IS NOT NULL AND posted_at >= ? ORDER BY posted_at DESC, id DESC LIMIT 1",
    arrayOf(since.toString())
  ).use { c -> if (c.moveToFirst()) c.getString(0) to (c.getString(1) ?: "") else null }

  /** The latest messages that share this notification's key (a chat thread, an edited message). */
  fun versions(key: String): List<Map<String, Any?>> =
    rows(readableDatabase.rawQuery("SELECT $columns FROM notifications n WHERE n.nkey = ? ORDER BY n.posted_at DESC, n.id DESC LIMIT 100", arrayOf(key))).reversed()

  fun byId(id: Long): Map<String, Any?>? =
    rows(readableDatabase.rawQuery("SELECT $columns FROM notifications n WHERE n.id = ?", arrayOf(id.toString()))).firstOrNull()

  fun apps(): List<Map<String, Any?>> = readableDatabase.rawQuery(
    "SELECT package, app, COUNT(*), MAX(posted_at) FROM notifications GROUP BY package ORDER BY COUNT(*) DESC", null
  ).use { c ->
    val out = mutableListOf<Map<String, Any?>>()
    while (c.moveToNext()) out.add(mapOf("package" to c.getString(0), "app" to c.getString(1), "count" to c.getInt(2), "lastAt" to c.getLong(3).toDouble()))
    out
  }

  fun countState(state: String, since: Long): Int = readableDatabase.rawQuery(
    "SELECT COUNT(*) FROM notifications WHERE state = ? AND posted_at > ?", arrayOf(state, since.toString())
  ).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }

  fun appsInState(state: String, since: Long): Int = readableDatabase.rawQuery(
    "SELECT COUNT(DISTINCT package) FROM notifications WHERE state = ? AND posted_at > ?", arrayOf(state, since.toString())
  ).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }

  /** Notification counts per app, per hour of day and per day, since a timestamp. */
  fun stats(since: Long, pkg: String? = null): Map<String, Any?> {
    val db = readableDatabase
    val filter = if (pkg.isNullOrEmpty()) "posted_at > ?" else "posted_at > ? AND package = ?"
    val args = if (pkg.isNullOrEmpty()) arrayOf(since.toString()) else arrayOf(since.toString(), pkg)
    val perApp = db.rawQuery(
      "SELECT package, app, COUNT(*) FROM notifications WHERE $filter GROUP BY package ORDER BY COUNT(*) DESC LIMIT 12", args
    ).use { c ->
      val out = mutableListOf<Map<String, Any?>>()
      while (c.moveToNext()) out.add(mapOf("package" to c.getString(0), "app" to c.getString(1), "count" to c.getInt(2)))
      out
    }
    val hours = IntArray(24)
    val days = mutableMapOf<String, Int>()
    var total = 0
    var quieted = 0
    db.rawQuery(
      "SELECT strftime('%H', posted_at / 1000, 'unixepoch', 'localtime'), strftime('%Y-%m-%d', posted_at / 1000, 'unixepoch', 'localtime'), state FROM notifications WHERE $filter",
      args
    ).use { c ->
      while (c.moveToNext()) {
        c.getString(0)?.toIntOrNull()?.let { if (it in 0..23) hours[it]++ }
        val day = c.getString(1) ?: continue
        days[day] = (days[day] ?: 0) + 1
        total++
        if (c.getString(2) != "shown") quieted++
      }
    }
    val codes = db.rawQuery("SELECT COUNT(*) FROM notifications WHERE $filter AND code IS NOT NULL", args).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }
    return mapOf("total" to total, "quieted" to quieted, "codes" to codes, "perApp" to perApp, "perHour" to hours.toList(), "perDay" to days)
  }

  companion object {
    @Volatile private var instance: PulseDb? = null
    fun get(context: Context): PulseDb = instance ?: synchronized(this) {
      instance ?: PulseDb(context.applicationContext).also { instance = it }
    }
  }
}
