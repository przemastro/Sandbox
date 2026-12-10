package com.qaorchestrator.androidbridge

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.os.Build
import android.os.IBinder

class BridgeForegroundService : Service() {
    private var server: AndroidBridgeSocketServer? = null

    override fun onCreate() {
        super.onCreate()
        status = "Starting…"
        val manager = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(NotificationChannel(CHANNEL, "QA Android Bridge", NotificationManager.IMPORTANCE_LOW))
        }
        val notification = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL)
                .setContentTitle("QA Android Bridge is active")
                .setContentText("Waiting for a paired Orchestrator session on this phone")
                .setSmallIcon(android.R.drawable.ic_menu_view)
                .setOngoing(true)
                .build()
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this).setContentTitle("QA Android Bridge is active")
                .setContentText("Waiting for a paired Orchestrator session on this phone")
                .setSmallIcon(android.R.drawable.ic_menu_view).setOngoing(true).build()
        }
        startForeground(1, notification)
    }

    private val main = android.os.Handler(android.os.Looper.getMainLooper())
    private var retries = 0

    private fun startListener() {
        try {
            val next = AndroidBridgeSocketServer(this)
            server = next
            next.setReuseAddr(true)
            next.listenerState = { error ->
                main.post {
                    if (server === next) {
                        if (error == null) {
                            retries = 0
                            running = true
                            status = "Ready · 127.0.0.1:47831"
                        } else failed(error)
                    }
                }
            }
            next.start()
        } catch (e: Exception) {
            failed(e.message ?: e.javaClass.simpleName)
        }
    }

    private fun failed(reason: String) {
        running = false
        val old = server
        server = null
        if (old != null) Thread { runCatching { old.stop(500) } }.start()
        if (retries++ < 3) {
            status = "Retrying connection…"
            main.postDelayed({ startListener() }, 800)
        } else {
            status = "Startup failed · $reason"
            stopSelf()
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (server == null && retries == 0) startListener()
        return START_STICKY
    }
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        running = false
        main.removeCallbacksAndMessages(null)
        if (!status.startsWith("Startup failed")) status = "Stopped"
        runCatching { server?.stop(1000) }
        server = null
        super.onDestroy()
    }

    companion object {
        const val CHANNEL = "qa-android-bridge"
        @Volatile var status = "Stopped"
        @Volatile var running = false
    }
}
