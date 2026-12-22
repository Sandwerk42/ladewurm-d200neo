#!/bin/bash
# Baut und signiert die APK. Braucht: aapt, dalvik-exchange, zipalign, apksigner, JDK
# und android-all-14-robolectric-10818077.jar von Maven Central (Pfad in ANDROID_JAR).
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_JAR:?Pfad zur Android-Bibliothek fehlt}"
out=$(mktemp -d)
mkdir "$out/gen"
aapt package -f -J "$out/gen" -M AndroidManifest.xml -S res -A assets -I "$ANDROID_JAR" -F "$out/app.apk"
mkdir "$out/classes"
javac -nowarn -encoding UTF-8 --release 8 -cp "$ANDROID_JAR" -d "$out/classes" $(find src "$out/gen" -name '*.java')
dalvik-exchange --dex --min-sdk-version=26 --output="$out/classes.dex" "$out/classes"
(cd "$out" && aapt add app.apk classes.dex >/dev/null)
zipalign -f 4 "$out/app.apk" "$out/aligned.apk"
# Derselbe Schlüssel muss bleiben, sonst lassen sich Updates nicht über die alte App installieren.
if [ ! -f signatur/akku-app.jks ]; then
  echo "signatur/akku-app.jks fehlt." >&2
  exit 1
fi
apksigner sign --ks signatur/akku-app.jks --ks-pass file:signatur/passwort.txt --out "$out/signed.apk" "$out/aligned.apk"
apksigner verify --verbose "$out/signed.apk" | head -5
cp "$out/signed.apk" "${1:-ladewurm.apk}"
