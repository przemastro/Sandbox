package com.qaorchestrator.androidbridge

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertThrows
import org.junit.Test

class BridgePolicyTest {
    private fun command(name: String) = JSONObject().put("type", name).put("requestId", "android-1")
    private fun plan(label: String = "Next", assertion: String = "visible"): JSONArray {
        fun step(text: String, op: String, value: String) = JSONObject().put("step",text)
            .put("actions",JSONArray().put(JSONObject().put("op",op).put("label",value)))
        return JSONArray().put(step("When open","tap",label)).put(step("Then ready",assertion,"Ready"))
    }
    private val scenario = "Scenario: Navigation\nWhen open\nThen ready"

    @Test fun validatesCommandShape() {
        BridgePolicy.validate(command("tap").put("x",1.5).put("y",20))
        BridgePolicy.validate(command("stop-exploration"))
        for (invalid in listOf(command("open"),command("type"),command("back").put("extra",true),
            command("tap").put("x",-1).put("y",0),command("scroll").put("direction","left"))) {
            assertThrows(Exception::class.java) { BridgePolicy.validate(invalid) }
        }
    }

    @Test fun checksPlansAndAssertions() {
        val scenarios = JSONArray().put(scenario)
        BridgePolicy.suite(scenarios,JSONArray().put(plan()))
        for (invalid in listOf(plan("Usuń konto"),plan("DELE\u200bTE account"),plan(assertion="tap"),plan(assertion="unknown"))) {
            assertThrows(Exception::class.java) { BridgePolicy.suite(scenarios,JSONArray().put(invalid)) }
        }
        assertThrows(Exception::class.java) {
            BridgePolicy.suite(JSONArray().put(scenario.replace("open","changed")),JSONArray().put(plan()))
        }
    }

    @Test fun rejectsOverBudgetBeforeExecution() {
        val plans = JSONArray()
        val scenarios = JSONArray()
        repeat(10) {
            val steps = plan()
            val actions = steps.getJSONObject(0).getJSONArray("actions")
            repeat(9) { actions.put(JSONObject().put("op","visible").put("label","Next")) }
            plans.put(steps)
            scenarios.put(scenario)
        }
        assertThrows(Exception::class.java) { BridgePolicy.suite(scenarios,plans) }
    }
}
