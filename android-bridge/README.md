# QA Android Bridge

The Android Bridge is a phone-side adapter for QA Orchestrator. It exposes a small set of explicit device actions and returns a screen preview plus visible accessibility information. It does not choose a task or define a test workflow.

## Install and connect

1. Open this `android-bridge` directory in Android Studio and install **QA Android Bridge** on an Android 11+ phone.
2. Enable its accessibility service in Android Settings.
3. Return to the app and tap **Start Android Bridge**. Keep the service running.
4. In QA Orchestrator, open **Adapters**, enter the six-digit pairing code, and connect.

## Adapter actions

The adapter accepts scoped native app inspection, navigation, and scenario execution. Select the app on the current paired connection. Direct URL opening and free-form typing commands are disabled. Navigation taps require a unique eligible control at the requested center. Typing remains available in a validated scenario. Suites are limited to 100 actions, with read-only assertion steps. The phone listens only on `127.0.0.1:47831`; pairing and control traffic stay on the phone.

For native-app exploration on one phone:

1. Open the Android app you want to test once. The Bridge records up to eight most recently opened native apps observed through its Accessibility service; it does not request Usage Access or enumerate all installed apps.
2. In Orchestrator's **Android Bridge** panel, refresh the recent-app list and choose the target.
3. Tap **Explore selected app**. The Bridge brings the selected app to the foreground and performs a bounded exploration of labeled, enabled controls. The current limits are six screens, eight taps, and 90 seconds.
4. The phone shows the app while the Bridge taps through it. Orchestrator collects screenshots, accessibility trees, and an action log. Return to Orchestrator after the run to review or export the report.

The exploration skips controls whose visible labels match common high-impact actions such as payment, deletion, submission, sign-in, or permission grants. This label filter is a guardrail, not a guarantee; use a demo or test account and a non-production app. The run does not read page JavaScript or the full DOM.

The Bridge remembers the selected target. A later app opened on the phone is added to the top of the recent list.

Accessibility-based controls require the Android accessibility service to be enabled. Manual **Refresh preview** still requires the selected app to be visible; full-screen exploration avoids keeping the Orchestrator panel and target app on screen at the same time.
