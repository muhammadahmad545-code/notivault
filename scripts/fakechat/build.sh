#!/bin/bash
# Builds the test chat app with the Android command-line tools: build.sh <output.apk>
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); OUT=$(realpath -m "$1"); W=$(mktemp -d)
SDK=${ANDROID_HOME:-$ANDROID_SDK_ROOT}
BT=$(ls -d "$SDK"/build-tools/* | sort -V | tail -1)
JAR=$(ls "$SDK"/platforms/android-3[4-9]/android.jar | sort -V | tail -1)
mkdir -p "$W/assets" "$W/classes" "$(dirname "$OUT")"
command -v opusenc >/dev/null || { sudo apt-get update -qq; sudo apt-get install -y -qq opus-tools; }
python3 - "$W" <<'PY'
import math, struct, sys, wave, zlib
w = sys.argv[1]
def tone(name, seconds, hz):
    with wave.open(f'{w}/{name}.wav', 'wb') as f:
        f.setnchannels(1); f.setsampwidth(2); f.setframerate(16000)
        f.writeframes(b''.join(struct.pack('<h', int(9000 * math.sin(2 * math.pi * hz * i / 16000))) for i in range(16000 * seconds)))
tone('voice12', 12, 440); tone('voice5', 5, 330)
def png(name, size, rgb):
    rows = b''.join(b'\0' + bytes(rgb) * size for _ in range(size))
    chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    open(f'{w}/assets/{name}.png', 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b''))
png('small', 64, (200, 120, 60)); png('large', 512, (60, 140, 200))
PY
for v in voice12 voice5; do opusenc --quiet --bitrate 16 "$W/$v.wav" "$W/assets/$v.opus"; done
# Stored, not compressed: the photo provider hands out a file descriptor into the APK.
"$BT/aapt2" link -o "$W/base.apk" --manifest "$HERE/AndroidManifest.xml" -I "$JAR" -A "$W/assets" -0 png -0 opus
javac -nowarn -source 11 -target 11 -classpath "$JAR" -d "$W/classes" "$HERE"/*.java 2>&1 | grep -v "^warning\|^Note" || true
"$BT/d8" --release --min-api 26 --lib "$JAR" --output "$W" "$W"/classes/test/fakechat/*.class
(cd "$W" && zip -q base.apk classes.dex)
"$BT/zipalign" -f 4 "$W/base.apk" "$W/aligned.apk"
keytool -genkeypair -keystore "$W/test.jks" -storepass testing -keypass testing -alias t -dname CN=test -keyalg RSA -validity 3650 >/dev/null 2>&1
"$BT/apksigner" sign --ks "$W/test.jks" --ks-pass pass:testing --out "$OUT" "$W/aligned.apk"
ls -la "$OUT"
