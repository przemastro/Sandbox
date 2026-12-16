package com.qaorchestrator.androidbridge

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DesktopOriginTest {
    @Test fun acceptsOnlyExactClients() {
        assertTrue(trustedBridgeClient("qaapp://desktop", "/bridge"))
        assertTrue(trustedBridgeClient(AndroidBridgeSocketServer.ORIGIN, "/bridge"))
        assertFalse(trustedBridgeClient("qaapp://desktop", "/other"))
        listOf(null, "null", "qaapp://desktop.evil", "https://desktop", "qaapp://desktop:80").forEach {
            assertFalse(trustedBridgeClient(it, "/bridge"))
        }
    }
}
