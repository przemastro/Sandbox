package com.qaorchestrator.androidbridge

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import java.security.SecureRandom

class MainActivity : Activity() {
    private lateinit var codeView: TextView
    private lateinit var stateView: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val prefs = getSharedPreferences("bridge", MODE_PRIVATE)
        if (prefs.getString("pair_code", null) == null) {
            prefs.edit().putString("pair_code", "%06d".format(SecureRandom().nextInt(1_000_000))).apply()
        }

        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(24, 28, 24, 24)
            setBackgroundColor(Color.rgb(248, 246, 252))
        }
        content.addView(TextView(this).apply {
            text = "QA Android Bridge"
            textSize = 26f
            setTextColor(Color.rgb(39, 31, 57))
        }, fullWidth())
        content.addView(TextView(this).apply {
            text = "This phone Bridge is independent from the Mac browser extension. Keep this app's Bridge service running while the Orchestrator is connected."
            textSize = 16f
            setTextColor(Color.rgb(76, 69, 91))
            setPadding(0, 12, 0, 20)
        }, fullWidth())
        content.addView(TextView(this).apply {
            text = "Pairing code for this installation"
            textSize = 14f
            setTextColor(Color.rgb(76, 69, 91))
        }, fullWidth())
        codeView = TextView(this).apply {
            text = prefs.getString("pair_code", "------")
            textSize = 34f
            letterSpacing = .18f
            gravity = Gravity.CENTER_VERTICAL
            setTextColor(Color.rgb(86, 62, 137))
            setPadding(0, 4, 0, 20)
        }
        content.addView(codeView, fullWidth())
        content.addView(button("Enable Accessibility service") {
            startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
        }, fullWidth())
        content.addView(button("Start Android Bridge") {
            val intent = Intent(this, BridgeForegroundService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) startForegroundService(intent) else startService(intent)
            stateView.text = "Bridge is running on this phone at 127.0.0.1:47831. Return to the Orchestrator and enter the code above."
        }, fullWidth())
        stateView = TextView(this).apply {
            text = if (BridgeForegroundService.running) "Bridge is running." else "Bridge is stopped."
            textSize = 14f
            setTextColor(Color.rgb(76, 69, 91))
            setPadding(0, 18, 0, 0)
        }
        content.addView(stateView, fullWidth())
        setContentView(content)
    }

    private fun button(label: String, action: () -> Unit) = Button(this).apply {
        text = label
        setOnClickListener { action() }
    }

    private fun fullWidth() = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
}
