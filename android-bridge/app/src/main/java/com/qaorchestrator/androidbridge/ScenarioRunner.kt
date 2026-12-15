package com.qaorchestrator.androidbridge

import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest

/** Executes only the packaged scenario skill. The phone owns the run between start and result. */
internal class ScenarioRunner(private val service: PhoneAccessibilityService) {
    private val handler = Handler(Looper.getMainLooper())
    private var engine: WebView? = null
    private var managedReturn = false
    private var target = ""
    private var runId = ""
    private var report = JSONObject()
    private val images = mutableMapOf<Int, String>()
    val running get() = report.optString("status") == "running"

    private val journal = service.getSharedPreferences("scenario-journal", 0)

    private fun persist() {
        check(journal.edit().putString(runId, report.toString()).commit()) { "Cannot persist scenario state." }
    }

    private fun previous(id: String): JSONObject? {
        val saved = journal.getString(id, null) ?: return null
        val record = JSONObject(saved)
        if (record.optString("status") == "running") {
            record.put("status", "failed").put("error", "Bridge restarted during execution. Inspect the screen before retrying; the last action may have completed.")
        }
        return record
    }

    fun result(id: String, image: Int): JSONObject {
        if (id != runId) {
            val saved = previous(id) ?: error("Unknown scenario run.")
            return if (image >= 0) JSONObject().put("image", "") else saved
        }
        return if (image >= 0) JSONObject().put("image", images[image].orEmpty()) else report
    }

    fun stop(id: String) {
        if (running && id == runId) finish("Stopped by user.")
    }

    fun finish(error: String?) {
        if (!running) return
        report.put("status", if (error == null) "completed" else "failed")
        if (error != null) report.put("error", error)
        persist()
        if (!managedReturn) ExplorationActivity.returnToPanel(service)
        handler.removeCallbacksAndMessages(null)
        engine?.destroy()
        engine = null
    }

    fun start(id: String, scenarios: JSONArray, digest: String, packageName: String, plans: JSONArray, managed: Boolean): JSONObject {
        val payload = JSONArray().put(packageName).put(digest).put(scenarios).put(plans).put(managed).toString()
        val signature = MessageDigest.getInstance("SHA-256").digest(payload.toByteArray()).joinToString("") { "%02x".format(it) }
        val existing = if (id == runId) report else previous(id)
        if (existing != null) {
            require(existing.optString("signature") == signature) { "Run ID bound to different inputs." }
            return existing
        }
        require(!running) { "Another scenario run is active." }
        require(scenarios.length() in 1..30 && (0 until scenarios.length()).all {
            scenarios.getString(it).length in 1..32768
        }) { "Invalid scenario batch." }
        val script = service.assets.open("scenario-skill.js").bufferedReader().use { it.readText() }
        val hash = MessageDigest.getInstance("SHA-256").digest(script.trimEnd().toByteArray())
            .joinToString("") { "%02x".format(it) }
        require(hash == digest) { "The phone and Mission have different scenario skill versions. Update Android Bridge." }
        require(packageName.isNotBlank()) { "Mission sent an empty target package." }
        require(!service.exploring) { "Exploration is still running on the phone." }
        require(PhoneAccessibilityService.targetPackage == packageName) {
            "Mission selected $packageName. Android Bridge selected ${PhoneAccessibilityService.targetPackage ?: "(none)"}."
        }
        require(plans.length() == scenarios.length() && plans.toString().length <= 262144) { "Invalid step plan." }
        managedReturn = managed
        target = packageName
        runId = id
        images.clear()
        report = JSONObject().put("runId", id).put("status", "running").put("signature", signature).put("packageName", packageName)
        persist()
        handler.postDelayed({ finish("Scenario execution timed out.") }, 120000)
        service.prepareScenarioApp(packageName) { ok, error ->
            if (!running || runId != id) return@prepareScenarioApp
            if (!ok) finish(error ?: "Selected app did not open.")
            else try {
                val view = WebView(service)
                engine = view
                view.settings.javaScriptEnabled = true
                view.settings.blockNetworkLoads = true
                view.settings.allowFileAccess = false
                view.settings.allowContentAccess = false
                view.addJavascriptInterface(object {
                    @JavascriptInterface fun request(op: String, arg: String) {
                        handler.post {
                            if (engine !== view || !running) return@post
                            try {
                                when (op) {
                                    "complete" -> {
                                        val rows = JSONArray(arg)
                                        require(rows.length() == scenarios.length())
                                        report.put("rows", rows)
                                        finish(null)
                                    }
                                    "error" -> finish(arg)
                                    "pause" -> handler.postDelayed({ reply(view, true) }, arg.toLong().coerceIn(0, 1000))
                                    else -> device(view, op, arg)
                                }
                            } catch (e: Exception) { finish(e.message ?: "Scenario failed.") }
                        }
                    }
                }, "phone")
                // Scenario text is passed as JSON to evaluateJavascript, never injected into HTML.
                view.webViewClient = object : android.webkit.WebViewClient() {
                    override fun onPageFinished(page: WebView, url: String) {
                        if (engine !== page) return
                        page.evaluateJavascript("(() => {" + script + """
                            let resume; window.resolveScenarioDevice = value => resume(value);
                            const device = (op,arg) => new Promise((ok,fail) => {
                                resume=value=>value?.deviceError?fail(Error(value.deviceError)):ok(value); phone.request(op,String(arg ?? ''));
                            });
                            const setTimeout = (fn,ms) => device('pause',ms).then(fn);
                            run($scenarios,device,$plans).then(rows=>phone.request('complete',JSON.stringify(rows)))
                                .catch(e=>phone.request('error',String(e.message||e)));
                        """.trimIndent() + "})();", null)
                    }
                }
                view.loadData("<html></html>", "text/html", "UTF-8")
            } catch (e: Exception) { finish(e.message ?: "Cannot start scenario engine.") }
        }
        return report
    }

    private fun reply(view: WebView, value: Any) {
        if (engine === view && running) view.evaluateJavascript("resolveScenarioDevice(" + JSONArray().put(value).toString() + "[0])", null)
    }

    private fun device(view: WebView, op: String, arg: String) {
        require(service.scenarioForeground(target)) { "Selected app left the foreground." }
        service.snapshot(op == "evidence") { snap, error ->
            if (engine !== view || !running) return@snapshot
            try {
                if (op == "evidence" && snap == null) { reply(view, false); return@snapshot }
                require(snap != null && snap.optString("packageName") == target && service.scenarioForeground(target)) {
                    error ?: "Selected app left the foreground."
                }
                val nodes = snap.getJSONArray("nodes")
                val y = snap.getInt("originY")
                val visible = (0 until nodes.length()).map { nodes.getJSONObject(it) }.filter {
                    val b = it.getJSONArray("bounds")
                    b.getInt(3) > y && b.getInt(1) < y + snap.getInt("height")
                }
                when (op) {
                    "inspect" -> reply(view, JSONArray(visible))
                    "evidence" -> { images[arg.toInt()] = snap.getString("screenshot"); reply(view, true) }
                    "scroll" -> { require(arg in setOf("up", "down")); check(service.scroll(if (arg == "down") "up" else "down")) { "Scroll rejected." }; reply(view, true) }
                    "type" -> { check(service.typeText(arg)) { "No editable field." }; reply(view, true) }
                    "tap" -> {
                        val matches = visible.filter { node -> node.optBoolean("enabled") && listOf("text", "description", "viewId").any { node.optString(it) == arg } }
                        // Android exposes both the Spinner and its selected TextView.
                        // Collapse only duplicates within that single control's subtree.
                        val spinner = matches.singleOrNull { it.optBoolean("clickable") && it.optString("className") == "android.widget.Spinner" }
                        val chosen = matches.singleOrNull() ?: spinner?.takeIf { parent ->
                            val id = parent.optString("id")
                            id.isNotBlank() && matches.all { child ->
                                child === parent || (!child.optBoolean("clickable") &&
                                    child.optString("className") == "android.widget.TextView" &&
                                    child.optString("id").startsWith(id + "."))
                            }
                        }
                        require(chosen != null) { "Missing or ambiguous target." }
                        require(listOf("text","description","viewId").none { BridgePolicy.restricted(chosen.optString(it)) }) {
                            "Sensitive control blocked."
                        }
                        val b = chosen.getJSONArray("bounds")
                        check(service.tap((b.getInt(0)+b.getInt(2))/2f - snap.getInt("originX"),
                            (b.getInt(1)+b.getInt(3))/2f - y)) { "Tap rejected." }
                        reply(view, true)
                    }
                    else -> error("Unsupported scenario action.")
                }
            } catch (e: Exception) {
                if (!service.scenarioForeground(target)) finish("Selected app left the foreground.")
                else reply(view, JSONObject().put("deviceError", e.message ?: "Scenario action failed."))
            }
        }
    }
}
