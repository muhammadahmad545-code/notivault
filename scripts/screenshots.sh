#!/bin/bash
# README screenshots: the normal app on an emulator, showing made-up notifications restored from a
# backup file. Usage: screenshots.sh <apk>
set -eu
PKG=dev.basalt.pulse; OUT=$PWD/screenshots
mkdir -p "$OUT"
adb wait-for-device
# Let the emulator settle, and never let a "not responding" pop-up cover a picture.
adb shell settings put global hide_error_dialogs 1
adb shell cmd alarm set-timezone Asia/Karachi || true
sleep 30
adb install -r -g "$1"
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

open_app
tap "Skip"
# The emulator's own system notifications are not part of the picture.
tap "Settings"; bring "Delete all history"; tap "Delete all history"; tap "Delete all"; sleep 3

python3 - > /tmp/notivault-backup.json <<'PY'
import json, random, time
random.seed(7)
now = int(time.time() * 1000); MIN = 60_000; DAY = 1440 * MIN
WA, SMS, HBL, EP = ('com.whatsapp', 'WhatsApp'), ('com.google.android.apps.messaging', 'Messages'), ('com.hbl.android.hblmobilebanking', 'HBL Mobile'), ('pk.com.telenor.phoenix', 'Easypaisa')
DZ, CAL, GM, IG = ('com.daraz.android', 'Daraz'), ('com.google.android.calendar', 'Calendar'), ('com.google.android.gm', 'Gmail'), ('com.instagram.android', 'Instagram')
rows = []
def add(ago, app, key, title, text, state='shown', rule=None, code=None, by='dismissed', star=False):
    at = now - int(ago * MIN)
    r = dict(key=f'0|{app[0]}|{key}', package=app[0], app=app[1], title=title, text=text, postedAt=at, removedAt=at + MIN, removedBy='pulse' if state != 'shown' else by, state=state)
    if rule: r['ruleName'] = rule
    if code: r['code'] = code
    if star: r['starred'] = True
    rows.append(r)
add(2, WA, 'fam', 'Family Group', 'Ammi: Dinner is at 8, everyone is coming')
add(9, WA, 'fam', 'Family Group', 'Sara: I will bring dessert')
add(6, SMS, 'otp', 'HBL', 'Your one-time code is 482913. Do not share it with anyone.', code='482913')
add(21, DZ, 'd1', '12.12 Mega Sale', 'Up to 70% off on electronics, today only', 'muted', 'Quiet sales and offers')
add(34, WA, 'bilal', 'Bilal', 'This message was deleted', by='app')
add(35, WA, 'bilal', 'Bilal', 'Actually can we meet at 5 instead?', by='app')
add(52, HBL, 'h1', 'HBL', 'PKR 3,450.00 debited from your A/C **1234 at IMTIAZ SUPER MARKET.')
add(75, GM, 'g1', 'Flight confirmation', 'Lahore to Islamabad, Friday 9:40. Your boarding pass is attached.', star=True)
add(96, IG, 'i1', 'Instagram', 'zain.k and 12 others liked your photo', 'digest', 'Digest social likes')
add(130, CAL, 'c1', 'Design review', 'Today, 4:00 – 4:45 PM')
for i, (app, text) in enumerate([
    (EP, 'You have received Rs 12,000 from Sara Khan in your Easypaisa account.'),
    (HBL, 'PKR 2,180.00 debited from your A/C **1234 at PSO DHA PHASE 5.'),
    (EP, 'You have sent Rs 1,500 to Hamza Ali via Raast.'),
    (HBL, 'PKR 95,000.00 credited to your A/C **1234. Salary.'),
    (HBL, 'PKR 6,720.00 debited from your A/C **1234 at LESCO.'),
    (HBL, 'PKR 1,299.00 debited from your A/C **1234 at FOODPANDA.')]):
    add(1440 * (i + 1) * 0.9 + 200, app, f'm{i}', app[1], text)
CHAT = ['On my way', 'Call me when you are free', 'See you tomorrow', 'Thanks!', 'Sent you the file', 'Happy birthday!']
for d in range(1, 7):
    for n in range(random.randint(14, 30)):
        app, w = random.choice([(WA, 's'), (WA, 's'), (WA, 's'), (GM, 's'), (DZ, 'm'), (IG, 'd'), (SMS, 's')])
        hour = random.choice([9, 11, 12, 13, 17, 18, 19, 20, 20, 21, 21, 22])
        ago = d * 1440 + (20 - hour) * 60 + random.randint(0, 59)
        if w == 'm': add(ago, app, f'x{d}{n}', 'Daraz', 'New deals picked for you', 'muted', 'Quiet sales and offers')
        elif w == 'd': add(ago, app, f'x{d}{n}', 'Instagram', 'Someone liked your story', 'digest', 'Digest social likes')
        else: add(ago, app, f'x{d}{n}', random.choice(['Ali', 'Hina', 'Usman', 'Work']), random.choice(CHAT))
rule = lambda i, n, a, **x: dict(dict(id=i, name=n, enabled=True, apps=[], keywords=[], action=a), **x)
rules = [
    rule('r1', 'Urgent always gets through', 'alert', keywords=['urgent', 'emergency', 'call me']),
    rule('r2', 'Quiet Cousins Group at night', 'mute', apps=[WA[0]], **{'from': ['Cousins Group'], 'hours': {'start': 1320, 'end': 420}}),
    rule('r3', 'Quiet sales and offers', 'mute', keywords=['sale', 'offer', 'deal', 'discount'], **{'except': ['order', 'delivered']}),
    rule('r4', 'Digest social likes', 'digest', keywords=['liked your', 'started following']),
]
print(json.dumps({'format': 'notivault-backup', 'version': 1, 'appVersion': '1.7.1', 'exportedAt': now, 'notifications': rows,
                  'settings': {'rules': rules, 'digestTimes': [480, 780, 1200], 'codes': True, 'includeOngoing': False, 'retentionDays': 30, 'quietHours': {'enabled': False, 'start': 1320, 'end': 420}}}))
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

page() { adb shell am start -W -a android.intent.action.VIEW -d "pulse://$1" $PKG >/dev/null; sleep 5; }
open_app; snap inbox
tap "Digest"; sleep 3; snap digest
tap "Insights"; sleep 3; snap insights
page money; snap money
page rules; snap rules
adb shell cmd uimode night yes; sleep 2
open_app; snap inbox-dark
tap "Insights"; sleep 3; snap insights-dark
adb logcat -d | grep -E "FATAL EXCEPTION|ReactNativeJS.*Error" | head -20 || true
ls -la "$OUT"
