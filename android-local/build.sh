#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
root=$PWD
bt="${BUILD_TOOLS:-${ANDROID_HOME:-}/build-tools/35.0.0}"
jar="${ANDROID_JAR:-${ANDROID_HOME:-}/platforms/android-35/android.jar}"
main=$PWD/app/src/main
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
mkdir -p "$out/classes" "$out/dex"
sed 's/<manifest /<manifest package="pl.asqo.local" android:versionCode="180" android:versionName="1.80" /;s|<uses-permission|<uses-sdk android:minSdkVersion="30" android:targetSdkVersion="35"/><uses-permission|' "$main/AndroidManifest.xml" >"$out/AndroidManifest.xml"
"$bt/aapt" package -f -M "$out/AndroidManifest.xml" -S "$main/res" -A "$main/assets" -I "$jar" -F "$out/unsigned.apk"
java -m jdk.compiler/com.sun.tools.javac.Main -source 8 -target 8 -classpath "$jar" -d "$out/classes" "$main/java/pl/asqo/local/MainActivity.java"
"$bt/d8" --min-api 30 --lib "$jar" --output "$out/dex" "$out/classes/pl/asqo/local/"*.class
(cd "$out/dex"; "$bt/aapt" add "$out/unsigned.apk" classes.dex)
"$bt/zipalign" -f 4 "$out/unsigned.apk" "$out/aligned.apk"
key="${QA_DEBUG_KEY:-$HOME/.android/qa-local-test.jks}"
mkdir -p "$(dirname "$key")"
if [ ! -f "$key" ];then
 keytool -genkeypair -keystore "$key" -storepass android -keypass android -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=QA Local Test"
fi
"$bt/apksigner" sign --ks "$key" --ks-pass pass:android --out "$root/qa-local.apk" "$out/aligned.apk"
"$bt/apksigner" verify --verbose "$root/qa-local.apk"
