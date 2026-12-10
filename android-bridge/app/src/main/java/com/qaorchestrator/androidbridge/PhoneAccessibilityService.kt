package com.qaorchestrator.androidbridge

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.graphics.Bitmap
import android.graphics.Path
import android.graphics.Rect
import android.hardware.display.DisplayManager
import android.os.Build
import android.os.Bundle
import android.view.Display
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.concurrent.Executor

class PhoneAccessibilityService : AccessibilityService() {
    override fun onServiceConnected() {
        current = this
        targetPackage = getSharedPreferences("bridge", MODE_PRIVATE).getString("target_package", null)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event?.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
        val openedPackage = event.packageName?.toString() ?: return
        if (openedPackage != "com.android.chrome" &&
            openedPackage != applicationContext.packageName &&
            !openedPackage.startsWith("com.android.systemui") &&
            !openedPackage.startsWith("com.android.settings") &&
            !openedPackage.contains("launcher", ignoreCase = true) &&
            !openedPackage.contains("inputmethod", ignoreCase = true)
        ) {
            targetPackage = openedPackage
            val prefs = getSharedPreferences("bridge", MODE_PRIVATE)
            val recent = mutableListOf(openedPackage)
            val previous = try { JSONArray(prefs.getString("recent_native_apps", "[]")) } catch (_: Exception) { JSONArray() }
            for (index in 0 until previous.length()) {
                val value = previous.optString(index)
                if (value.isNotBlank() && value != openedPackage && value !in recent && recent.size < 8) recent.add(value)
            }
            val recentJson = JSONArray().apply { recent.forEach { put(it) } }
            prefs.edit()
                .putString("target_package", openedPackage)
                .putString("recent_native_apps", recentJson.toString())
                .apply()
        }
    }
    override fun onInterrupt() { }
    override fun onDestroy() {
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
            done(null, "Target app is not visible. Put QA Orchestrator and the target app side by side in Android split-screen, then refresh the preview.")
            return
        }
        val tree = JSONArray()
        if (root != null) collectNodes(root, "0", tree, 0)
        val result = JSONObject()
            .put("packageName", root?.packageName?.toString() ?: "")
            .put("window", root?.className?.toString() ?: "")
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
                    val bitmap = Bitmap.wrapHardwareBuffer(buffer, screenshot.colorSpace)
                        ?: run { done(null, "Could not read the Android screen capture."); return }
                    val screenRect = Rect(bounds.left, bounds.top, bounds.right, bounds.bottom)
                    screenRect.intersect(0, 0, bitmap.width, bitmap.height)
                    val cropped = Bitmap.createBitmap(bitmap, screenRect.left, screenRect.top, screenRect.width(), screenRect.height())
                    val bytes = ByteArrayOutputStream()
                    cropped.compress(Bitmap.CompressFormat.JPEG, 70, bytes)
                    cropped.recycle()
                    bitmap.recycle()
                    result.put("screenshot", "data:image/jpeg;base64," + android.util.Base64.encodeToString(bytes.toByteArray(), android.util.Base64.NO_WRAP))
                    result.put("width", screenRect.width()).put("height", screenRect.height())
                    done(result, null)
                } catch (_: Exception) { done(null, "Could not encode the Android screen capture.") }
                finally { buffer.close() }
            }
            override fun onFailure(errorCode: Int) { done(null, "Android could not capture the screen (code $errorCode). Keep the phone unlocked and retry.") }
        })
    }

    private fun targetWindow(): Pair<AccessibilityNodeInfo, Rect>? {
        val target = targetPackage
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
        val text = (node.text ?: "").toString().trim().take(240)
        val description = (node.contentDescription ?: "").toString().trim().take(240)
        val bounds = Rect().also(node::getBoundsInScreen)
        val item = JSONObject()
            .put("id", path)
            .put("text", text)
            .put("description", description)
            .put("className", node.className?.toString()?.take(100) ?: "")
            .put("clickable", node.isClickable)
            .put("editable", node.isEditable)
            .put("enabled", node.isEnabled)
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
