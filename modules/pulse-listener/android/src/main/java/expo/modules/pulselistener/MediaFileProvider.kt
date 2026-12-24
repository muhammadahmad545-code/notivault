package expo.modules.pulselistener

import androidx.core.content.FileProvider

/** Lets another app open one saved file the user chose. Its own class, so it never clashes with other providers. */
class MediaFileProvider : FileProvider()
