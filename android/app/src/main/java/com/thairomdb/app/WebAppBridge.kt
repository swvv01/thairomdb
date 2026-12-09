package com.thairomdb.app

import android.content.ActivityNotFoundException
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.webkit.JavascriptInterface
import java.io.ByteArrayOutputStream

class WebAppBridge(
    private val context: Context,
    private val onGoogleSignInRequested: () -> Unit
) {
    private val mainHandler = Handler(Looper.getMainLooper())

    @JavascriptInterface
    fun openInChrome(url: String) {
        val trimmed = url.trim()
        if (!trimmed.startsWith("https://") && !trimmed.startsWith("http://")) {
            return
        }
        mainHandler.post {
            val uri = Uri.parse(trimmed)
            val chromeIntent = Intent(Intent.ACTION_VIEW, uri).apply {
                setPackage("com.android.chrome")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            try {
                context.startActivity(chromeIntent)
            } catch (_: ActivityNotFoundException) {
                val fallbackIntent = Intent(Intent.ACTION_VIEW, uri).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                try {
                    context.startActivity(fallbackIntent)
                } catch (_: ActivityNotFoundException) {
                    // Ignore if no browser is available on device
                }
            }
        }
    }

    @JavascriptInterface
    fun readClipboardImageBase64(): String {
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
            ?: return ""
        val clip = clipboard.primaryClip ?: return ""
        val resolver = context.contentResolver

        for (i in 0 until clip.itemCount) {
            val uri = clip.getItemAt(i).uri ?: continue
            val mimeType = resolver.getType(uri) ?: "image/png"
            if (!mimeType.startsWith("image/")) continue

            try {
                resolver.openInputStream(uri)?.use { input ->
                    val buffer = ByteArrayOutputStream()
                    val chunk = ByteArray(8192)
                    var total = 0
                    val maxBytes = 15 * 1024 * 1024
                    while (true) {
                        val read = input.read(chunk)
                        if (read <= 0) break
                        total += read
                        if (total > maxBytes) return ""
                        buffer.write(chunk, 0, read)
                    }
                    val encoded = Base64.encodeToString(buffer.toByteArray(), Base64.NO_WRAP)
                    return "data:$mimeType;base64,$encoded"
                }
            } catch (_: Exception) {
                return ""
            }
        }
        return ""
    }

    @JavascriptInterface
    fun readClipboardText(): String {
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
            ?: return ""
        val clip = clipboard.primaryClip ?: return ""
        if (clip.itemCount == 0) return ""
        return clip.getItemAt(0).coerceToText(context)?.toString() ?: ""
    }

    @JavascriptInterface
    fun signInWithGoogle() {
        mainHandler.post {
            onGoogleSignInRequested()
        }
    }
}
