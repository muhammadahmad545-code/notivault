package expo.modules.pulselistener

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Build
import android.os.Handler
import android.os.Looper

/** Plays one saved voice note at a time. Everything runs on the main thread. */
object VoicePlayer {
  var onState: ((Map<String, Any?>) -> Unit)? = null
  private val main = Handler(Looper.getMainLooper())
  private var player: MediaPlayer? = null
  private var id = 0L
  private var speed = 1f
  private var audio: AudioManager? = null
  private var focus: AudioFocusRequest? = null
  private val attributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
  private val tick = object : Runnable {
    override fun run() {
      emit()
      if (player?.isPlaying == true) main.postDelayed(this, 200)
    }
  }

  private fun emit(error: Boolean = false) {
    val p = player
    onState?.invoke(mapOf(
      "id" to id.toDouble(), "playing" to (p?.isPlaying == true), "active" to (p != null), "error" to error,
      "positionMs" to (p?.currentPosition ?: 0).toDouble(), "durationMs" to (p?.duration ?: 0).toDouble()
    ))
  }

  /** Plays from the start, or goes on from where this one was paused. */
  fun play(context: Context, mediaId: Long, path: String) {
    main.post {
      if (id != mediaId || player == null) {
        release()
        id = mediaId
        try {
          player = MediaPlayer().apply {
            setAudioAttributes(attributes)
            setDataSource(path)
            prepare()
            setOnCompletionListener { stop() }
          }
        } catch (e: Exception) {
          release()
          emit(true)
          return@post
        }
      }
      takeFocus(context)
      runCatching { player?.let { it.playbackParams = it.playbackParams.setSpeed(speed) } }
      player?.start()
      main.removeCallbacks(tick)
      tick.run()
    }
  }

  fun pause() {
    main.post {
      player?.takeIf { it.isPlaying }?.pause()
      dropFocus()
      emit()
    }
  }

  fun seek(ms: Int) {
    main.post {
      player?.seekTo(ms.coerceIn(0, player?.duration ?: 0))
      emit()
    }
  }

  fun setSpeed(value: Float) {
    main.post {
      speed = value.coerceIn(0.5f, 2f)
      // Setting the speed also starts playback, so only touch it while playing.
      player?.takeIf { it.isPlaying }?.let { p -> runCatching { p.playbackParams = p.playbackParams.setSpeed(speed) } }
    }
  }

  fun stop() {
    main.post {
      release()
      emit()
    }
  }

  private fun release() {
    main.removeCallbacks(tick)
    player?.release()
    player = null
    dropFocus()
  }

  /** Pauses music while a voice note plays, and pauses the voice note when a call comes in. */
  private fun takeFocus(context: Context) {
    if (Build.VERSION.SDK_INT < 26 || focus != null) return
    val manager = context.getSystemService(AudioManager::class.java)
    val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(attributes)
      .setOnAudioFocusChangeListener { change -> if (change == AudioManager.AUDIOFOCUS_LOSS || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) pause() }
      .build()
    manager.requestAudioFocus(request)
    audio = manager
    focus = request
  }

  private fun dropFocus() {
    if (Build.VERSION.SDK_INT >= 26) focus?.let { audio?.abandonAudioFocusRequest(it) }
    focus = null
  }
}
