#!/usr/bin/env bash
set -euo pipefail

# أندرويد 11 وما فوق: لازم نعلن عن خدمة النطق وإلا لا يرى التطبيق محركات TTS.
MANIFEST="android/app/src/main/AndroidManifest.xml"

if [ ! -f "$MANIFEST" ]; then
  echo "AndroidManifest.xml not found" >&2
  exit 1
fi

if grep -q "android.intent.action.TTS_SERVICE" "$MANIFEST"; then
  echo "TTS queries already present"
  exit 0
fi

sed -i '0,/<application/s||<queries><intent><action android:name="android.intent.action.TTS_SERVICE" /></intent></queries>\n    <application|' "$MANIFEST"

grep -q "android.intent.action.TTS_SERVICE" "$MANIFEST" && echo "TTS queries added"
