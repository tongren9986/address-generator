package app.addressgenerator.mobile

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.os.Bundle
import android.view.WindowInsets
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader

class MainActivity : Activity() {
    private lateinit var web: WebView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()
        web = WebView(this)
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
        }
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true

            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                val uri = request.url
                if (uri.scheme == "https" && request.method == "GET") {
                    loader.shouldInterceptRequest(uri)?.let { return it }
                    if (!request.isForMainFrame && uri.authority in setOf("ipwho.is", "ipapi.co")) return null
                }
                return WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", emptyMap(), null)
            }
        }
        web.addJavascriptInterface(ClipboardBridge(getSystemService(ClipboardManager::class.java)), "AndroidBridge")
        if (android.os.Build.VERSION.SDK_INT >= 35) {
            web.setOnApplyWindowInsetsListener { view, insets ->
                val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
                insets
            }
        }
        setContentView(web)
        web.loadUrl("https://appassets.androidplatform.net/assets/www/index.html")
    }

    override fun onDestroy() {
        web.removeJavascriptInterface("AndroidBridge")
        web.destroy()
        super.onDestroy()
    }
}

class ClipboardBridge(private val clipboard: ClipboardManager?) {
    @JavascriptInterface
    fun copyText(text: String): Boolean {
        val manager = clipboard ?: return false
        if (text.length > 65536) return false
        return runCatching {
            manager.setPrimaryClip(ClipData.newPlainText("Address", text))
            true
        }.getOrDefault(false)
    }
}
