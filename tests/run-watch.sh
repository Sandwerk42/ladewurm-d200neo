#!/bin/bash
# Prüft RunWatch.java auf dem PC. Braucht nur ein JDK.
set -euo pipefail
cd "$(dirname "$0")/.."
out=$(mktemp -d)
javac -encoding UTF-8 --release 8 -Xlint:-options -d "$out" src/de/akkuapp/d200neo/RunWatch.java tests/RunWatchTest.java
java -cp "$out" de.akkuapp.d200neo.RunWatchTest
