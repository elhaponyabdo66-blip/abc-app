#!/usr/bin/env bash
set -euo pipefail

echo "Configuring Hey ABC wake-word service..."

python3 <<'PY'
from pathlib import Path
import re

manifest = Path("android/app/src/main/AndroidManifest.xml")

if not manifest.exists():
    raise SystemExit("ERROR: AndroidManifest.xml not found.")

text = manifest.read_text()

permissions = [
    "android.permission.RECORD_AUDIO",
    "android.permission.FOREGROUND_SERVICE",
    "android.permission.FOREGROUND_SERVICE_MICROPHONE",
    "android.permission.POST_NOTIFICATIONS"
]

for permission in permissions:
    if permission not in text:
        text = text.replace(
            "<application",
            f'    <uses-permission android:name="{permission}" />\n    <application',
            1
        )

service = """
        <service
            android:name=".HeyAbcWakeWordService"
            android:enabled="true"
            android:exported="false"
            android:foregroundServiceType="microphone" />
"""

if "HeyAbcWakeWordService" not in text:
    text = text.replace("</application>", service + "\n    </application>")

manifest.write_text(text)
print("SUCCESS: Android permissions and service declaration added.")
PY
