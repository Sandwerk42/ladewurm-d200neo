#!/bin/bash
# Stellt die Dateien für eine GitHub-Veröffentlichung zusammen. Lädt nichts hoch.
# Aufruf: release.sh app.apk Zielordner "What is new" "Was ist neu"
set -euo pipefail
apk=$(realpath "$1"); target=$2; notes=$3; notes_de=$4
cd "$(dirname "$0")"
# Jede Version braucht einen Eintrag auf Englisch und Deutsch.
version=$(aapt dump badging "$apk" | sed -n "1s/.*versionName='\([^']*\)'.*/\1/p")
for level in '##' '###'; do
  grep -qF "$level $version (" <(grep "^$level " CHANGELOG.md) || { echo "CHANGELOG.md: Eintrag \"$level $version\" fehlt" >&2; exit 1; }
done
mkdir -p "$target"
target=$(realpath "$target")
mkdir "$target/repository" "$target/repository/download"
# Nur aufgezählte Dateien, damit Schlüssel und eigene Akkus nie versehentlich dabei sind.
cp -r .gitignore README.md CHANGELOG.md LICENSE AndroidManifest.xml build.sh build-pc.js build-guide.js build-guide-pdf.js build-licenses.js release.sh guide assets lib res src tests "$target/repository/"
cp "$apk" "$target/repository/download/ladewurm.apk"
APK="$target/repository/download/ladewurm.apk" NOTES="$notes" NOTES_DE="$notes_de" OUT="$target/repository/download/version.json" python3 - <<'PY'
import hashlib, json, os, re, subprocess
apk = os.environ['APK']
first = subprocess.run(['aapt', 'dump', 'badging', apk], capture_output=True, text=True).stdout.split('\n')[0]
code, name = re.search(r"versionCode='(\d+)' versionName='([^']+)'", first).groups()
info = {'versionCode': int(code), 'versionName': name, 'notes': os.environ['NOTES'], 'notesDe': os.environ['NOTES_DE'],
        'sha256': hashlib.sha256(open(apk, 'rb').read()).hexdigest()}
json.dump(info, open(os.environ['OUT'], 'w'), ensure_ascii=False, indent=2)
PY
