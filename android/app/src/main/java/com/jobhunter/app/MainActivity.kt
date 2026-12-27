package com.jobhunter.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.res.ColorStateList
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning
import org.json.JSONObject
import kotlin.concurrent.thread

class MainActivity : ComponentActivity() {
    private lateinit var root: FrameLayout
    private lateinit var pc: Pc
    private var web: WebView? = null
    private var failed = false
    private var picking: ValueCallback<Array<Uri>>? = null

    private val pickFile = registerForActivityResult(ActivityResultContracts.GetContent()) { uri -> picking?.onReceiveValue(uri?.let { arrayOf(it) }); picking = null }
    private val askNotify = registerForActivityResult(ActivityResultContracts.RequestPermission()) { }
    private val back = object : OnBackPressedCallback(false) { override fun handleOnBackPressed() { web?.goBack() } }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        pc = Pc(this)
        root = FrameLayout(this).apply { setBackgroundColor(getColor(R.color.bg)) }
        WindowCompat.setDecorFitsSystemWindows(window, false)
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, i ->
            val b = i.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            v.setPadding(b.left, b.top, b.right, b.bottom); WindowInsetsCompat.CONSUMED
        }
        setContentView(root)
        onBackPressedDispatcher.addCallback(this, back)
        if (pc.token == null) showWelcome() else openApp(intent)
    }
    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); if (pc.token != null && intent.hasExtra("session")) openApp(intent) }
    override fun onStart() { super.onStart(); visible = true; if (failed) openApp(null) }
    override fun onStop() { super.onStop(); visible = false; if (pc.token != null) AlertWorker.watchFromApp(this) }
    override fun onResume() { super.onResume(); web?.onResume() }
    override fun onPause() { super.onPause(); web?.onPause() }
    override fun onDestroy() { web?.destroy(); super.onDestroy() }

    // ---- screens ----
    private fun screen(title: Int, vararg views: View) {
        web?.destroy(); web = null; back.isEnabled = false
        val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(24), dp(48), dp(24), dp(24)) }
        col.addView(text(getString(title), 26f, R.color.ink).apply { ViewCompat.setAccessibilityHeading(this, true) })
        for (v in views) col.addView(v, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = dp(16) })
        root.removeAllViews(); root.addView(ScrollView(this).apply { addView(col) }, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
    }
    private fun showWelcome(message: String? = null) {
        failed = false
        val link = EditText(this).apply { setHint(R.string.paste_hint); isSingleLine = true; setTextColor(getColor(R.color.ink)); setHintTextColor(getColor(R.color.dim)); inputType = android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_VARIATION_URI }
        val views = mutableListOf<View>(text(getString(R.string.welcome_body), 17f, R.color.ink))
        if (message != null) views += text(message, 16f, R.color.go).apply { accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE }
        views += button(R.string.scan, true) { scan() }
        views += link
        views += button(R.string.connect, false) { pair(link.text.toString()) }
        screen(R.string.welcome_title, *views.toTypedArray())
    }
    private fun showOffline() {
        failed = true
        screen(R.string.offline_title, text(getString(R.string.offline_body), 17f, R.color.ink), button(R.string.retry, true) { openApp(null) }, button(R.string.other_pc, false) { showWelcome() })
    }

    // ---- pairing ----
    private fun scan() {
        Toast.makeText(this, R.string.opening_scanner, Toast.LENGTH_LONG).show()
        GmsBarcodeScanning.getClient(this, GmsBarcodeScannerOptions.Builder().setBarcodeFormats(Barcode.FORMAT_QR_CODE).build()).startScan()
            .addOnSuccessListener { pair(it.rawValue.orEmpty()) }
            .addOnFailureListener { showWelcome(it.localizedMessage) }
    }
    private fun pair(raw: String) {
        val link = PairLink.parse(raw) ?: return showWelcome(getString(R.string.bad_code))
        showWelcome(getString(R.string.connecting))
        thread {
            val error = try { pc.pair(link, "${Build.MANUFACTURER} ${Build.MODEL} app"); null } catch (e: PcError) { e.message } catch (_: Exception) { getString(R.string.offline_title) + ". " + getString(R.string.offline_body) }
            runOnUiThread { if (isDestroyed) return@runOnUiThread; if (error == null) openApp(null) else showWelcome(error) }
        }
    }

    // ---- the app itself, served by the PC ----
    @SuppressLint("SetJavaScriptEnabled")
    private fun openApp(from: Intent?) {
        val base = pc.base ?: return showWelcome()
        failed = false
        AlertWorker.start(this)
        if (Build.VERSION.SDK_INT >= 33) askNotify.launch(Manifest.permission.POST_NOTIFICATIONS)
        val page = base + "/" + (from?.getIntExtra("session", 0)?.takeIf { it > 0 }?.let { "#session/$it" } ?: "")
        from?.removeExtra("session")
        web?.let { it.loadUrl(page); return }
        val host = Uri.parse(base).host
        val view = WebView(this)
        web = view
        view.setBackgroundColor(getColor(R.color.bg))
        view.settings.apply { javaScriptEnabled = true; domStorageEnabled = true; allowFileAccess = false; allowContentAccess = false; userAgentString = "$userAgentString JobHunterApp/1" }
        // Hands this phone's key to the PC's own page only.
        val key = "localStorage.token=${JSONObject.quote(pc.token)}"
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) WebViewCompat.addDocumentStartJavaScript(view, key, setOf(base))
        view.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest): Boolean {
                if (r.url.scheme == "https" && r.url.host == host) return false
                if (r.url.scheme == "jobhunter") { showWelcome(); return true }
                if (r.url.scheme in setOf("https", "http", "mailto")) try { startActivity(Intent(Intent.ACTION_VIEW, r.url)) } catch (_: ActivityNotFoundException) { Toast.makeText(this@MainActivity, R.string.no_app, Toast.LENGTH_LONG).show() }
                return true
            }
            override fun onReceivedError(v: WebView, r: WebResourceRequest, e: WebResourceError) { if (r.isForMainFrame) v.post { if (web === v) showOffline() } }
            override fun onReceivedHttpError(v: WebView, r: WebResourceRequest, e: WebResourceResponse) { if (r.isForMainFrame && e.statusCode >= 500) v.post { if (web === v) showOffline() } }
            override fun doUpdateVisitedHistory(v: WebView, url: String?, reload: Boolean) { back.isEnabled = v.canGoBack() }
        }
        view.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(v: WebView, cb: ValueCallback<Array<Uri>>, p: FileChooserParams): Boolean {
                picking?.onReceiveValue(null); picking = cb
                return try { pickFile.launch("application/pdf"); true } catch (_: ActivityNotFoundException) { picking = null; false }
            }
        }
        root.removeAllViews(); root.addView(view, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        view.loadUrl(page)
    }

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()
    private fun text(s: String, size: Float, color: Int) = TextView(this).apply { text = s; textSize = size; setTextColor(getColor(color)); setLineSpacing(0f, 1.2f) }
    private fun button(label: Int, main: Boolean, onClick: () -> Unit) = Button(this).apply {
        setText(label); isAllCaps = false; textSize = 17f; gravity = Gravity.CENTER; minHeight = dp(52)
        if (main) { backgroundTintList = ColorStateList.valueOf(getColor(R.color.go)); setTextColor(getColor(R.color.on_go)) }
        setOnClickListener { onClick() }
    }
    companion object { @Volatile var visible = false }
}
