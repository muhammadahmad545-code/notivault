package expo.modules.pulselistener

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.database.ContentObserver
import android.database.Cursor
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import android.provider.DocumentsContract
import android.provider.DocumentsContract.Document
import android.webkit.MimeTypeMap
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.InputStream

/**
 * Keeps copies of the voice notes, photos, videos and documents an app saves on the phone, so they
 * are still here after the sender deletes them.
 *
 * The user picks each folder (WhatsApp's media folder, or any other app's) once in Android's own folder
 * screen; nothing else on the phone can be read. Android's file provider reports changes in a folder while a listing of it is held open,
 * so new files are copied within about a second. All work runs on one background thread.
 */
class MediaVault private constructor(private val context: Context) {
  private val thread = HandlerThread("notivault-media").apply { start() }
  private val handler = Handler(thread.looper)
  private val db get() = PulseDb.get(context)
  private val dir get() = File(context.filesDir, "media").apply { mkdirs() }

  /**
   * A folder the user connected. `root` is the document id of WhatsApp's Media folder inside `tree`.
   * `label` is set for any other app's folder: there every file counts, and its type says what it is.
   */
  data class Source(val tree: Uri, val root: String, val pkg: String, val since: Long, val label: String? = null)

  /** One open folder. `kind` is null for the Media folder itself, which only holds other folders. */
  private inner class Watch(val source: Source, val docId: String, val kind: String?) {
    var cursor: Cursor? = null
    var pending = false
    var cost = 0L
    val observer = object : ContentObserver(handler) {
      override fun onChange(selfChange: Boolean) = schedule(this@Watch, true)
    }

    fun close() {
      cursor?.let { c -> runCatching { c.unregisterContentObserver(observer) }; runCatching { c.close() } }
      cursor = null
    }
  }

  private val watches = LinkedHashMap<String, Watch>()
  /** Files that could not be copied yet, with how often it was tried. */
  private val tries = HashMap<String, Int>()

  private data class Doc(val id: String, val name: String, val mime: String?, val size: Long, val modified: Long) {
    val isFolder get() = mime == Document.MIME_TYPE_DIR
  }

  // ---- connecting a folder ------------------------------------------------------------------------

  fun sources(): List<Source> {
    val array = try { JSONArray(Pulse.prefs(context).getString("mediaFolders", "[]")) } catch (e: Exception) { return emptyList() }
    val allowed = context.contentResolver.persistedUriPermissions.filter { it.isReadPermission }.map { it.uri.toString() }.toSet()
    return (0 until array.length()).mapNotNull { array.optJSONObject(it) }.filter { it.optString("tree") in allowed }
      .map { Source(Uri.parse(it.optString("tree")), it.optString("root"), it.optString("package"), it.optLong("since"), it.optString("label").ifEmpty { null }) }
  }

  private fun saveSources(list: List<Source>) {
    val array = JSONArray()
    list.forEach { array.put(JSONObject().put("tree", it.tree.toString()).put("root", it.root).put("package", it.pkg).put("since", it.since).put("label", it.label ?: "")) }
    Pulse.prefs(context).edit().putString("mediaFolders", array.toString()).apply()
  }

  /** Keeps access to the folder the user picked. Returns the app it belongs to, or null when it is not a WhatsApp media folder. */
  fun connect(tree: Uri): String? {
    val picked = DocumentsContract.getTreeDocumentId(tree)
    val root = listOf("", "/Media", "/WhatsApp/Media", "/WhatsApp Business/Media").map { picked + it }.firstOrNull { id ->
      val folders = runCatching { list(tree, id) }.getOrNull()
      folders != null && (folders.any { it.isFolder && Messages.folderKind(it.name) != null } || (id.endsWith("/Media") && id.contains("whatsapp", true)))
    } ?: return null
    context.contentResolver.takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION)
    val pkg = if (root.contains("w4b") || root.contains("WhatsApp Business")) BUSINESS else WHATSAPP
    saveSources(sources().filter { it.pkg != pkg } + Source(tree, root, pkg, System.currentTimeMillis()))
    restart()
    return pkg
  }

  /** Keeps access to a folder of any app. Its name says which app it belongs to, when there is one by that name. */
  fun connectAny(tree: Uri): String {
    val root = DocumentsContract.getTreeDocumentId(tree)
    // WhatsApp's own folder is understood better the other way.
    connect(tree)?.let { return if (it == BUSINESS) "WhatsApp Business" else "WhatsApp" }
    val label = root.trimEnd('/').substringAfterLast('/').substringAfterLast(':').ifEmpty { "Folder" }
    val pkg = Apps.named(context, label) ?: "folder:$root"
    context.contentResolver.takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION)
    saveSources(sources().filter { it.pkg != pkg } + Source(tree, root, pkg, System.currentTimeMillis(), label))
    restart()
    return label
  }

  fun disconnect(pkg: String) {
    val (gone, rest) = sources().partition { it.pkg == pkg }
    saveSources(rest)
    gone.forEach { runCatching { context.contentResolver.releasePersistableUriPermission(it.tree, Intent.FLAG_GRANT_READ_URI_PERMISSION) } }
    restart()
  }

  fun installed(pkg: String): Boolean = try { context.packageManager.getApplicationInfo(pkg, 0); true } catch (e: PackageManager.NameNotFoundException) { false }

  // ---- watching -----------------------------------------------------------------------------------

  /** Opens every folder, or looks through the ones already open. Safe to call at any time. */
  fun start() {
    handler.post {
      guarded {
        sources().forEach { s -> if (watches.values.none { it.source == s && it.docId == s.root }) watch(s, s.root, if (s.label != null) ANY else null) else watches.values.filter { it.source == s }.toList().forEach { scan(it) } }
        prune()
      }
    }
  }

  private fun restart() {
    handler.post {
      guarded {
        watches.values.forEach { it.close() }
        watches.clear()
        sources().forEach { watch(it, it.root, if (it.label != null) ANY else null) }
      }
    }
  }

  /** A message that carries a file just arrived: match it, and look for the file even if no change was reported. */
  fun expect(pkg: String, kinds: Set<String>) {
    handler.post { guarded { relink() } }
    handler.post { watches.values.filter { it.source.pkg == pkg && (it.kind in kinds || it.kind == ANY) }.forEach { schedule(it, true) } }
  }

  private inline fun guarded(work: () -> Unit) {
    try {
      work()
    } catch (e: Exception) {
      // A folder that went away, or a phone out of space, must never stop notifications being saved.
      android.util.Log.w("Notivault", "Saving media: ${e.javaClass.simpleName} at ${e.stackTrace.firstOrNull { "pulselistener" in it.className }}")
    }
  }

  private fun watch(source: Source, docId: String, kind: String?) {
    val key = "${source.tree}|$docId"
    if (watches.containsKey(key) || kind == ANY && watches.size >= MAX_FOLDERS) return
    val w = Watch(source, docId, kind)
    watches[key] = w
    scan(w)
  }

  /**
   * Looks at a folder again soon. Listing a folder with thousands of photos takes a while, so the wait
   * grows with what the last look cost. `again` adds one more look afterwards, for changes made meanwhile.
   */
  private fun schedule(w: Watch, again: Boolean) {
    if (w.pending) return
    w.pending = true
    handler.postDelayed({
      w.pending = false
      if (watches.containsValue(w)) {
        guarded { scan(w) }
        if (again) schedule(w, false)
      }
    }, (w.cost * 10).coerceIn(700, 30_000))
  }

  private fun childrenUri(tree: Uri, docId: String) = DocumentsContract.buildChildDocumentsUriUsingTree(tree, docId)

  private fun read(c: Cursor): List<Doc> {
    val out = ArrayList<Doc>(c.count)
    c.moveToPosition(-1)
    while (c.moveToNext()) out.add(Doc(c.getString(0), c.getString(1) ?: "", c.getString(2), if (c.isNull(3)) 0 else c.getLong(3), if (c.isNull(4)) 0 else c.getLong(4)))
    return out
  }

  private fun list(tree: Uri, docId: String): List<Doc>? = context.contentResolver.query(childrenUri(tree, docId), COLUMNS, null, null, null)?.use(::read)

  private fun scan(w: Watch) {
    val began = SystemClock.elapsedRealtime()
    val fresh = try { context.contentResolver.query(childrenUri(w.source.tree, w.docId), COLUMNS, null, null, null) } catch (e: Exception) { null }
    if (fresh == null) {
      w.close()
      watches.values.remove(w)
      return
    }
    fresh.registerContentObserver(w.observer)
    w.close()
    w.cursor = fresh
    val docs = read(fresh)
    w.cost = SystemClock.elapsedRealtime() - began

    val folders = docs.filter { it.isFolder }
    if (w.kind == null) {
      val kinds = kinds()
      folders.forEach { f -> Messages.folderKind(f.name)?.let { if (it in kinds) watch(w.source, f.id, it) } }
      return
    }
    // Voice notes sit in one folder per week (202652); only the newest two can still get files.
    val weeks = folders.filter { f -> f.name.isNotEmpty() && f.name.all { it.isDigit() } }.sortedByDescending { it.name }.take(2)
    // "Sent" holds the user's own files.
    val others = folders.filter { f -> f.name.isNotEmpty() && !f.name.all { it.isDigit() } && !f.name.equals("Sent", true) && !f.name.startsWith(".") }
    (if (w.kind == ANY) folders.filter { !it.name.startsWith(".") } else weeks + others).forEach { watch(w.source, it.id, w.kind) }

    val known = db.knownIn(w.docId)
    val files = docs.filter { !it.isFolder && !it.name.startsWith(".") }
    val since = maxOf(w.source.since, cutoff())
    var added = false
    for (f in files) {
      if (f.id in known || f.size <= 0 || f.modified < since) continue
      if (f.size > MAX_FILE || (tries[f.id] ?: 0) >= MAX_TRIES) continue
      if (save(w, f)) added = true else {
        tries[f.id] = (tries[f.id] ?: 0) + 1
        schedule(w, false)
      }
    }
    val present = files.mapTo(HashSet()) { it.id }
    val gone = known.filter { (id, here) -> here && id !in present }.keys.toList()
    if (gone.isNotEmpty()) db.markMediaGone(gone, if (Messages.isCleanUp(gone.size)) "cleanup" else "removed", System.currentTimeMillis())
    if (added) {
      relink()
      prune()
    }
    if (added || gone.isNotEmpty()) Pulse.changed()
  }

  // ---- copying ------------------------------------------------------------------------------------

  private fun kinds(): Set<String> {
    val saved = Pulse.prefs(context).getString("mediaKinds", null) ?: return ALL_KINDS
    val on = saved.split(',').toSet()
    return if (Messages.VOICE in on) on + Messages.AUDIO else on
  }

  private fun hasRoom(size: Long) = context.filesDir.usableSpace > size + KEEP_FREE

  private fun tempFile() = File.createTempFile("copy", ".part", dir)

  /** Copies one file. False when WhatsApp was still writing it (or it vanished): the next look decides. */
  private fun save(w: Watch, f: Doc): Boolean {
    if (!hasRoom(f.size)) return true
    val mime = f.mime?.takeIf { it != "application/octet-stream" } ?: mimeOf(f.name)
    val kind = if (w.kind == ANY) Messages.fileKind(f.name, mime) else w.kind!!
    if (w.kind == ANY && kind !in kinds()) return true
    val uri = DocumentsContract.buildDocumentUriUsingTree(w.source.tree, f.id)
    val temp = tempFile()
    try {
      val copied = context.contentResolver.openInputStream(uri)?.use { copy(it, temp, MAX_FILE) } ?: return false
      val now = runCatching { context.contentResolver.query(uri, COLUMNS, null, null, null)?.use { read(it).firstOrNull() } }.getOrNull()
      // Gone already? Then this copy is all there is: keep it if it is whole.
      if (copied != (now?.size ?: f.size) || copied == 0L) return false
      store(temp, PulseDb.NewMedia(f.id, w.docId, w.source.pkg, kind, f.name, mime, copied, duration(temp, kind), f.modified))
      return true
    } catch (e: Exception) {
      return false
    } finally {
      temp.delete()
    }
  }

  /** Chat apps can attach a photo to the notification itself. It is small, but it names its sender for certain. */
  fun savePreview(noteId: Long, pkg: String, uri: Uri, mime: String) {
    if (Messages.PHOTO !in kinds() || !hasRoom(MAX_PREVIEW)) return
    // Runs while a notification is being saved, so nothing here may stop that.
    val temp = try { tempFile() } catch (e: Exception) { return }
    try {
      val copied = context.contentResolver.openInputStream(uri)?.use { copy(it, temp, MAX_PREVIEW) } ?: return
      if (copied > 0) store(temp, PulseDb.NewMedia("n:$noteId", "", pkg, Messages.PHOTO, "Photo", mime, copied, null, System.currentTimeMillis(), noteId, true))
    } catch (e: Exception) {
      // No preview, then.
    } finally {
      temp.delete()
    }
  }

  private fun copy(from: InputStream, to: File, max: Long): Long = to.outputStream().use { out ->
    val buffer = ByteArray(64 * 1024)
    var total = 0L
    while (true) {
      val n = from.read(buffer)
      if (n < 0) break
      total += n
      if (total > max) throw IllegalStateException("too large")
      out.write(buffer, 0, n)
    }
    total
  }

  private fun store(temp: File, media: PulseDb.NewMedia) {
    val id = db.addMedia(media)
    if (id < 0) return
    val ext = media.name.substringAfterLast('.', "").lowercase().filter { it.isLetterOrDigit() }.take(8)
      .ifEmpty { MimeTypeMap.getSingleton().getExtensionFromMimeType(media.mime) ?: "bin" }
    val file = File(dir, "$id.$ext")
    if (temp.renameTo(file)) db.setMediaPath(id, file.path) else db.forgetMedia(id)
  }

  private fun mimeOf(name: String): String? = when (val ext = name.substringAfterLast('.', "").lowercase()) {
    "opus" -> "audio/ogg"
    else -> MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext)
  }

  private fun duration(file: File, kind: String): Long? {
    if (kind == Messages.PHOTO || kind == Messages.DOCUMENT) return null
    val reader = MediaMetadataRetriever()
    return try {
      reader.setDataSource(file.path)
      reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull()
    } catch (e: Exception) {
      null
    } finally {
      runCatching { reader.release() }
    }
  }

  // ---- matching files to messages -----------------------------------------------------------------

  private fun relink() {
    val since = System.currentTimeMillis() - 25 * 60 * 60_000L
    var linked = false
    for (m in db.looseMedia(since)) {
      val link = Messages.match(m.kind, m.at, m.seconds, db.waitingMessages(m.pkg, since)) ?: continue
      db.previewsOf(link.id).forEach(::remove)
      db.linkMedia(m.id, link.id, link.sure)
      linked = true
    }
    if (linked) Pulse.changed()
  }

  // ---- removing -----------------------------------------------------------------------------------

  /** Deletes one saved copy. WhatsApp's own file is never touched. */
  @Synchronized
  fun remove(id: Long) {
    db.mediaFile(id)?.let { File(it.path).delete() }
    db.forgetMedia(id)
  }

  fun removeAll() {
    db.allMedia().forEach(::remove)
    dir.listFiles()?.forEach { it.delete() }
  }

  private fun cutoff(): Long {
    val days = Pulse.prefs(context).getInt("retentionDays", 30)
    return if (days > 0) System.currentTimeMillis() - days * 24L * 60 * 60 * 1000 else 0
  }

  /** Applies "keep history for" and the space limit, oldest first. */
  private fun prune() {
    val old = cutoff()
    if (old > 0) db.expiredMedia(old).forEach(::remove)
    db.mediaOverLimit(Pulse.prefs(context).getInt("mediaLimitMb", DEFAULT_LIMIT_MB) * 1024L * 1024).forEach(::remove)
  }

  fun applyOptions(kinds: String, limitMb: Int) {
    val prefs = Pulse.prefs(context)
    val changed = prefs.getString("mediaKinds", null) != kinds
    prefs.edit().putString("mediaKinds", kinds).putInt("mediaLimitMb", limitMb).apply()
    if (changed) restart()
    handler.post { guarded { prune() } }
  }

  fun pruneSoon() {
    handler.post { guarded { prune() } }
  }

  companion object {
    const val WHATSAPP = "com.whatsapp"
    const val BUSINESS = "com.whatsapp.w4b"
    const val DEFAULT_LIMIT_MB = 1024
    /** The kind of a watched folder that holds files of every kind. */
    private const val ANY = "any"
    private const val MAX_FOLDERS = 60
    private const val MAX_FILE = 100L * 1024 * 1024
    private const val MAX_TRIES = 20
    private const val MAX_PREVIEW = 20L * 1024 * 1024
    private const val KEEP_FREE = 300L * 1024 * 1024
    private val ALL_KINDS = setOf(Messages.VOICE, Messages.AUDIO, Messages.PHOTO, Messages.VIDEO, Messages.DOCUMENT)
    private val COLUMNS = arrayOf(Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE, Document.COLUMN_SIZE, Document.COLUMN_LAST_MODIFIED)

    val PICTURES: Uri = DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:Pictures")

    /** Where Android's folder screen should open. */
    fun folderHint(pkg: String): Uri = DocumentsContract.buildDocumentUri(
      "com.android.externalstorage.documents",
      "primary:Android/media/$pkg/${if (pkg == BUSINESS) "WhatsApp Business" else "WhatsApp"}/Media"
    )

    @Volatile private var instance: MediaVault? = null
    fun get(context: Context): MediaVault = instance ?: synchronized(this) {
      instance ?: MediaVault(context.applicationContext).also { instance = it }
    }
  }
}
