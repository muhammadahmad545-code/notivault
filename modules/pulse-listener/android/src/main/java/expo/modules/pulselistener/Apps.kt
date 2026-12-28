package expo.modules.pulselistener

import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.graphics.Bitmap
import android.graphics.Canvas
import android.os.Build
import java.io.File

/** The apps on this phone that have a screen of their own, for choosing which ones to save. Never leaves the phone. */
object Apps {
  private const val ICON_SIZE = 144
  private val CHAT = setOf(
    "com.whatsapp", "com.whatsapp.w4b", "org.telegram.messenger", "org.thoughtcrime.securesms", "com.facebook.orca", "com.instagram.android", "com.snapchat.android",
    "com.google.android.apps.messaging", "com.samsung.android.messaging", "com.android.mms", "com.viber.voip", "com.imo.android.imoim", "jp.naver.line.android", "com.tencent.mm",
    "com.discord", "com.Slack", "com.microsoft.teams", "com.google.android.gm", "com.microsoft.office.outlook", "com.google.android.apps.dynamite",
  )

  fun installed(context: Context): List<Map<String, Any?>> {
    val pm = context.packageManager
    return pm.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)
      .mapNotNull { it.activityInfo?.applicationInfo }.distinctBy { it.packageName }.filter { it.packageName != context.packageName }
      .map { app ->
        val social = app.packageName in CHAT || (Build.VERSION.SDK_INT >= 26 && app.category == ApplicationInfo.CATEGORY_SOCIAL)
        mapOf("package" to app.packageName, "app" to pm.getApplicationLabel(app).toString(), "social" to social)
      }
  }

  /** The app's own icon as a small picture in the cache, or null when the app is not on this phone. */
  fun icon(context: Context, pkg: String): String? = try {
    val pm = context.packageManager
    val file = File(context.cacheDir, "icon-$pkg.png")
    if (!file.exists() || file.lastModified() < pm.getPackageInfo(pkg, 0).lastUpdateTime) {
      val drawable = pm.getApplicationIcon(pkg)
      val bitmap = Bitmap.createBitmap(ICON_SIZE, ICON_SIZE, Bitmap.Config.ARGB_8888)
      drawable.setBounds(0, 0, ICON_SIZE, ICON_SIZE)
      drawable.draw(Canvas(bitmap))
      // Written aside first, so a picture is never read half finished.
      val temp = File.createTempFile("icon", ".part", context.cacheDir)
      temp.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
      temp.renameTo(file)
    }
    "file://${file.path}"
  } catch (e: Exception) {
    null
  }

  /** The app with this name, so that a folder called "Telegram" is known to be Telegram's. */
  fun named(context: Context, label: String): String? = installed(context).firstOrNull { (it["app"] as String).equals(label, true) }?.get("package") as String?
}
