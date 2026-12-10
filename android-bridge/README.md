# QA Android Bridge

The Android Bridge is a phone-side adapter for QA Orchestrator. It exposes a small set of explicit device actions and returns a screen preview plus visible accessibility information. It does not choose a task or define a test workflow.

## Install and connect

1. Open this `android-bridge` directory in Android Studio and install **QA Android Bridge** on an Android 11+ phone.
2. Enable its accessibility service in Android Settings.
3. Return to the app and tap **Start Android Bridge**. Keep the service running.
4. In QA Orchestrator, open **Adapters**, enter the six-digit pairing code, and connect.

## Adapter actions

The adapter can open an HTTPS URL in Chrome, capture the selected app's visible screen, inspect its visible accessibility nodes, tap a point, scroll, type into a focused accessible field, and go Back. The Orchestrator displays the preview and logs each request and response. The phone listens only on `127.0.0.1:47831); pairing and control traffic stay on the phone.

## Native app preview on one phone

1. Open the Android app you want to test once. The Bridge remembers only the most recently opened native app as the target.
2. In Orchestrator's **Android Bridge** panel, refresh the **Last used native Android app** selector and choose the detected app.
3. Put QA Orchestrator in Chrome and the target app side by side using Android split-screen.
4. Use **Refresh preview**. The preview should show the target app's visible split-screen window; tapping it sends a tap to that position.
5. Keep both apps visible while controlling the target app. If it is not visible, arrange split-screen and refresh again.

The selector contains the last app detected by the accessibility service; it does not enumerate the phone's installed apps. Chrome remains the default when no native app target has been selected. The Bridge does not read page JavaScript or the full DOM. Chrome on Android does not expose the desktop extension API. Accessibility-based controls require the Android accessibility service to be enabled.
