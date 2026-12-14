# QA Local 1.80

The Android project contains the web UI in app/src/main/assets. It works without a hosted QA backend. Android Studio can open this directory and build a debug APK with JDK 17, Android SDK 35 and Gradle 8.9. With Gradle installed, run `gradle :app:assembleDebug`. Alternatively run `ANDROID_HOME=/path/to/sdk ./build.sh` with SDK Build Tools 35.0.0, JDK 17 or 21 and Bash. The script creates qa-local.apk. In the parent Sites checkout run `python3 scripts/android-assets.py` first to refresh bundled assets.

Use your own stable signing key for distribution. The provided build is test-signed. An APK signed by a different key cannot update it in place. Uninstalling clears device data. No signing material, API keys, history or dependencies on a hosted QA database are included.

Device data is separate from the PWA. Set local AI limits under Connections → Models before sending model requests. Supply your project key only on a trusted device. OpenAI and GitHub requests require internet. The Android Bridge is a separate application. Requires Android 11 or newer and an up-to-date System WebView. Test the return from the bridge on your device. Browser extensions and server background plans are unavailable in this edition.
