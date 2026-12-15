package com.qaorchestrator.androidbridge

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.graphics.Bitmap
import android.graphics.Path
import android.graphics.Rect
import android.hardware.display.DisplayManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.Display
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityWindowInfo
import android.view.accessibility.AccessibilityNodeInfo
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.security.MessageDigest

class PhoneAccessibilityService : AccessibilityService() {
    private val mainHandler = Handler(Looper.getMainLooper())
    @Volatile private var activeExploration: Exploration? = null

    internal val scenarios by lazy { ScenarioRunner(this) }
    internal val exploring get() = activeExploration != null
    private fun foregroundPackage(): String? {
        rootInActiveWindow?.packageName?.toString()?.let { return it }
        return windows.firstOrNull {
            it.isActive && it.isFocused && it.type == AccessibilityWindowInfo.TYPE_APPLICATION
        }?.root?.packageName?.toString()
    }

    internal fun scenarioForeground(expected: String) =
        expected.isNotBlank() && targetPackage == expected && foregroundPackage() == expected

    private data class ExploreFrame(val fingerprint: String, val attempted: MutableSet<String> = mutableSetOf())
    private data class Candidate(val node: AccessibilityNodeInfo, val label: String, val key: String)
    private data class Exploration(
        val runId: String,
        val packageName: String,
        val maxScreens: Int,
        val maxInteractions: Int,
        val onProgress: (JSONObject) -> Unit,
        val onScreen: (JSONObject) -> Unit,
        val onFinished: (JSONObject?, String?) -> Unit,
        val frames: MutableMap<String, ExploreFrame> = linkedMapOf(),
        val stack: MutableList<ExploreFrame> = mutableListOf(),
        var screenCount: Int = 0,
        var interactionCount: Int = 0,
        var waitingNoticeSent: Boolean = false,
        var visibilityRetries: Int = 0,
        var waitingForUiChange: Boolean = false,
        val startedAt: Long = SystemClock.elapsedRealtime()
    )

    override fun onServiceConnected() {
        current = this
        targetPackage = getSharedPreferences("bridge", MODE_PRIVATE).getString("target_package", null)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event == null) return
        val run = activeExploration
        if (run != null && run.waitingForUiChange && event.packageName?.toString() == run.packageName &&
            event.eventType in setOf(AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED, AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED)
        ) {
            mainHandler.removeCallbacksAndMessages(run)
            mainHandler.postAtTime({
                if (activeExploration === run) {
                    run.waitingForUiChange = false
                    advanceExploration(run)
                }
            }, run, SystemClock.uptimeMillis() + 450)
        }
        if (run != null || scenarios.running || event.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
        val openedPackage = event.packageName?.toString() ?: return
        if (openedPackage != "com.android.chrome" &&
            openedPackage != applicationContext.packageName &&
            !openedPackage.startsWith("com.android.systemui") &&
            !openedPackage.startsWith("com.android.settings") &&
            !openedPackage.contains("launcher", ignoreCase = true) &&
            !openedPackage.contains("inputmethod", ignoreCase = true)
        ) {
            val prefs = getSharedPreferences("bridge", MODE_PRIVATE)
            val recent = mutableListOf(openedPackage)
            val previous = try { JSONArray(prefs.getString("recent_native_apps", "[]")) } catch (_: Exception) { JSONArray() }
            for (index in 0 until previous.length()) {
                val value = previous.optString(index)
                if (value.isNotBlank() && value != openedPackage && value !in recent && recent.size < 8) recent.add(value)
            }
            val recentJson = JSONArray().apply { recent.forEach { put(it) } }
            prefs.edit()
                .putString("recent_native_apps", recentJson.toString())
                .apply()
        }
    }
    override fun onInterrupt() { }
    override fun onDestroy() {
        scenarios.finish("Android accessibility service stopped.")
        activeExploration?.let { finishExploration(it, "The Android accessibility service stopped during exploration.") }
        if (current === this) current = null
        super.onDestroy()
    }

    fun openUrl(url: String) {
        lastUrl = url
        val intent = android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(url)).apply {
            setPackage("com.android.chrome")
            addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        try { startActivity(intent) }
        catch (_: Exception) {
            val fallback = android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(url)).apply {
                addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(fallback)
        }
    }

    internal fun tapNavigation(x: Float, y: Float): Boolean {
        val expected = targetPackage ?: return false
        if (!scenarioForeground(expected) || !x.isFinite() || !y.isFinite()) return false
        val (root, bounds) = targetWindow() ?: return false
        val match = safeCandidates(root, expected).singleOrNull { candidate ->
            val rect = Rect().also(candidate.node::getBoundsInScreen)
            rect.exactCenterX() - bounds.left == x && rect.exactCenterY() - bounds.top == y
        } ?: return false
        return scenarioForeground(expected) && match.node.performAction(AccessibilityNodeInfo.ACTION_CLICK)
    }

    fun tap(x: Float, y: Float): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false
        val bounds = targetWindow()?.second ?: return false
        if (x < 0 || y < 0 || x >= bounds.width() || y >= bounds.height()) return false
        val path = Path().apply { moveTo(bounds.left + x, bounds.top + y) }
        val gesture = GestureDescription.Builder().addStroke(GestureDescription.StrokeDescription(path, 0, 90)).build()
        return dispatchGesture(gesture, null, null)
    }

    fun scroll(direction: String): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false
        val bounds = targetWindow()?.second ?: return false
        val x = bounds.left + bounds.width() * .5f
        val yStart = bounds.top + if (direction == "up") bounds.height() * .68f else bounds.height() * .34f
        val yEnd = bounds.top + if (direction == "up") bounds.height() * .34f else bounds.height() * .68f
        val path = Path().apply { moveTo(x, yStart); lineTo(x, yEnd) }
        val gesture = GestureDescription.Builder().addStroke(GestureDescription.StrokeDescription(path, 0, 420)).build()
        return dispatchGesture(gesture, null, null)
    }

    fun goBack(): Boolean = performGlobalAction(GLOBAL_ACTION_BACK)

    fun typeText(value: String): Boolean {
        val root = targetWindow()?.first ?: return false
        val focused = findEditable(root) ?: return false
        val arguments = Bundle().apply { putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, value.take(1000)) }
        return focused.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, arguments)
    }

    private fun launchSelectedPackage(packageName: String) {
        val launcher = getSystemService(android.content.pm.LauncherApps::class.java)
        val profile = android.os.Process.myUserHandle()
        val entry = try {
            launcher?.getActivityList(packageName, profile)?.firstOrNull()
        } catch (_: SecurityException) {
            null
        }
        if (launcher != null && entry != null) {
            try {
                launcher.startMainActivity(entry.componentName, profile, null, null)
                return
            } catch (_: SecurityException) {
                // Some profiles restrict launcher access. Use the package launch intent below.
            } catch (_: android.content.ActivityNotFoundException) {
                // The launcher entry may have changed since discovery.
            }
        }
        launchViaIntent(packageName)
    }

    private fun launchViaIntent(packageName: String) {
        val launch = packageManager.getLaunchIntentForPackage(packageName)
            ?: android.content.Intent(android.content.Intent.ACTION_MAIN)
                .addCategory(android.content.Intent.CATEGORY_LAUNCHER)
                .setPackage(packageName)
        startActivity(launch.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    fun prepareScenarioApp(packageName: String, done: (Boolean, String?) -> Unit) {
        mainHandler.post {
            fun ready() = scenarioForeground(packageName)
            if (packageName.isBlank() || packageName != targetPackage || activeExploration != null) {
                done(false, "Select a target app and finish any active exploration.")
                return@post
            }
            if (!ready()) {
                try { launchSelectedPackage(packageName) }
                catch (_: Exception) { done(false, "Android could not launch the selected app."); return@post }
            }
            val deadline = SystemClock.elapsedRealtime() + 15000
            var retried = false
            fun checkWindow() {
                when {
                    packageName != targetPackage || activeExploration != null -> done(false, "Android target changed.")
                    ready() -> done(true, null)
                    SystemClock.elapsedRealtime() >= deadline -> done(false, "App launch timed out after 15s. Expected: $packageName. Foreground: ${foregroundPackage() ?: "(no accessible window)"}.")
                    else -> {
                        if (!retried && SystemClock.elapsedRealtime() >= deadline - 11000) {
                            retried = true
                            try { launchViaIntent(packageName) } catch (_: Exception) { /* Continue waiting for the first launch. */ }
                        }
                        mainHandler.postDelayed({ checkWindow() }, 200)
                    }
                }
            }
            checkWindow()
        }
    }

    fun startExploration(
        runId: String,
        packageName: String,
        maxScreens: Int,
        maxInteractions: Int,
        onProgress: (JSONObject) -> Unit,
        onScreen: (JSONObject) -> Unit,
        onFinished: (JSONObject?, String?) -> Unit
    ): String? {
        if (activeExploration != null || scenarios.running) return "Another Android run is active."
        if (packageName.isBlank() || packageName != targetPackage) return "Choose the target Android app before starting exploration."
        val run = Exploration(runId, packageName, maxScreens.coerceIn(1, 8), maxInteractions.coerceIn(0, 12), onProgress, onScreen, onFinished)
        activeExploration = run
        onProgress(JSONObject().put("kind", "status").put("message", "Opening the selected app on the phone…"))
        mainHandler.post {
            if (activeExploration !== run) return@post
            try {
                launchSelectedPackage(packageName)
            } catch (_: Exception) {
                run.onProgress(JSONObject().put("kind", "status").put("message", "Open the selected app manually now."))
            }
            run.waitingForUiChange = true
            scheduleExploration(run, 1200)
        }
        return null
    }

    fun stopExploration(): Boolean {
        val run = activeExploration ?: return false
        finishExploration(run, "Stopped by the user.")
        return true
    }

    private fun scheduleExploration(run: Exploration, delayMs: Long) {
        mainHandler.removeCallbacksAndMessages(run)
        mainHandler.postAtTime({ if (activeExploration === run) advanceExploration(run) }, run, SystemClock.uptimeMillis() + delayMs)
    }

    private fun advanceExploration(run: Exploration) {
        if (activeExploration !== run) return
        if (SystemClock.elapsedRealtime() - run.startedAt > 90_000) {
            finishExploration(run, "Exploration reached its 90-second limit.")
            return
        }
        if (run.screenCount >= run.maxScreens || run.interactionCount >= run.maxInteractions) {
            finishExploration(run, null)
            return
        }
        run.waitingForUiChange = false
        if (run.screenCount == 0 && targetWindow() == null) {
            val elapsed = SystemClock.elapsedRealtime() - run.startedAt
            if (elapsed >= 30000L) {
                finishExploration(run, "No active window for ${run.packageName} after 30 seconds. Start again and open the app on the phone.")
                return
            }
            if (!run.waitingNoticeSent) {
                run.waitingNoticeSent = true
                run.onProgress(JSONObject().put("kind", "status").put("message", "Open the selected app now. Exploration starts automatically."))
            }
            scheduleExploration(run, 500)
            return
        }
        snapshot(true) { result, error ->
            if (activeExploration !== run) return@snapshot
            if (result == null) {
                if (run.visibilityRetries++ < 10) {
                    run.waitingForUiChange = true
                    scheduleExploration(run, 550)
                } else finishExploration(run, error ?: "The selected app did not become visible.")
                return@snapshot
            }
            run.visibilityRetries = 0
            if (result.optString("packageName") != run.packageName) {
                finishExploration(run, "Android switched away from the selected app. The run stopped safely.")
                return@snapshot
            }
            val nodes = result.optJSONArray("nodes") ?: JSONArray()
            val fingerprint = fingerprint(result.optString("window"), nodes)
            val existingFrame = run.frames[fingerprint]
            val frame = existingFrame ?: ExploreFrame(fingerprint).also { run.frames[fingerprint] = it }
            if (run.stack.lastOrNull()?.fingerprint != fingerprint) run.stack.add(frame)
            if (existingFrame == null && run.screenCount < run.maxScreens) {
                run.screenCount++
                result.put("screenNumber", run.screenCount)
                result.put("fingerprint", fingerprint)
                run.onScreen(result)
                run.onProgress(JSONObject().put("kind", "screen").put("message", "Captured screen ${run.screenCount}.").put("screenNumber", run.screenCount))
            }
            if (run.screenCount == 0) {
                finishExploration(run, "The selected app screen could not be captured.")
                return@snapshot
            }
            if (run.screenCount >= run.maxScreens) {
                finishExploration(run, null)
                return@snapshot
            }
            val root = targetWindow()?.first
            if (root == null) {
                run.waitingForUiChange = true
                scheduleExploration(run, 500)
                return@snapshot
            }
            val candidate = safeCandidates(root, run.packageName).firstOrNull { it.key !in frame.attempted }
            if (candidate != null && run.interactionCount < run.maxInteractions) {
                frame.attempted.add(candidate.key)
                val clicked = candidate.node.performAction(AccessibilityNodeInfo.ACTION_CLICK)
                if (clicked) {
                    run.interactionCount++
                    run.onProgress(JSONObject().put("kind", "step").put("message", "Tapped ${candidate.label}.").put("interactionCount", run.interactionCount))
                    run.waitingForUiChange = true
                    scheduleExploration(run, 1100)
                } else scheduleExploration(run, 100)
                return@snapshot
            }
            if (run.stack.size > 1) {
                if (run.stack.lastOrNull()?.fingerprint == fingerprint) run.stack.removeAt(run.stack.lastIndex)
                run.onProgress(JSONObject().put("kind", "step").put("message", "Returning to the previous screen."))
                performGlobalAction(GLOBAL_ACTION_BACK)
                run.waitingForUiChange = true
                scheduleExploration(run, 850)
            } else finishExploration(run, null)
        }
    }

    private fun safeCandidates(root: AccessibilityNodeInfo, packageName: String): List<Candidate> {
        val candidates = mutableListOf<Candidate>()
        val visibleBounds = targetWindow()?.second ?: return emptyList()
        val blocked = Regex("\\b(delete|remove|buy|purchase|checkout|pay|payment|send|submit|save|publish|upload|reset|logout|log out|sign out|sign in|login|approve|confirm|cancel|revoke|unsubscribe|order|place order|track|start hike|check in|post|share|permission|grant access|allow access|accept terms|create account|register|zapisz|wyślij|opublikuj|zapłać|kup|usuń|wyloguj|zaloguj|potwierdź|anuluj)\\b", RegexOption.IGNORE_CASE)
        fun visit(node: AccessibilityNodeInfo, depth: Int) {
            if (depth > 14 || candidates.size >= 80) return
            if (node.packageName?.toString() == packageName && node.isVisibleToUser && node.isClickable && node.isEnabled &&
                !node.isEditable && !node.isPassword && !node.isCheckable
            ) {
                val label = accessibleLabel(node).replace(Regex("\\s+"), " ").trim().take(100)
                val semanticId = node.viewIdResourceName.orEmpty().substringAfterLast('/').replace(Regex("([a-z])([A-Z])"), "$1 $2")
                if (label.isNotBlank() && !BridgePolicy.restricted(label) && !BridgePolicy.restricted(semanticId) && !blocked.containsMatchIn(label) && !blocked.containsMatchIn(semanticId)) {
                    val bounds = Rect().also(node::getBoundsInScreen)
                    val visible = Rect(bounds)
                    if (visible.intersect(visibleBounds) && !visible.isEmpty) {
                        val key = listOf(node.viewIdResourceName.orEmpty(), label.lowercase(), bounds.left, bounds.top, bounds.right, bounds.bottom).joinToString("|")
                        candidates.add(Candidate(node, label, key))
                    }
                }
            }
            for (index in 0 until node.childCount) {
                val child = node.getChild(index) ?: continue
                visit(child, depth + 1)
            }
        }
        visit(root, 0)
        return candidates
    }

    private fun accessibleLabel(node: AccessibilityNodeInfo, depth: Int = 0): String {
        val direct = (node.text ?: node.contentDescription ?: "").toString().trim()
        if (direct.isNotEmpty()) return direct
        if (depth >= 3) return ""
        for (index in 0 until node.childCount) {
            val child = node.getChild(index) ?: continue
            val childLabel = accessibleLabel(child, depth + 1)
            if (childLabel.isNotBlank()) return childLabel
        }
        return ""
    }

    private fun fingerprint(window: String, nodes: JSONArray): String {
        val stableNodes = JSONArray()
        for (index in 0 until nodes.length()) {
            val node = nodes.optJSONObject(index) ?: continue
            stableNodes.put(JSONArray()
                .put(node.optString("text"))
                .put(node.optString("description"))
                .put(node.optString("className"))
                .put(node.optString("viewId"))
                .put(node.optBoolean("clickable"))
                .put(node.optBoolean("checked"))
                .put(node.optBoolean("selected")))
        }
        val bytes = MessageDigest.getInstance("SHA-256").digest((window + stableNodes.toString()).toByteArray())
        return bytes.take(12).joinToString("") { "%02x".format(it) }
    }

    private fun finishExploration(run: Exploration, error: String?) {
        if (activeExploration !== run) return
        mainHandler.removeCallbacksAndMessages(run)
        activeExploration = null
        val result = JSONObject()
            .put("runId", run.runId)
            .put("screenCount", run.screenCount)
            .put("interactionCount", run.interactionCount)
            .put("durationMs", SystemClock.elapsedRealtime() - run.startedAt)
        run.onFinished(result, error)
    }

    private fun findEditable(node: AccessibilityNodeInfo): AccessibilityNodeInfo? {
        if (node.isFocused && (node.isEditable || node.className?.contains("EditText") == true)) return node
        for (index in 0 until node.childCount) {
            val child = node.getChild(index) ?: continue
            val found = findEditable(child)
            if (found != null) return found
        }
        return null
    }

    fun snapshot(includeScreenshot: Boolean, done: (JSONObject?, String?) -> Unit) {
        val target = targetWindow()
        val root = target?.first
        val bounds = target?.second
        if (root == null || bounds == null) {
            done(null, "Android Bridge could not read the selected app window.")
            return
        }
        val tree = JSONArray()
        if (root != null) collectNodes(root, "0", tree, 0)
        val result = JSONObject()
            .put("packageName", root?.packageName?.toString() ?: "")
            .put("window", root?.className?.toString() ?: "")
            .put("capturedAt", System.currentTimeMillis())
            .put("url", lastUrl)
            .put("nodes", tree)
            .put("width", bounds.width())
            .put("height", bounds.height())
            .put("originX", bounds.left)
            .put("originY", bounds.top)
        if (!includeScreenshot) { done(result, null); return }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) { done(null, "Screen capture requires Android 11 or later."); return }
        takeScreenshot(Display.DEFAULT_DISPLAY, mainExecutor, object : TakeScreenshotCallback {
            override fun onSuccess(screenshot: ScreenshotResult) {
                val buffer = screenshot.hardwareBuffer
                try {
                    if (activeExploration != null && targetWindow() == null) {
                        done(null, "The selected app left the foreground.")
                        return
                    }
                    val bitmap = Bitmap.wrapHardwareBuffer(buffer, screenshot.colorSpace)
                        ?: run { done(null, "Could not read the Android screen capture."); return }
                    val screenRect = Rect(bounds.left, bounds.top, bounds.right, bounds.bottom)
                    screenRect.intersect(0, 0, bitmap.width, bitmap.height)
                    val cropped = Bitmap.createBitmap(bitmap, screenRect.left, screenRect.top, screenRect.width(), screenRect.height())
                    val maxDimension = 1000
                    val scale = minOf(1f, maxDimension.toFloat() / maxOf(cropped.width, cropped.height))
                    val output = if (scale < 1f) Bitmap.createScaledBitmap(cropped, (cropped.width * scale).toInt().coerceAtLeast(1), (cropped.height * scale).toInt().coerceAtLeast(1), true) else cropped
                    val outputWidth = output.width
                    val outputHeight = output.height
                    val bytes = ByteArrayOutputStream()
                    output.compress(Bitmap.CompressFormat.JPEG, 55, bytes)
                    if (output !== cropped) output.recycle()
                    cropped.recycle()
                    bitmap.recycle()
                    result.put("screenshot", "data:image/jpeg;base64," + android.util.Base64.encodeToString(bytes.toByteArray(), android.util.Base64.NO_WRAP))
                    result.put("width", outputWidth).put("height", outputHeight)
                    done(result, null)
                } catch (_: Exception) { done(null, "Could not encode the Android screen capture.") }
                finally { buffer.close() }
            }
            override fun onFailure(errorCode: Int) { done(null, "Android could not capture the screen (code $errorCode). Keep the phone unlocked and retry.") }
        })
    }

    private fun targetWindow(): Pair<AccessibilityNodeInfo, Rect>? {
        val run = activeExploration
        if (run != null) {
            val root = rootInActiveWindow
            if (root != null && root.packageName?.toString() != run.packageName) return null
            val window = windows.firstOrNull { it.isActive && it.root?.packageName?.toString() == run.packageName }
            val visibleRoot = root ?: window?.root ?: return null
            val bounds = Rect()
            if (window != null) window.getBoundsInScreen(bounds)
            if (bounds.isEmpty) visibleRoot.getBoundsInScreen(bounds)
            return if (bounds.isEmpty) null else visibleRoot to bounds
        }
        val target = targetPackage
        if (target != null) {
            val root = rootInActiveWindow
            if (root != null && root.packageName?.toString() == target) {
                val bounds = Rect()
                root.getBoundsInScreen(bounds)
                if (!bounds.isEmpty) return root to bounds
            }
        }
        val expectedHost = try { lastUrl?.let { java.net.URL(it).host.lowercase() } } catch (_: Exception) { null }
        val candidates = (windows ?: emptyList()).mapNotNull { window ->
            val root = window.root ?: return@mapNotNull null
            val bounds = Rect().also(window::getBoundsInScreen)
            if (bounds.isEmpty) return@mapNotNull null
            val pkg = root.packageName?.toString() ?: return@mapNotNull null
            if (target != null && pkg != target) return@mapNotNull null
            if (target == null && pkg != "com.android.chrome") return@mapNotNull null
            val summary = nodeSummary(root).lowercase()
            Triple(root, bounds, if (expectedHost != null && summary.contains(expectedHost)) 2 else 1)
        }
        return candidates.maxByOrNull { it.third }?.let { it.first to it.second }
    }

    private fun nodeSummary(node: AccessibilityNodeInfo, depth: Int = 0): String {
        if (depth > 8) return ""
        val value = "${node.text ?: ""} ${node.contentDescription ?: ""}"
        val children = (0 until node.childCount).joinToString(" ") { index ->
            node.getChild(index)?.let { nodeSummary(it, depth + 1) } ?: ""
        }
        return (value + " " + children).take(4000)
    }

    private fun collectNodes(node: AccessibilityNodeInfo, path: String, list: JSONArray, depth: Int) {
        if (list.length() >= 160 || depth > 16) return
        val text = if (node.isPassword) "" else (node.text ?: "").toString().trim().take(240)
        val description = if (node.isPassword) "" else (node.contentDescription ?: "").toString().trim().take(240)
        val bounds = Rect().also(node::getBoundsInScreen)
        val item = JSONObject()
            .put("id", path)
            .put("text", text)
            .put("description", description)
            .put("className", node.className?.toString()?.take(100) ?: "")
            .put("clickable", node.isClickable)
            .put("editable", node.isEditable)
            .put("enabled", node.isEnabled)
            .put("checked", node.isChecked)
            .put("selected", node.isSelected)
            .put("bounds", JSONArray().put(bounds.left).put(bounds.top).put(bounds.right).put(bounds.bottom))
        if (node.viewIdResourceName != null) item.put("viewId", node.viewIdResourceName.take(140))
        if (text.isNotEmpty() || description.isNotEmpty() || node.isClickable || node.isEditable) list.put(item)
        for (index in 0 until node.childCount) {
            val child = node.getChild(index) ?: continue
            collectNodes(child, "$path.$index", list, depth + 1)
        }
    }

    companion object {
        @Volatile var current: PhoneAccessibilityService? = null
        @Volatile var lastUrl: String? = null
        @Volatile var targetPackage: String? = null
            private set

        fun selectTargetPackage(packageName: String) {
            targetPackage = packageName
            current?.getSharedPreferences("bridge", MODE_PRIVATE)?.edit()?.putString("target_package", packageName)?.apply()
        }
    }
}
