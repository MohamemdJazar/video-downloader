package expo.modules.videoengine

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Environment
import android.provider.MediaStore
import android.webkit.MimeTypeMap
import androidx.core.os.bundleOf
import com.yausername.youtubedl_android.YoutubeDL
import com.yausername.youtubedl_android.YoutubeDLRequest
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors

/**
 * Runs yt-dlp inside the app (youtubedl-android) and saves finished files straight into the
 * phone's gallery via MediaStore (Movies/تحميل فيديو, or Music/تحميل فيديو for audio).
 * Requires Android 10+ (minSdk 29) so no storage permission is needed.
 */
class VideoEngineModule : Module() {
  private val pool = Executors.newCachedThreadPool()
  private var ready = false

  private val ctx: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  @Synchronized
  private fun ensureInit() {
    if (ready) return
    YoutubeDL.getInstance().init(ctx)
    // Newer youtubedl-android versions initialise ffmpeg inside init(); older ones need FFmpeg.init().
    try {
      val c = Class.forName("com.yausername.ffmpeg.FFmpeg")
      val inst = c.getMethod("getInstance").invoke(null)
      c.getMethod("init", Context::class.java).invoke(inst, ctx)
    } catch (_: Throwable) {
    }
    ready = true
  }

  private fun engineVersion(): String = try {
    YoutubeDL.getInstance().version(ctx) ?: ""
  } catch (_: Throwable) {
    ""
  }

  private fun formatFor(quality: String): List<String> = when (quality) {
    "audio" -> listOf("-f", "bestaudio/best", "-x", "--audio-format", "mp3", "--audio-quality", "0")
    else -> {
      val h = quality.toIntOrNull() ?: 720
      // Prefer H.264/AAC in MP4 so every gallery app can play the file.
      listOf(
        "-f",
        "bv*[height<=$h][ext=mp4]+ba[ext=m4a]/b[height<=$h][ext=mp4]/bv*[height<=$h]+ba/b[height<=$h]/b",
        "--merge-output-format", "mp4"
      )
    }
  }

  private fun mimeOf(file: File): String =
    MimeTypeMap.getSingleton().getMimeTypeFromExtension(file.extension.lowercase())
      ?: if (file.extension.lowercase() == "mp3") "audio/mpeg" else "video/mp4"

  private fun saveToGallery(file: File): JSONObject {
    val mime = mimeOf(file)
    val isAudio = mime.startsWith("audio/")
    val resolver = ctx.contentResolver
    val collection = if (isAudio) MediaStore.Audio.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
    else MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
    val values = ContentValues().apply {
      put(MediaStore.MediaColumns.DISPLAY_NAME, file.name)
      put(MediaStore.MediaColumns.MIME_TYPE, mime)
      put(MediaStore.MediaColumns.RELATIVE_PATH, (if (isAudio) Environment.DIRECTORY_MUSIC else Environment.DIRECTORY_MOVIES) + "/تحميل فيديو")
      put(MediaStore.MediaColumns.IS_PENDING, 1)
    }
    val uri = resolver.insert(collection, values) ?: throw IllegalStateException("تعذر إنشاء الملف في الاستوديو")
    try {
      resolver.openOutputStream(uri)!!.use { out -> file.inputStream().use { it.copyTo(out) } }
      values.clear()
      values.put(MediaStore.MediaColumns.IS_PENDING, 0)
      resolver.update(uri, values, null, null)
    } catch (t: Throwable) {
      resolver.delete(uri, null, null)
      throw t
    }
    return JSONObject().put("uri", uri.toString()).put("name", file.name).put("mime", mime)
  }

  override fun definition() = ModuleDefinition {
    Name("VideoEngine")
    Events("onProgress")

    AsyncFunction("init") { promise: Promise ->
      pool.execute {
        try {
          ensureInit()
          promise.resolve(engineVersion())
        } catch (t: Throwable) {
          promise.reject("ERR_INIT", t.message ?: "init failed", t)
        }
      }
    }

    AsyncFunction("getInfo") { url: String, promise: Promise ->
      pool.execute {
        try {
          ensureInit()
          val info = YoutubeDL.getInstance().getInfo(url)
          val heights = JSONArray()
          (info.formats ?: arrayListOf()).mapNotNull { f -> f.height.takeIf { it > 0 } }
            .distinct().sortedDescending().forEach { heights.put(it) }
          val o = JSONObject()
            .put("title", info.title ?: info.fulltitle ?: url)
            .put("uploader", info.uploader ?: "")
            .put("duration", info.duration)
            .put("thumbnail", info.thumbnail ?: "")
            .put("site", info.extractorKey ?: info.extractor ?: "")
            .put("heights", heights)
          promise.resolve(o.toString())
        } catch (t: Throwable) {
          promise.reject("ERR_INFO", (t.message ?: "analysis failed").lines().lastOrNull { it.isNotBlank() }, t)
        }
      }
    }

    AsyncFunction("download") { id: String, url: String, quality: String, promise: Promise ->
      pool.execute {
        val tmp = File(ctx.cacheDir, "dl/$id")
        try {
          ensureInit()
          tmp.mkdirs()
          val req = YoutubeDLRequest(url)
          req.addOption("--no-playlist")
          req.addOption("--no-mtime")
          req.addOption("--windows-filenames")
          req.addOption("-o", tmp.absolutePath + "/%(title).80B [%(id)s].%(ext)s")
          val f = formatFor(quality)
          var i = 0
          while (i < f.size) {
            if (i + 1 < f.size && !f[i + 1].startsWith("-")) { req.addOption(f[i], f[i + 1]); i += 2 } else { req.addOption(f[i]); i += 1 }
          }
          YoutubeDL.getInstance().execute(req, id) { progress, eta, _ ->
            sendEvent("onProgress", bundleOf("id" to id, "percent" to progress.toDouble(), "eta" to eta.toDouble()))
          }
          val out = tmp.listFiles()?.filter { it.isFile && !it.name.endsWith(".part") && !it.name.endsWith(".ytdl") }
            ?.maxByOrNull { it.length() } ?: throw IllegalStateException("لم يتم العثور على الملف المنزّل")
          promise.resolve(saveToGallery(out).toString())
        } catch (t: Throwable) {
          val msg = (t.message ?: "download failed").lines().lastOrNull { it.isNotBlank() } ?: "download failed"
          promise.reject("ERR_DOWNLOAD", msg, t)
        } finally {
          tmp.deleteRecursively()
        }
      }
    }

    Function("cancel") { id: String ->
      try { YoutubeDL.getInstance().destroyProcessById(id) } catch (_: Throwable) { false }
    }

    AsyncFunction("updateEngine") { promise: Promise ->
      pool.execute {
        try {
          ensureInit()
          val status = YoutubeDL.getInstance().updateYoutubeDL(ctx)
          promise.resolve("${status ?: "DONE"}|${engineVersion()}")
        } catch (t: Throwable) {
          promise.reject("ERR_UPDATE", t.message ?: "update failed", t)
        }
      }
    }

    Function("openFile") { uri: String, mime: String ->
      try {
        val i = Intent(Intent.ACTION_VIEW).setDataAndType(Uri.parse(uri), mime)
          .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        ctx.startActivity(i)
        true
      } catch (_: Throwable) { false }
    }

    Function("deleteFile") { uri: String ->
      try { ctx.contentResolver.delete(Uri.parse(uri), null, null) > 0 } catch (_: Throwable) { false }
    }
  }
}
