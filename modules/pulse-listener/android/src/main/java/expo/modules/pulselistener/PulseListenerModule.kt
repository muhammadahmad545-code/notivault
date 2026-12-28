package expo.modules.pulselistener

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import android.app.Activity
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PulseError(message: String) : CodedException("ERR_PULSE", message, null)

class PulseListenerModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private fun db() = PulseDb.get(context)

  private fun start(intent: Intent) {
    try {
      context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    } catch (e: Exception) {
      context.startActivity(
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      )
    }
  }

  private var pendingPick: Promise? = null
  /** Turns what the user picked into the promise's answer. Null = just the address of the file. */
  private var onPicked: ((Uri) -> Any?)? = null

  private fun pick(intent: Intent, promise: Promise, problem: String = "No file app on this phone can do this.", then: ((Uri) -> Any?)? = null) {
    val activity = appContext.currentActivity ?: return promise.reject(PulseError("Notivault is not in the foreground."))
    pendingPick?.resolve(null)
    pendingPick = promise
    onPicked = then
    try {
      activity.startActivityForResult(intent, PICK_REQUEST)
    } catch (e: Exception) {
      pendingPick = null
      promise.reject(PulseError(problem))
    }
  }

  private fun readUri(uri: String): ByteArray {
    val stream = context.contentResolver.openInputStream(Uri.parse(uri)) ?: throw PulseError("Could not open that file.")
    return stream.use { input ->
      val out = java.io.ByteArrayOutputStream()
      val buffer = ByteArray(64 * 1024)
      while (true) {
        val n = input.read(buffer)
        if (n < 0) break
        out.write(buffer, 0, n)
        if (out.size() > MAX_BACKUP_BYTES) throw PulseError("That file is too large to be a Notivault backup.")
      }
      out.toByteArray()
    }
  }

  private fun openBackup(uri: String, password: String?): org.json.JSONObject = try {
    BackupFile.open(readUri(uri), password)
  } catch (e: BackupFile.NeedsPassword) {
    throw CodedException("ERR_NEEDS_PASSWORD", e.message, null)
  } catch (e: BackupFile.WrongPassword) {
    throw CodedException("ERR_WRONG_PASSWORD", e.message, null)
  } catch (e: BackupFile.Invalid) {
    throw PulseError(e.message ?: "This is not a Notivault backup file.")
  }

  override fun definition() = ModuleDefinition {
    Name("PulseListener")

    Events("onNotification", "onChange", "onPlayer")

    OnCreate {
      Pulse.listener = { row -> runCatching { sendEvent("onNotification", row) } }
      // Android drops an app's alarms when it is force-stopped, so set them again on every start.
      runCatching { Pulse.rearmReminders(context) }
      Pulse.changeListener = { runCatching { sendEvent("onChange", emptyMap<String, Any?>()) } }
      VoicePlayer.onState = { state -> runCatching { sendEvent("onPlayer", state) } }
      runCatching { MediaVault.get(context).start() }
    }

    OnDestroy {
      Pulse.listener = null
      Pulse.changeListener = null
      VoicePlayer.onState = null
      VoicePlayer.stop()
    }

    Function("isListenerEnabled") {
      NotificationManagerCompat.getEnabledListenerPackages(context).contains(context.packageName)
    }

    Function("openListenerSettings") {
      val intent = if (Build.VERSION.SDK_INT >= 30) {
        Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS).putExtra(
          Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME,
          ComponentName(context, PulseListenerService::class.java).flattenToString()
        )
      } else {
        Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
      }
      start(intent)
    }

    Function("openAppInfo") {
      start(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}")))
    }

    Function("openExactAlarmSettings") {
      if (Build.VERSION.SDK_INT >= 31) start(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:${context.packageName}")))
    }

    AsyncFunction("query") { search: String?, pkg: String?, state: String?, chat: String?, beforeAt: Double?, beforeId: Double?, limit: Int ->
      db().query(search, pkg, state, chat, beforeAt?.toLong(), beforeId?.toLong(), limit)
    }

    AsyncFunction("chats") { db().chats() }

    AsyncFunction("hints") { db().hints() }

    AsyncFunction("clearHints") { db().deleteHints(Long.MAX_VALUE) }

    /** Opens the app a notification came from, at the right place when Android still knows it. */
    AsyncFunction("openSource") { id: Double ->
      val row = db().byId(id.toLong()) ?: throw PulseError("This notification no longer exists.")
      Pulse.openSource(context, row["key"] as String, row["package"] as String)
    }

    // ---- which apps to save ----

    Function("setSavedApps") { json: String -> Pulse.prefs(context).edit().putString("savedApps", json).apply() }

    AsyncFunction("installedApps") { Apps.installed(context) }

    AsyncFunction("appIcon") { pkg: String -> Apps.icon(context, pkg) }

    AsyncFunction("deleteChat") { pkg: String, chat: String ->
      db().chatIds(pkg, chat).forEach { id ->
        if (Pulse.reminderAt(context, id) != null) Pulse.cancelReminder(context, id)
        db().mediaOf(id).forEach { MediaVault.get(context).remove(it) }
      }
      db().deleteChat(pkg, chat)
    }

    // ---- saved media ----

    AsyncFunction("media") { filter: String?, beforeAt: Double?, beforeId: Double?, limit: Int ->
      db().media(filter, beforeAt?.toLong(), beforeId?.toLong(), limit)
    }

    AsyncFunction("mediaStatus") {
      val vault = MediaVault.get(context)
      val connected = vault.sources().map { it.pkg }.toSet()
      mapOf(
        "folders" to listOf(MediaVault.WHATSAPP to "WhatsApp", MediaVault.BUSINESS to "WhatsApp Business").map { (pkg, label) ->
          mapOf("package" to pkg, "label" to label, "installed" to vault.installed(pkg), "connected" to (pkg in connected))
        } + vault.sources().filter { it.label != null }.map { mapOf("package" to it.pkg, "label" to it.label, "installed" to true, "connected" to true) },
        "bytes" to db().mediaBytes().toDouble(),
        "count" to db().mediaCount()
      )
    }

    /** Android's folder screen, opened at the app's media folder. False when cancelled. */
    AsyncFunction("connectFolder") { pkg: String, promise: Promise ->
      val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
      if (Build.VERSION.SDK_INT >= 26) intent.putExtra(android.provider.DocumentsContract.EXTRA_INITIAL_URI, MediaVault.folderHint(pkg))
      pick(intent, promise) { uri ->
        if (MediaVault.get(context).connect(uri) == null) throw CodedException("ERR_WRONG_FOLDER", "That is not WhatsApp's Media folder. Try again and pick the folder called Media.", null)
        true
      }
    }

    /** Any other folder an app saves its files in, such as Pictures/Telegram. Resolves to its name, or null when cancelled. */
    AsyncFunction("addFolder") { promise: Promise ->
      val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
      if (Build.VERSION.SDK_INT >= 26) intent.putExtra(android.provider.DocumentsContract.EXTRA_INITIAL_URI, MediaVault.PICTURES)
      pick(intent, promise) { uri -> MediaVault.get(context).connectAny(uri) }
    }

    AsyncFunction("disconnectFolder") { pkg: String -> MediaVault.get(context).disconnect(pkg) }

    Function("setMediaOptions") { kinds: String, limitMb: Int -> MediaVault.get(context).applyOptions(kinds, limitMb) }

    Function("setDeletedAlerts") { on: Boolean -> Pulse.prefs(context).edit().putBoolean("deletedAlerts", on).apply() }

    AsyncFunction("starMedia") { id: Double, starred: Boolean -> db().starMedia(id.toLong(), starred) }

    AsyncFunction("deleteMedia") { id: Double -> MediaVault.get(context).remove(id.toLong()) }

    /** Opens a saved file in the phone's own viewer, or Android's share sheet. Settles when the user comes back. */
    AsyncFunction("openMedia") { id: Double, share: Boolean, promise: Promise ->
      val stored = db().mediaFile(id.toLong())
      if (stored == null) {
        promise.reject(PulseError("This file is no longer saved."))
        return@AsyncFunction
      }
      // Installing an app someone sent must not look like it comes from Notivault.
      if (!share && stored.path.endsWith(".apk")) {
        promise.reject(PulseError("Notivault does not open app files. Use Share to save it somewhere first."))
        return@AsyncFunction
      }
      val name = stored.name.ifEmpty { java.io.File(stored.path).name }
      val uri = androidx.core.content.FileProvider.getUriForFile(context, "${context.packageName}.notivault.media", java.io.File(stored.path), name)
      val mime = stored.mime ?: "application/octet-stream"
      val intent = if (share) {
        val send = Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        send.clipData = android.content.ClipData.newRawUri(name, uri)
        Intent.createChooser(send, name)
      } else {
        Intent(Intent.ACTION_VIEW).setDataAndType(uri, mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      pick(intent, promise, "No app on this phone can open this kind of file.") { true }
    }

    Function("play") { id: Double ->
      val stored = db().mediaFile(id.toLong()) ?: throw PulseError("This voice note is no longer saved.")
      VoicePlayer.play(context, id.toLong(), stored.path)
    }

    Function("pause") { VoicePlayer.pause() }

    Function("seek") { ms: Double -> VoicePlayer.seek(ms.toInt()) }

    Function("setSpeed") { speed: Double -> VoicePlayer.setSpeed(speed.toFloat()) }

    Function("stopPlayer") { VoicePlayer.stop() }

    AsyncFunction("setStarred") { id: Double, starred: Boolean -> db().setStarred(id.toLong(), starred) }

    AsyncFunction("remindLater") { id: Double, at: Double ->
      val row = db().byId(id.toLong()) ?: throw PulseError("This notification no longer exists.")
      Pulse.addReminder(context, id.toLong(), at.toLong(), row["app"] as String, row["title"] as String, row["text"] as String)
    }

    Function("reminderAt") { id: Double -> Pulse.reminderAt(context, id.toLong())?.toDouble() }

    Function("cancelReminder") { id: Double -> Pulse.cancelReminder(context, id.toLong()) }

    /** Copy text that holds a one-time code, hidden from clipboard previews. */
    Function("copySensitive") { text: String -> CopyCodeReceiver.copySensitive(context, text) }

    Function("notificationsEnabled") { NotificationManagerCompat.from(context).areNotificationsEnabled() }

    AsyncFunction("versions") { key: String -> db().versions(key) }

    AsyncFunction("byId") { id: Double -> db().byId(id.toLong()) }

    AsyncFunction("apps") { db().apps() }

    AsyncFunction("deleteAll") {
      Pulse.cancelAllReminders(context)
      VoicePlayer.stop()
      MediaVault.get(context).removeAll()
      db().deleteAll()
    }

    AsyncFunction("deleteOne") { id: Double ->
      Pulse.cancelReminder(context, id.toLong())
      db().mediaOf(id.toLong()).forEach { MediaVault.get(context).remove(it) }
      db().delete(id.toLong())
    }

    Function("setRules") { json: String -> Pulse.prefs(context).edit().putString("rules", json).apply() }

    AsyncFunction("setOptions") { codes: Boolean, includeOngoing: Boolean, retentionDays: Int ->
      Pulse.prefs(context).edit()
        .putBoolean("codes", codes)
        .putBoolean("includeOngoing", includeOngoing)
        .putInt("retentionDays", retentionDays)
        .apply()
      if (retentionDays > 0) db().prune(System.currentTimeMillis() - retentionDays * 24L * 60 * 60 * 1000)
      MediaVault.get(context).pruneSoon()
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode != PICK_REQUEST) return@OnActivityResult
      val promise = pendingPick ?: return@OnActivityResult
      pendingPick = null
      val then = onPicked
      onPicked = null
      val uri = payload.data?.data
      if (payload.resultCode != Activity.RESULT_OK || uri == null) return@OnActivityResult promise.resolve(null)
      if (then == null) return@OnActivityResult promise.resolve(uri.toString())
      // Looking into the folder can take a moment: keep it off the main thread.
      kotlin.concurrent.thread {
        try {
          promise.resolve(then(uri))
        } catch (e: CodedException) {
          promise.reject(e)
        } catch (e: Exception) {
          promise.reject(PulseError("Android did not give access to that folder. Try again."))
        }
      }
    }

    /** Android's "Save to" screen (Downloads, Drive, a USB stick...). Resolves to a content URI, or null if cancelled. */
    AsyncFunction("pickBackupDestination") { name: String, promise: Promise ->
      pick(Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, name), promise)
    }

    /** Android's file picker for a backup to restore. Resolves to a content URI, or null if cancelled. */
    AsyncFunction("pickBackupFile") { promise: Promise ->
      pick(
        Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
          .putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("application/json", "application/octet-stream", "text/plain")),
        promise
      )
    }

    /** Writes every notification plus the given settings to `uri`. Returns how many notifications were saved. */
    AsyncFunction("exportBackup") { uri: String, settingsJson: String, appVersion: String, password: String? ->
      val rows = db().backupRows()
      val plain = org.json.JSONObject()
        .put("format", BackupFile.FORMAT)
        .put("version", BackupFile.VERSION)
        .put("appVersion", appVersion)
        .put("exportedAt", System.currentTimeMillis())
        .put("settings", org.json.JSONObject(settingsJson))
        .put("notifications", rows)
      val bytes = BackupFile.seal(plain, password)
      val target = Uri.parse(uri)
      // Some providers (cloud drives) reject the truncate mode; a freshly created file is empty anyway.
      val out = runCatching { context.contentResolver.openOutputStream(target, "wt") }.getOrNull()
        ?: context.contentResolver.openOutputStream(target, "w")
        ?: throw PulseError("Could not write to that place.")
      out.use { it.write(bytes) }
      rows.length()
    }

    /** Checks a backup and describes it without changing anything. */
    AsyncFunction("inspectBackup") { uri: String, password: String? ->
      val backup = openBackup(uri, password)
      mapOf(
        "exportedAt" to backup.optLong("exportedAt", 0L).toDouble(),
        "count" to (backup.optJSONArray("notifications")?.length() ?: 0),
        "encrypted" to !password.isNullOrEmpty(),
        "settings" to (backup.optJSONObject("settings")?.toString() ?: "{}")
      )
    }

    /** Adds the backup's notifications to this phone, skipping ones already here. */
    AsyncFunction("importBackupNotifications") { uri: String, password: String? ->
      val backup = openBackup(uri, password)
      val (added, skipped) = db().importRows(backup.optJSONArray("notifications") ?: org.json.JSONArray())
      mapOf("added" to added, "skipped" to skipped)
    }
  }

  companion object {
    private const val PICK_REQUEST = 0x5B4C
    private const val MAX_BACKUP_BYTES = 200 * 1024 * 1024
  }
}
