
#!/usr/bin/env bash
set -euo pipefail

python3 <<'PY'
from pathlib import Path
import re

root_file = Path("android/build.gradle")
app_file = Path("android/app/build.gradle")

if not root_file.exists() or not app_file.exists():
    raise SystemExit("ERROR: Android Gradle files were not generated.")

root = root_file.read_text()
app = app_file.read_text()

# Add JitPack to the root project's repositories.
if "https://jitpack.io" not in root:
    match = re.search(r'allprojects\s*\{\s*repositories\s*\{', root)
    if not match:
        raise SystemExit("ERROR: Could not find allprojects repositories in android/build.gradle")

    insert_at = match.end()
    root = root[:insert_at] + "\n        maven { url 'https://jitpack.io' }" + root[insert_at:]

# Add sherpa-onnx to the app dependencies.
dependency = "implementation 'com.github.k2-fsa.sherpa-onnx:sherpa-onnx:v1.13.5'"

if dependency not in app:
    match = re.search(r'\bdependencies\s*\{', app)
    if not match:
        raise SystemExit("ERROR: Could not find dependencies block in android/app/build.gradle")

    insert_at = match.end()
    app = app[:insert_at] + "\n    " + dependency + app[insert_at:]

root_file.write_text(root)
app_file.write_text(app)

print("SUCCESS: sherpa-onnx Gradle dependency configured.")
PY
