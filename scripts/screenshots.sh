#!/bin/bash
# README screenshots: the normal app on an emulator. The messages are made up: older ones come from a
# backup file, the voice notes and photos from the test chat app. Usage: screenshots.sh <apk> <test chat apk>
set -eu
PKG=dev.basalt.pulse; OUT=$PWD/screenshots
mkdir -p "$OUT"
adb wait-for-device
# Let the emulator settle, and never let a "not responding" pop-up cover a picture.
adb shell settings put global hide_error_dialogs 1
# Always early evening in the pictures, whenever this runs. (Etc/GMT-3 means three hours ahead.)
AHEAD=$(( (19 - 10#$(date -u +%H) + 36) % 24 - 12 ))
adb shell cmd alarm set-timezone "Etc/GMT$(printf '%+d' $(( -AHEAD )))" || true
sleep 30
adb install -r -g "$1"
adb install -r -g "$2"
source scripts/chat.sh
adb shell cmd notification allow_listener $PKG/expo.modules.pulselistener.PulseListenerService

adb shell settings put global sysui_demo_allowed 1
demo() { adb shell am broadcast -a com.android.systemui.demo -e command "$@" >/dev/null; }
clean_bar() {
  demo enter
  demo clock -e hhmm "$(adb shell date +%H%M | tr -d '\r')"
  demo battery -e level 100 -e plugged false
  demo network -e mobile hide -e wifi show -e level 4 -e fully true
  demo notifications -e visible false
}
snap() { clean_bar; sleep 2; adb exec-out screencap -p > "$OUT/$1.png"; echo "took $1"; }

find_it() {
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 && adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null 2>&1 || true
  python3 - "$1" <<'PY'
import html, re, sys
hit = None
for n in re.findall(r'<node [^>]*>', open('/tmp/ui.xml', encoding='utf-8', errors='ignore').read()):
    names = [html.unescape(v).lower() for v in re.findall(r' (?:text|content-desc)="([^"]*)"', n)]
    if sys.argv[1].lower() in names:
        x1, y1, x2, y2 = map(int, re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', n).groups())
        hit = ((x1 + x2) // 2, (y1 + y2) // 2)
if hit: print(*hit)
PY
}
# tap <text or label>: waits up to a minute for it, then taps the last match.
tap() {
  local xy
  for i in $(seq 1 20); do
    xy=$(find_it "$1")
    if [ -n "$xy" ]; then adb shell input tap $xy; sleep 2; return 0; fi
    sleep 2
  done
  echo "::error::could not find '$1'"; adb exec-out screencap -p > "$OUT/problem.png"; exit 1
}
open_app() { adb shell am force-stop $PKG; sleep 1; adb shell am start -W -n $PKG/.MainActivity >/dev/null; sleep 8; }

# bring <text>: scrolls down until it is well inside the screen.
bring() {
  local y
  for i in $(seq 1 14); do
    y=$(find_it "$1" | cut -d' ' -f2)
    if [ -n "$y" ] && [ "$y" -gt 300 ] && [ "$y" -lt 1900 ]; then return 0; fi
    adb shell input swipe 540 1700 540 900 400; sleep 1
  done
}

# connect: through Android's own folder screen, as a user would.
connect() {
  chat_do '{"mkdirs":true}'; sleep 2
  tap "Connect WhatsApp"; sleep 4
  tap "Use this folder"; sleep 2
  tap "Allow"; sleep 4
}
page() { adb shell am start -W -a android.intent.action.VIEW -d "pulse://$1" $PKG >/dev/null; sleep 5; }

open_app
snap setup
tap "Next"; sleep 3; snap setup-apps
tap "Next"; tap "Next"; tap "Next"; bring "Connect WhatsApp"; connect
tap "Next"; tap "Start"
# The emulator's own system notifications are not part of the picture.
tap "Settings"; bring "Delete all history"; tap "Delete all history"; tap "Delete all"; sleep 3

python3 - > /tmp/notivault-backup.json <<'PY'
import json, time
now = int(time.time() * 1000); MIN = 60_000
WA, SMS = ('com.whatsapp', 'WhatsApp'), ('com.google.android.apps.messaging', 'Messages')
rows = []
def add(ago, app, chat, text, sender=None, gone=None):
    at = now - int(ago * MIN)
    r = dict(key=f'0|{app[0]}|{chat}', package=app[0], app=app[1], title=chat, text=text, category='msg', chat=chat, postedAt=at,
             messageAt=at, removedAt=at + MIN, removedBy='dismissed', state='shown')
    if sender: r['sender'] = sender
    if gone: r.update(gone=gone, goneAt=at + 2 * MIN)
    rows.append(r)
add(1510, WA, 'Bilal', 'Did you book the tickets?')
add(64, WA, 'Bilal', 'Actually can we meet at 5 instead?', gone='deleted')
add(58, WA, 'Bilal', 'Never mind, 6 is fine')
add(41, WA, 'Family Group', 'Dinner is at 8, everyone is coming', 'Ammi')
add(38, WA, 'Family Group', 'I passed my driving test!!', 'Sara', 'deleted')
add(36, WA, 'Family Group', 'I will bring dessert', 'Sara')
add(75, WA, 'Hamza', 'The price is 45,000', gone='edited')
add(74, WA, 'Hamza', 'The price is 52,000')
add(130, SMS, 'Dr. Asif Clinic', 'Your appointment is confirmed for Friday at 4:30 PM.')
add(260, WA, 'Work', 'The meeting moved to Monday', 'Usman')
add(1480, WA, 'Zain', 'Happy birthday! 🎉')
print(json.dumps({'format': 'notivault-backup', 'version': 1, 'appVersion': '2.0.0', 'exportedAt': now, 'notifications': rows,
                  'settings': {'rules': [], 'codes': True, 'includeOngoing': False, 'retentionDays': 30}}))
PY
adb push /tmp/notivault-backup.json /sdcard/Download/notivault-backup.json >/dev/null
adb shell content call --uri content://media --method scan_volume --arg external_primary >/dev/null 2>&1 || true

open_app
tap "Settings"; bring "Restore from a backup"
tap "Restore from a backup"; sleep 4
if [ -z "$(find_it notivault-backup.json)" ]; then tap "Show roots"; tap "Downloads"; sleep 3; fi
tap "notivault-backup.json"
tap "Restore"; sleep 4
tap "OK"
adb shell input keyevent KEYCODE_HOME

# Two simple landscapes to stand in for photos.
python3 - <<'PY'
import math, struct, zlib
def png(path, sky, sun, hills, w=720, h=720):
    rows = bytearray()
    for y in range(h):
        rows.append(0)
        for x in range(w):
            c = tuple(int(a + (b - a) * y / h) for a, b in zip(*sky))
            if (x - sun[0]) ** 2 + (y - sun[1]) ** 2 < 70 ** 2: c = (255, 236, 190)
            for base, size, wave, rgb in hills:
                if y > base + size * math.sin(x / wave): c = rgb
            rows += bytes(c)
    chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(bytes(rows))) + chunk(b'IEND', b''))
png('/tmp/photo1.png', ((250, 170, 110), (250, 220, 180)), (500, 230), [(400, 50, 130, (150, 110, 130)), (500, 40, 90, (90, 80, 110)), (600, 25, 160, (50, 55, 80))])
png('/tmp/photo2.png', ((110, 180, 230), (210, 235, 245)), (190, 170), [(420, 60, 170, (120, 170, 130)), (520, 35, 100, (80, 140, 100)), (620, 20, 60, (50, 105, 80))])
PY
MEDIA=/sdcard/Android/media/com.whatsapp/WhatsApp/Media
VOICE="WhatsApp Voice Notes/$(adb shell date +%Y%V | tr -d '\r')"
DAY=$(adb shell date +%Y%m%d | tr -d '\r')
S=$(( $(adb shell date +%s | tr -d '\r') - CHAT_T0 ))
chat_show "Sara" 0 "$S|Sara|📷 Photo"; sleep 2
adb push /tmp/photo1.png "$MEDIA/WhatsApp Images/IMG-$DAY-WA0004.jpg"; sleep 10
chat_show "Hina" 0 "$((S + 10))|Hina|🎤 Voice message (0:05)"; sleep 2
chat_save "$VOICE/PTT-$DAY-WA0005.opus" voice5.opus; sleep 10
chat_show "Bilal" 0 "$((S + 25))|Bilal|🎤 Voice message (0:12)"; sleep 2
chat_save "$VOICE/PTT-$DAY-WA0006.opus" voice12.opus; sleep 10
chat_show "Bilal" 0 "$((S + 25))|Bilal|🚫 This message was deleted"
chat_delete "$VOICE/PTT-$DAY-WA0006.opus"; sleep 8

open_app; snap chats
tap "Bilal"; sleep 3; tap "Play voice note"; snap chat
adb shell input keyevent KEYCODE_BACK; sleep 2
tap "Deleted"; sleep 3; snap deleted
tap "Files"; sleep 3; snap files
tap "Photos"; sleep 3; snap photos
tap "Settings"; sleep 3; snap settings
tap "Apps to save"; sleep 4; snap apps
adb shell input keyevent KEYCODE_BACK; sleep 2
page limits; snap limits
adb shell cmd uimode night yes; sleep 2
open_app; snap chats-dark
tap "Bilal"; sleep 3; snap chat-dark
adb shell input keyevent KEYCODE_BACK; sleep 2
tap "Deleted"; sleep 3; snap deleted-dark
tap "Settings"; sleep 3; tap "Apps to save"; sleep 4; snap apps-dark
adb logcat -d | grep -E "FATAL EXCEPTION|ReactNativeJS.*Error" | head -20 || true
ls -la "$OUT"
