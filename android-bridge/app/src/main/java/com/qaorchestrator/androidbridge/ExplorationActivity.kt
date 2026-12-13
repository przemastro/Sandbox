package com.qaorchestrator.androidbridge

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import java.util.UUID

/** User-initiated entry from the paired PWA. Only a ticket issued by the local bridge is accepted. */
class ExplorationActivity : Activity() {
    companion object {
        private var ticket = ""
        private var target = ""
        private var active: ExplorationActivity? = null

        fun returnToPanel(context: android.content.Context, runId: String = "", scenario: Boolean = false) {
            val url = android.net.Uri.parse("https://qa-orchestrator.blithekelp.chatgpt.site/").buildUpon()
            if (runId.isNotEmpty()) url.appendQueryParameter(if (scenario) "scenarioResult" else "mapResult", UUID.fromString(runId).toString())
            val intent = Intent(Intent.ACTION_VIEW, url.fragment("run").build())
                .addFlags(if (context is Activity) Intent.FLAG_ACTIVITY_SINGLE_TOP else Intent.FLAG_ACTIVITY_NEW_TASK)
            try {
                context.startActivity(intent)
            } catch (e: RuntimeException) {
                android.util.Log.w("QA-Return", "Cannot open the result URL", e)
                return
            }
        }

        @Synchronized fun issue(pkg: String): String {
            require(pkg.isNotEmpty() && pkg == PhoneAccessibilityService.targetPackage)
            target = pkg
            ticket = UUID.randomUUID().toString()
            return ticket
        }

        @Synchronized private fun consume(value: String): String? {
            if (value.isEmpty() || value != ticket || target != PhoneAccessibilityService.targetPackage) return null
            ticket = ""
            return target
        }

        fun close(value: String, runId: String, scenario: Boolean = false) {
            Handler(Looper.getMainLooper()).post {
                val activity = active?.takeIf { it.runTicket == value }
                if (activity != null) {
                    activity.leave(runId, scenario)
                } else {
                    PhoneAccessibilityService.current?.let { returnToPanel(it, runId, scenario) }
                }
            }
        }
    }

    private var runTicket = ""
    private val handler = Handler(Looper.getMainLooper())
    private var launched = false
    private fun leave(runId: String = "", scenario: Boolean = false) {
        if (isFinishing || returning) return
        returning = true
        pendingRun = runId
        pendingScenario = scenario
        handler.removeCallbacksAndMessages(null)
        if (launched) {
            finishActivity(1)
            // Some launchers do not deliver an activity result.
            handler.postDelayed({ completeReturn() }, 1500)
        } else completeReturn()
    }

    private var returning = false
    private var returningFromTimeout = false
    private var pendingRun = ""
    private var pendingScenario = false

    override fun onResume() {
        super.onResume()
        if (returning) handler.post { completeReturn() }
    }

    private fun completeReturn() {
        if (!returning || isFinishing) return
        returning = false
        handler.removeCallbacksAndMessages(null)
        // Task membership cannot tell us whether the caller is still visible.
        // On watchdog expiry open Mission without assuming the run succeeded.
        if (pendingRun.isNotEmpty() || returningFromTimeout || pendingScenario) {
            returnToPanel(this, pendingRun, pendingScenario)
        }
        // Keep the result intent ahead of the Bridge launcher in a shared task.
        if (!isTaskRoot && pendingRun.isNotEmpty()) {
            handler.postDelayed({ if (!isFinishing) finish() }, 350)
        } else finish()
    }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        runTicket = intent.data?.lastPathSegment.orEmpty()
        if (state?.getString("run") == runTicket && runTicket.isNotEmpty()) {
            launched = true
        } else {
            val pkg = consume(runTicket)
            val launch = pkg?.let { packageManager.getLaunchIntentForPackage(it) }
            if (launch == null) { finish(); return }
            launch.flags = 0
            try {
                startActivityForResult(launch, 1)
                launched = true
            } catch (_: RuntimeException) { finish(); return }
        }
        active = this
        handler.postDelayed({ returningFromTimeout = true; leave() }, 125000)
    }

    override fun onSaveInstanceState(out: Bundle) {
        super.onSaveInstanceState(out)
        out.putString("run", runTicket)
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == 1) {
            launched = false
            if (!returning) finish()
        }
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        if (active === this) active = null
        super.onDestroy()
    }
}
