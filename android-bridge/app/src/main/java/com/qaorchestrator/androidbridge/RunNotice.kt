package com.qaorchestrator.androidbridge

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.widget.Toast

internal object RunNotice {
    fun show(context: Context, task: String, status: String) {
        val outcome = when (status) {
            "completed" -> "zakończono"
            "stopped" -> "zatrzymano"
            else -> "błąd"
        }
        val text = "$task — $outcome"
        Handler(Looper.getMainLooper()).post {
            Toast.makeText(context, text, Toast.LENGTH_LONG).show()
            val manager = context.getSystemService(NotificationManager::class.java)
            if (manager.areNotificationsEnabled()) {
                val channel = "qa-run-results"
                manager.createNotificationChannel(NotificationChannel(channel, "Wyniki QA", NotificationManager.IMPORTANCE_HIGH))
                manager.notify(task, 2, Notification.Builder(context, channel)
                    .setSmallIcon(android.R.drawable.ic_dialog_info)
                    .setContentTitle(text).setContentText("Szczegóły w QA Orchestratorze").build())
            }
        }
    }
}
