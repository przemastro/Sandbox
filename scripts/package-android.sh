#!/usr/bin/env bash
set -euo pipefail
python3 scripts/android-assets.py
android-local/build.sh
cp android-local/qa-local.apk dist/downloads/qa-local.apk
rm -f dist/downloads/qa-local-source.zip
(cd android-local && zip -q -r ../dist/downloads/qa-local-source.zip README.md build.sh build.gradle settings.gradle app/build.gradle app/src)
