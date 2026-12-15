package com.qaorchestrator.androidbridge

import org.json.JSONArray
import org.json.JSONObject
import java.text.Normalizer
import java.util.Locale

internal object BridgePolicy {
    private val uuid = Regex("[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}")
    private val sensitive = Regex("""(^|[^a-z])(delete|remove|erase|wipe|reset|uninstall|pay|buy|purchase|transfer|send|publish|allow|grant|usun|skasuj|wyczysc|zresetuj|odinstaluj|zaplac|kup|przelej|wyslij|opublikuj|zezwol|przyznaj)(?![a-z])""")
    fun restricted(label: String): Boolean {
        val normalized = Normalizer.normalize(label, Normalizer.Form.NFKD)
            .replace(Regex("""[\p{M}\p{Cf}]"""), "").lowercase(Locale.ROOT).replace('ł','l')
        return sensitive.containsMatchIn(normalized)
    }

    private fun JSONObject.text(key: String) = get(key) as String
    private fun JSONObject.exact(vararg names: String) {
        require(length() == names.size && names.all { has(it) })
    }

    fun validate(data: JSONObject) {
        val op = data.text("type")
        require(data.text("requestId").matches(Regex("android-[0-9]{1,16}")))
        fun fields(vararg names: String) = data.exact("type", "requestId", *names)
        when (op) {
            "recent-apps", "stop-exploration", "screen", "inspect", "back" -> fields()
            "forget-browser" -> { fields("token"); require(uuid.matches(data.text("token"))) }
            "select-app", "prepare-scenario-app", "exploration-ticket" -> {
                fields("packageName"); require(data.text("packageName").isNotBlank())
            }
            "run-exploration" -> {
                fields("packageName","maxScreens","maxInteractions")
                require(data.text("packageName").isNotBlank())
                require((data.get("maxScreens") as Int) in 1..6 && (data.get("maxInteractions") as Int) in 0..8)
            }
            "exploration-finished" -> {
                if (data.has("scenario")) {
                    fields("ticket","status","runId","scenario")
                    require(data.get("scenario") == true)
                } else fields("ticket","status","runId")
                require(uuid.matches(data.text("ticket")))
                require(data.text("status") in setOf("completed","failed","stopped"))
            }
            "stop-scenarios", "exploration-result" -> fields("runId")
            "scenario-result" -> if (data.has("image")) {
                fields("runId","image"); require((data.get("image") as Int) in 0..29)
            } else fields("runId")
            "run-scenarios" -> {
                fields("runId","packageName","scenarios","plans","skillDigest","managedReturn")
                require(data.get("managedReturn") is Boolean && data.text("packageName").isNotBlank())
                require(data.text("skillDigest").matches(Regex("[a-f0-9]{64}")))
                suite(data.getJSONArray("scenarios"),data.getJSONArray("plans"))
            }
            "scroll" -> { fields("direction"); require(data.text("direction") in setOf("up","down")) }
            "tap" -> {
                fields("x","y")
                for (key in listOf("x","y")) {
                    val n = (data.get(key) as Number).toFloat()
                    require(n.isFinite() && n >= 0f)
                }
            }
            else -> error("Unsupported command")
        }
        if (data.has("runId")) require(uuid.matches(data.text("runId")))
    }

    fun suite(scenarios: JSONArray, plans: JSONArray) {
        require(scenarios.length() in 1..30 && plans.length() == scenarios.length())
        require(plans.toString().length <= 262144)
        var count = 0
        for (i in 0 until scenarios.length()) {
            val scenario = scenarios.get(i) as String
            require(scenario.length in 1..32768)
            val lines = scenario.lines().map { it.trim() }.filter { it.isNotEmpty() && !it.startsWith("#") }
            val plan = plans.getJSONArray(i)
            require(lines.first().startsWith("Scenario:") && plan.length() == lines.size - 1)
            var checking = false
            var asserted = false
            for (j in 0 until plan.length()) {
                val entry = plan.getJSONObject(j)
                entry.exact("step","actions")
                val step = entry.text("step")
                require(step == lines[j+1] && step.matches(Regex("(Given|When|Then|And|But) .+")))
                when (step.substringBefore(' ')) {
                    "Then" -> { checking = true; asserted = true }
                    "Given", "When" -> checking = false
                }
                val actions = entry.getJSONArray("actions")
                require(actions.length() in 1..20)
                count += actions.length()
                require(count <= 100)
                for (k in 0 until actions.length()) {
                    val action = actions.getJSONObject(k)
                    action.exact("op","label")
                    val label = action.text("label")
                    require(label.isNotBlank() && label.length <= 500)
                    when (action.text("op")) {
                        "visible","absent" -> Unit
                        "tap" -> require(!checking && !restricted(label))
                        "type" -> require(!checking)
                        "scroll" -> require(!checking && label in setOf("up","down"))
                        else -> error("Unsupported action")
                    }
                }
            }
            require(asserted)
        }
    }
}
