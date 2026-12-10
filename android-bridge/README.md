# QA Android Bridge

The Android Bridge is a phone-side adapter for QA Orchestrator. It exposes a small set of explicit device actions and returns a screen preview plus visible accessibility information. It does not choose a task or define a test workflow.

## Install and connect

1. Open this `android-bridge` directory in Android Studio and install **QA Android Bridge** on an Android 11+ phone.
2. Enable its accessibility service in Android Settings.
3. Return to the app and tap **Start Android Bridge**. Keep the service running.
4. In QA Orchestrator, open **Adapters**, enter the six-digit pairing code, and connect.

## Adapter actions

The adapter can open an HTTPS URL in Chrome, capture the current screen, inspect visible accessibility nodes, tap a point, scroll, type into a focused accessible field, and go Back. The Orchestrator displays the preview and logs each request and response. The phone listens only on `127.0.0.1:47831`; pairing and control traffic stay on the phone.

For native-app control on one phone:

1. Open the Android app you want to test once. The Bridge records up to eight most recently opened native apps observed through its Accessibility service; it does not request Usage Access or enumerate all installed apps.
2. In Orchestrator's **Android Bridge** panel, refresh the recent-app list and choose the target.
3. Keep the target app and QA Orchestrator in Chrome visible side by side in Android split-screen.
4. Use **Refresh preview**. The Bridge previews the selected app's visible split-screen window; tapping the image sends a tap to that position.

The Bridge remembers the selected target. A later app opened on the phone is added to the top of the recent list.

The adapter does not read page JavaScript or the full DOM. Chrome on Android does not expose the desktop extension API. Accessibility-based controls require the Android accessibility service to be enabled.
