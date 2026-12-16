package com.qaorchestrator.androidbridge

import android.content.Context
import org.java_websocket.WebSocket
import org.java_websocket.handshake.ClientHandshake
import org.java_websocket.server.WebSocketServer
import org.json.JSONArray
import org.json.JSONObject
import java.net.InetAddress
import java.net.InetSocketAddress
import java.util.concurrent.ConcurrentHashMap
import java.util.UUID

class AndroidBridgeSocketServer(private val appContext: Context) : WebSocketServer(
    InetSocketAddress(InetAddress.getByName("127.0.0.1"), PORT)
) {
    private val paired = ConcurrentHashMap.newKeySet<WebSocket>()
    private val accepted = ConcurrentHashMap.newKeySet<WebSocket>()
    private val main = android.os.Handler(android.os.Looper.getMainLooper())
    private val selectedApps = ConcurrentHashMap<WebSocket, String>()
    private val explorationReportLock = Any()

    var listenerState: (String?) -> Unit = {}
    override fun onStart() { listenerState(null) }
    override fun onOpen(conn: WebSocket, handshake: ClientHandshake) {
        if (!trustedBridgeClient(handshake.getFieldValue("Origin"), handshake.resourceDescriptor)) {
            conn.close(1008, "Origin rejected")
        } else accepted.add(conn)
    }
    override fun onClose(conn: WebSocket, code: Int, reason: String, remote: Boolean) { accepted.remove(conn); paired.remove(conn); selectedApps.remove(conn) }
    override fun onError(conn: WebSocket?, ex: Exception) {
        if (conn == null && (ex is java.io.IOException || ex is SecurityException)) {
            listenerState(ex.message ?: ex.javaClass.simpleName)
        }
    }
    override fun onMessage(conn: WebSocket, message: String) {
        try {
            if (conn !in accepted || message.length > 1500000) {
                conn.close(1008, "Invalid connection or request size")
                return
            }
            val request = JSONObject(message)
            val type = request.optString("type")
            if (conn !in paired) {
                val entered = request.optString("code")
                val prefs = appContext.getSharedPreferences("bridge", Context.MODE_PRIVATE)
                val token = request.optString("token")
                val resumed = type == "resume" && token.matches(Regex("[a-f0-9-]{36}")) && prefs.contains(trustKey(token))
                val codeMatched = type == "pair" && entered.matches(Regex("[0-9]{6}")) && entered == prefs.getString("pair_code", null)
                if (!resumed && !codeMatched) {
                    conn.send(JSONObject().put("type", "pair-error").put("message", "Pairing code does not match the Android Bridge app.").toString())
                    conn.close(1008, "Pairing failed")
                    return
                }
                paired.add(conn)
                val reply = JSONObject().put("type", "paired").put("device", "Android phone")
                if (codeMatched && request.optBoolean("remember")) {
                    val issued = UUID.randomUUID().toString()
                    if (prefs.edit().putBoolean(trustKey(issued), true).commit()) reply.put("token", issued)
                }
                conn.send(reply.toString())
                return
            }
            val id = request.optString("requestId").take(32)
            try { BridgePolicy.validate(request) } catch (_: Exception) {
                respond(conn, id, false, error = "Android policy rejected the command or plan.")
                return
            }
            main.post {
                if (conn in paired && conn.isOpen) {
                    try { dispatch(conn, request) }
                    catch (_: Exception) { respond(conn, id, false, error = "Android command rejected.") }
                }
            }
        } catch (_: Exception) {
            respond(conn, "", false, error = "Invalid Android Bridge command.")
        }
    }

    private fun trustKey(token: String): String {
        val digest = java.security.MessageDigest.getInstance("SHA-256").digest(token.toByteArray(Charsets.UTF_8))
        return "trusted_" + android.util.Base64.encodeToString(digest, android.util.Base64.NO_WRAP)
    }

    private fun dispatch(conn: WebSocket, request: JSONObject) {
        val id = request.optString("requestId")
        val op = request.getString("type")
        val device = PhoneAccessibilityService.current
        val target = selectedApps[conn]
        val active = device != null && (device.exploring || device.scenarios.running)
        if (op in setOf("tap","scroll","back","inspect","screen")) {
            if (target == null || device == null || !device.scenarioForeground(target) || active) {
                respond(conn,id,false,error="Selected app must be in the foreground with no active run.")
                return
            }
        }
        if (op in setOf("run-scenarios","exploration-ticket","prepare-scenario-app","run-exploration") &&
            (target == null || request.getString("packageName") != target || target != PhoneAccessibilityService.targetPackage)) {
            respond(conn,id,false,error="Select the same app on this connection first.")
            return
        }
        if (active && op in setOf("select-app","exploration-ticket","prepare-scenario-app","run-exploration")) {
            respond(conn,id,false,error="Another Android run is active.")
            return
        }
        when (op) {
            "forget-browser" -> {
                val key = trustKey(request.optString("token"))
                val removed = appContext.getSharedPreferences("bridge", Context.MODE_PRIVATE).edit().remove(key).commit()
                respond(conn, id, removed, JSONObject())
            }
            "recent-apps" -> {
                val prefs = appContext.getSharedPreferences("bridge", Context.MODE_PRIVATE)
                val selected = prefs.getString("target_package", PhoneAccessibilityService.targetPackage).orEmpty()
                val recent = try { JSONArray(prefs.getString("recent_native_apps", "[]")) } catch (_: Exception) { JSONArray() }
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
                    selectedApps[conn] = target
                    val label = try {
                        val info = appContext.packageManager.getApplicationInfo(target, 0)
                        appContext.packageManager.getApplicationLabel(info).toString()
                    } catch (_: Exception) { target }
                    val info = try {
                        appContext.packageManager.getPackageInfo(target, 0)
                    } catch (_: Exception) { null }
                    respond(conn, id, true, JSONObject().put("packageName", target).put("label", label).put("build", info?.longVersionCode?.toString()).put("versionName", info?.versionName))
                }
            }
            "screen" -> snapshot(conn, id, true)
            "inspect" -> snapshot(conn, id, false)
            "run-scenarios", "scenario-result", "stop-scenarios" -> {
                try {
                    val runner = PhoneAccessibilityService.current?.scenarios ?: error("Enable the accessibility service first.")
                    val runId = UUID.fromString(request.getString("runId")).toString()
                    val data = when (request.getString("type")) {
                        "run-scenarios" -> runner.start(runId, request.getJSONArray("scenarios"), request.getString("skillDigest"), request.getString("packageName"), request.getJSONArray("plans"), request.optBoolean("managedReturn"))
                        "stop-scenarios" -> { runner.stop(runId); runner.result(runId, -1) }
                        else -> runner.result(runId, request.optInt("image", -1))
                    }
                    respond(conn, id, true, data)
                } catch (e: Exception) { respond(conn, id, false, error = e.message ?: "Scenario command failed.") }
            }
            "exploration-ticket" -> {
                val pkg = request.optString("packageName")
                if (pkg.isBlank() || pkg != PhoneAccessibilityService.targetPackage) respond(conn,id,false,error="Select the app in Connections first.")
                else respond(conn,id,true,JSONObject().put("ticket",ExplorationActivity.issue(pkg)).put("scenarioReturn",true))
            }
            "exploration-finished" -> {
                val status = request.optString("status")
                if (status !in setOf("completed", "failed", "stopped")) respond(conn, id, false, error = "Invalid run status.")
                else {
                    val run = request.optString("runId")
                    if (run.matches(Regex("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}"))) {
                        ExplorationActivity.close(request.optString("ticket"), run, request.optBoolean("scenario"))
                    } else {
                        ExplorationActivity.close(request.optString("ticket"), "")
                    }
                    respond(conn, id, true, JSONObject().put("accepted", true))
                }
            }
            "prepare-scenario-app" -> {
                val service = PhoneAccessibilityService.current
                if (service == null) respond(conn, id, false, error = "Enable the accessibility service first.")
                else service.prepareScenarioApp(request.optString("packageName")) { ok, error ->
                    respond(conn, id, ok, JSONObject().put("ready", ok), error)
                }
            }
            "run-exploration" -> startExploration(conn, id, request)
            "exploration-result" -> explorationResult(conn, id, request.optString("runId"))
            "stop-exploration" -> {
                val stopped = PhoneAccessibilityService.current?.stopExploration() == true
                respond(conn, id, true, JSONObject().put("stopped", stopped))
            }
            "tap" -> {
                val service = PhoneAccessibilityService.current
                if (service == null) respond(conn, id, false, error = "Enable the accessibility service first.")
                else {
                    val ok = service.tapNavigation(request.optDouble("x").toFloat(), request.optDouble("y").toFloat())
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
            "back" -> {
                val ok = PhoneAccessibilityService.current?.goBack() == true
                respond(conn, id, ok, JSONObject().put("sent", ok), if (!ok) "Enable the accessibility service first." else null)
            }
            else -> respond(conn, id, false, error = "Unsupported Android Bridge command.")
        }
    }

    private fun startExploration(conn: WebSocket, requestId: String, request: JSONObject) {
        val service = PhoneAccessibilityService.current
        if (service == null) {
            respond(conn, requestId, false, error = "Enable the QA Android Bridge accessibility service first.")
            return
        }
        val prefs = appContext.getSharedPreferences("bridge", Context.MODE_PRIVATE)
        val selected = prefs.getString("target_package", PhoneAccessibilityService.targetPackage).orEmpty()
        val requested = request.optString("packageName", selected).trim()
        if (selected.isBlank() || requested != selected) {
            respond(conn, requestId, false, error = "Choose the target app in Orchestrator before starting exploration.")
            return
        }
        val maxScreens = request.optInt("maxScreens", 8).coerceIn(1, 8)
        val maxInteractions = request.optInt("maxInteractions", 12).coerceIn(0, 12)
        val runId = UUID.randomUUID().toString()
        val label = try {
            appContext.packageManager.getApplicationLabel(appContext.packageManager.getApplicationInfo(selected, 0)).toString()
        } catch (_: Exception) { selected }
        val report = JSONObject()
            .put("runId", runId)
            .put("packageName", selected)
            .put("appLabel", label)
            .put("status", "running")
            .put("startedAt", System.currentTimeMillis())
            .put("updatedAt", System.currentTimeMillis())
            .put("revision", 0)
            .put("maxScreens", maxScreens)
            .put("maxInteractions", maxInteractions)
            .put("screens", JSONArray())
            .put("steps", JSONArray())
        saveExplorationReport(report)
        val startError = service.startExploration(
            runId = runId,
            packageName = selected,
            maxScreens = maxScreens,
            maxInteractions = maxInteractions,
            onProgress = { event ->
                synchronized(explorationReportLock) {
                    val latest = currentReport(runId) ?: return@synchronized
                    latest.getJSONArray("steps").put(event)
                    latest.put("updatedAt", System.currentTimeMillis()).put("revision", latest.optInt("revision") + 1)
                    saveExplorationReport(latest)
                }
                sendExplorationProgress(conn, runId, event)
            },
            onScreen = { screen ->
                synchronized(explorationReportLock) {
                    val latest = currentReport(runId) ?: return@synchronized
                    latest.getJSONArray("screens").put(screen)
                    latest.put("updatedAt", System.currentTimeMillis()).put("revision", latest.optInt("revision") + 1)
                    saveExplorationReport(latest)
                }
                sendExplorationProgress(conn, runId, JSONObject()
                    .put("kind", "screen")
                    .put("message", "Captured screen ${screen.optInt("screenNumber")}.")
                    .put("screenNumber", screen.optInt("screenNumber")))
            },
            onFinished = { summary, error ->
                synchronized(explorationReportLock) {
                    val latest = currentReport(runId) ?: return@synchronized
                    latest.put("status", if (error == null) "completed" else "failed")
                        .put("finishedAt", System.currentTimeMillis())
                        .put("updatedAt", System.currentTimeMillis())
                        .put("revision", latest.optInt("revision") + 1)
                    if (summary != null) latest.put("summary", summary)
                    if (error != null) latest.put("error", error)
                    saveExplorationReport(latest)
                }
                sendExplorationProgress(conn, runId, JSONObject()
                    .put("kind", if (error == null) "complete" else "error")
                    .put("message", error ?: "Exploration completed."))
            }
        )
        if (startError != null) {
            val failed = currentReport(runId) ?: report
            failed.put("status", "failed").put("error", startError).put("finishedAt", System.currentTimeMillis())
            saveExplorationReport(failed)
            respond(conn, requestId, false, error = startError)
            return
        }
        respond(conn, requestId, true, JSONObject().put("runId", runId).put("status", "running").put("appLabel", label))
    }

    private fun explorationResult(conn: WebSocket, requestId: String, runId: String) {
        val report = synchronized(explorationReportLock) { currentReport(runId) }
        if (report == null) respond(conn, requestId, false, error = "No saved exploration report was found for this run.")
        else respond(conn, requestId, true, JSONObject().put("report", report))
    }

    private fun sendExplorationProgress(conn: WebSocket, runId: String, event: JSONObject) {
        if (!conn.isOpen) return
        try {
            conn.send(JSONObject().put("type", "exploration-progress").put("runId", runId).put("event", event).toString())
        } catch (_: Exception) { }
    }

    private fun saveExplorationReport(report: JSONObject) {
        appContext.getSharedPreferences("bridge", Context.MODE_PRIVATE)
            .edit().putString("last_exploration_report", report.toString()).apply()
    }

    private fun currentReport(runId: String): JSONObject? {
        val raw = appContext.getSharedPreferences("bridge", Context.MODE_PRIVATE)
            .getString("last_exploration_report", null) ?: return null
        return try {
            JSONObject(raw).takeIf { it.optString("runId") == runId }
        } catch (_: Exception) { null }
    }

    private fun snapshot(conn: WebSocket, id: String, includeScreenshot: Boolean) {
        val service = PhoneAccessibilityService.current
        if (service == null) {
            respond(conn, id, false, error = "Enable the QA Android Bridge accessibility service first.")
            return
        }
        val expected = selectedApps[conn]
        service.snapshot(includeScreenshot) { result, error ->
            if (expected == null || selectedApps[conn] != expected || !service.scenarioForeground(expected) ||
                result?.optString("packageName") != expected) {
                respond(conn, id, false, error = "Selected app changed during capture.")
            } else if (error != null) respond(conn, id, false, error = error)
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

internal fun trustedBridgeClient(origin: String?, resource: String?) =
    resource == "/bridge" && (origin == AndroidBridgeSocketServer.ORIGIN || origin == "qaapp://desktop")
