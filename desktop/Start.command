#!/bin/bash
set -eu
cd "$(dirname "$0")"
runtime="${QA_ELECTRON_APP:-/Applications/Electron.app}"
binary="$runtime/Contents/MacOS/Electron"
if [ ! -x "$binary" ]; then
  echo 'Approved Electron.app not found. Set QA_ELECTRON_APP to the path supplied by IT. Nothing was downloaded.'
  exit 2
fi
/usr/bin/shasum -a 256 -c SHA256SUMS >/dev/null
/usr/bin/codesign --verify --deep --strict "$runtime"
echo "Mac: $(uname -m)  |  Electron: $(/usr/bin/file -b "$binary")"
exec "$binary" "$PWD"
