package com.qaorchestrator.androidbridge

import android.content.Context
import org.java_websocket.WebSocket
import org.java_websocket.handshake.ClientHandshake
import org.java_websocket.server.WebSocketServer
import org.json.JSONArray
import org.json.JSONObject
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.URL
import java.util.concurrent.ConcurrentHashMap

class AndroidBridgeSocketServer(private val appContext: Context) : WebSocketServer(
    InetSocketAddress(InetAddress.getByName("127.0.0.1"), PORT)
) {
    private val paired = ConcurrentHashMap.newKeySet<WebSocket>()

    override fun onStart() { }
    override fun onOpen(conn: WebSocket, handshake: ClientHandshake) {
        if (handshake.getFieldValue("Origin") != ORIGIN || handshake.resourceDescriptor != "/bridge") {
            conn.close(1008, "Origin rejected")
        }
    }
    override fun onClose(conn: WebSocket, code: Int, reason: String, remote: Boolean) { paired.remove(conn) }
    override fun onError(conn: WebSocket?, ex: Exception) { }
    override fun onMessage(conn: WebSocket, message: String) {
        try {
            val request = JSONObject(message)
            val type = request.optString("type")
            if (conn !in paired) {
                val entered = request.optString("code")
                val expected = appContext.getSharedPreferences("bridge", Context.MODE_PRIVATE).getString("pair_code", "")
                if (type != "pair" || entered != expected) {
                    conn.send(JSONObject().put("type", "pair-error").put("message", "Pairing code does not match the Android Bridge app.").toString())
                    conn.close(1008, "Pairing failed")
                    return
                }
                paired.add(conn)
                conn.send(JSONObject().put("type", "paired").put("device", "Android phone").toString())
                return
            }
            dispatch(conn, request)
        } catch (_: Exception) {
            respond(conn, "", false, error = "Invalid Android Bridge command.")
        }
    }

    private fun dispatch(conn: WebSocket, request: JSONObject) {
        val id = request.optString("requestId")
        when (request.optString("type")) {
            "recent-apps" -> {
                val prefs = appContext.getSharedPreferences("bridge", Context.MODE_PRIVATE)
                val selected = prefs.getString("target_package", PhoneAccessibilityService.targetPackage).orEmpty()
                val recent = try { JSONArray(prefs.getString("recent_native_apps", "[]")) } catch (_: Exception) { JSONArray() }
                if (selected.isNotBlank() && (0 until recent.length()).none { recent.optString(it) == selected }) recent.put(selected)
                val apps = JSONArray()
                for (index in 0 until recent.length()) {
                    val target = recent.optString(index)
                    if (target.isBlank() || target == appContext.packageName || target == "com.android.chrome") continue
                    val label = try {
                        val info = appContext.packageManager.getApplicationInfo(target, 0)
                        appContext.packageManager.getApplicationLabel(info).toString()
                    } catch (_: Exception) { target }
                    apps.put(JSONObject().put("packageName", target).put("label", label))
                }
                respond(conn, id, true, JSONObject().put("apps", apps).put("selectedPackage", selected))
            }
            "select-app" -> {
                val target = request.optString("packageName").trim()
                val prefs = appContext.getSharedPreferences("bridge", Context.MODE_PRIVATE)
                val recent = try { JSONArray(prefs.getString("recent_native_apps", "[]")) } catch (_: Exception) { JSONArray() }
                val wasRecentlySeen = (0 until recent.length()).any { recent.optString(it) == target }
                if (target.isBlank() || !wasRecentlySeen || target == appContext.packageName || target == "com.android.chrome") {
                    respond(conn, id, false, error = "Choose a recently detected native Android app.")
                } else {
                    prefs.edit().putString("target_package", target).apply()
                    PhoneAccessibilityService.selectTargetPackage(target)
                    val label = try {
                        val info = appContext.packageManager.getApplicationInfo(target, 0)
                        appContext.packageManager.getApplicationLabel(info).toString()
                    } catch (_: Exception) { target }
                    respond(conn, id, true, JSONObject().put("packageName", target).put("label", label))
                }
            }
            "open" -> {
                val raw = request.optString("url")
                try {
                    val url = URL(raw)
                    if (url.protocol != "https" || url.userInfo != null) throw IllegalArgumentException()
                    val service = PhoneAccessibilityService.current
                        ?: throw IllegalStateException("Enable the QA Android Bridge accessibility service first.")
                    service.openUrl(url.toString())
                    respond(conn, id, true, JSONObject().put("opened", true).put("url", url.toString()))
                } catch (_: IllegalArgumentException) {
                    respond(conn, id, false, error = "Enter a valid HTTPS test URL.")
                } catch (error: Exception) {
                    respond(conn, id, false, error = error.message ?: "Could not open Chrome on the phone.")
                }
            }
            "screen" -> snapshot(conn, id, true)
            "inspect" -> snapshot(conn, id, false)
            "tap" -> {
                val service = PhoneAccessibilityService.current
                if (service == null) respond(conn, id, false, error = "Enable the accessibility service first.")
                else {
                    val ok = service.tap(request.optDouble("x").toFloat(), request.optDouble("y").toFloat())
                    respond(conn, id, ok, JSONObject().put("sent", ok), if (!ok) "Android rejected the tap gesture." else null)
                }
            }
            "scroll" -> {
                val service = PhoneAccessibilityService.current
                if (service == null) respond(conn, id, false, error = "Enable the accessibility service first.")
                else {
                    val ok = service.scroll(request.optString("direction", "down"))
                    respond(conn, id, ok, JSONObject().put("sent", ok), if (!ok) "Android rejected the scroll gesture." else null)
                }
            }
            "type" -> {
                val service = PhoneAccessibilityService.current
                val ok = service?.typeText(request.optString("text")) == true
                respond(conn, id, ok, JSONObject().put("sent", ok), if (!ok) "No editable field is focused on the phone." else null)
            }
            "back" -> {
                val ok = PhoneAccessibilityService.current?.goBack() == true
                respond(conn, id, ok, JSONObject().put("sent", ok), if (!ok) "Enable the accessibility service first." else null)
            }
            else -> respond(conn, id, false, error = "Unsupported Android Bridge command.")
        }
    }

    private fun snapshot(conn: WebSocket, id: String, includeScreenshot: Boolean) {
        val service = PhoneAccessibilityService.current
        if (service == null) {
            respond(conn, id, false, error = "Enable the QA Android Bridge accessibility service first.")
            return
        }
        service.snapshot(includeScreenshot) { result, error ->
            if (error != null) respond(conn, id, false, error = error)
            else respond(conn, id, true, result)
        }
    }

    private fun respond(conn: WebSocket, id: String, ok: Boolean, data: JSONObject? = null, error: String? = null) {
        if (!conn.isOpen) return
        val message = JSONObject().put("type", "response").put("requestId", id).put("ok", ok)
        if (data != null) message.put("data", data)
        if (error != null) message.put("error", error)
        conn.send(message.toString())
    }

    companion object {
        const val PORT = 47831
        const val ORIGIN = "https://qa-orchestrator.blithekelp.chatgpt.site"
    }
}
