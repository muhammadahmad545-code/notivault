# Notivault end-to-end, main part: connect the media folder through Android's own screen, then check that
# deleted messages, voice notes and photos stay, that files are matched to the right person, that a backup
# from an old version restores, and that updating from 1.7.1 keeps everything.
# A small test chat app (scripts/fakechat) plays WhatsApp. Sourced by smoke.sh.
adb install -r -g /tmp/fakechat.apk || fail "the test chat app installs"
source scripts/chat.sh
LISTENER=$PKG/expo.modules.pulselistener.PulseListenerService
ROOT=/sdcard/Android/media/com.whatsapp/WhatsApp/Media
VOICE="WhatsApp Voice Notes/$(adb shell date +%Y%V | tr -d '\r')"
open_app() { adb shell am force-stop $PKG; sleep 1; adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 6; }
tap_alert() { tap_text "$1" || tap_text "$(echo "$1" | tr '[:lower:]' '[:upper:]')"; }
has_desc() { dump; grep -q "content-desc=\"[^\"]*$1" /tmp/ui.xml; }
expect_desc() { for i in $(seq 1 "${2:-6}"); do has_desc "$1" && { pass "$3"; return 0; }; sleep 2; done; fail "$3 (did not find '$1')"; shot "fail-$(echo "$3" | tr -c 'a-zA-Z0-9' '-' | cut -c1-40)"; return 1; }
shade() { adb shell dumpsys notification --noredact; }
# The setup has a button bar at the bottom, so scroll by dragging the middle of the screen.
reach() { for i in $(seq 1 8); do has_text "$1" && return 0; adb shell input swipe 160 380 160 180 300; sleep 1; done; return 1; }

adb shell cmd notification allow_listener $LISTENER
chat_do '{"mkdirs":true}'
adb shell ls "$ROOT"
sleep 3

# ---- setup ----
open_app
tap_text "Settings"; sleep 3
for i in $(seq 1 14); do has_text "Show the setup again" && break; adb shell input swipe 160 500 160 150 300; sleep 1; done
tap_text "Show the setup again"; sleep 3
expect "See messages after they are deleted" 10 "the setup opens with the benefit"
shot msg-setup-1
tap_text "Next"; sleep 2
expect "Messages are being saved" 10 "the setup sees that notification access is on"
tap_text "Next"; sleep 2
expect "Save voice notes and photos" 10 "the setup explains the folder"
reach "Connect WhatsApp"; shot msg-setup-3
tap_text "Connect WhatsApp"; sleep 6
shot msg-folder-screen
tap_alert "Use this folder"; sleep 3
shot msg-folder-allow
tap_alert "Allow"; sleep 5
expect "WhatsApp is connected" 15 "Android's folder screen connects WhatsApp's media folder"
shot msg-setup-connected
tap_text "Next"; sleep 2; tap_text "Next"; sleep 2
expect "What it cannot do" 5 "the setup says what cannot be saved"
tap_text "Start"; sleep 3
expect "Chats" 10 "the setup ends on the chats"
adb shell input keyevent KEYCODE_HOME; sleep 1

# ---- a deleted message, in a group ----
chat_show "Family" 1 "1|Ali|Dinner is at eight" "2|Sara|I got the job"
sleep 4
chat_show "Family" 1 "1|Ali|Dinner is at eight" "2|Sara|🚫 This message was deleted"
sleep 4
if shade | grep -q "Sara deleted a message in Family"; then pass "Notivault says who deleted a message"; else fail "Notivault says who deleted a message"; fi
if shade | grep -A40 "pkg=$PKG" | grep -q "I got the job"; then fail "the alert does not repeat the message"; else pass "the alert does not repeat the message"; fi
chat_show "Family" 1 "1|Ali|Dinner is at eight" "2|Sara|🚫 This message was deleted" "3|Ali|What was that?"
# An app that removes the message without a notice, and an edited message.
chat_show "Omar" 0 "10|Omar|Lend me five thousand" "11|Omar|Call me"
sleep 3
chat_show "Omar" 0 "11|Omar|Call me at nine"
sleep 4

# ---- a voice note, played after it is deleted ----
chat_show "Bilal" 0 "20|Bilal|🎤 Voice message (0:12)"
chat_save "$VOICE/PTT-20260101-WA0001.opus" voice12.opus
# One with no notification, as from a chat that is open or muted.
sleep 12
chat_save "$VOICE/PTT-20260101-WA0002.opus" voice5.opus
sleep 8
open_app
tap_text "Files"; sleep 4
expect "Bilal" 10 "a voice note is saved and matched to its sender"
expect "Sender not known" 5 "a voice note without a notification is saved too"
shot msg-files-voice
chat_show "Bilal" 0 "20|Bilal|🚫 This message was deleted"
chat_delete "$VOICE/PTT-20260101-WA0001.opus"
chat_delete "$VOICE/PTT-20260101-WA0002.opus"
sleep 6
if adb shell ls "\"$ROOT/$VOICE\"" 2>/dev/null | grep -q opus; then fail "the originals are really gone"; else pass "the originals are really gone"; fi
open_app
tap_text "Deleted"; sleep 4
scroll_to "Voice message (0:12)" >/dev/null
expect "Voice message (0:12)" 10 "the deleted voice note is in Deleted"
shot msg-deleted-voice
scroll_top
expect "I got the job" 5 "the deleted group message can be read"
scroll_top
expect "Lend me five thousand" 5 "a message taken out without a notice is found"
scroll_top
expect "Gone from WhatsApp. Sender not known" 5 "a deleted voice note nobody announced is found"
scroll_top
expect "Before it was edited" 5 "an edited message keeps its first wording"
expect_not "What was that?" 1 "messages that were not deleted are not listed"
scroll_top; shot msg-deleted

tap_text "Chats"; sleep 3; scroll_top
shot msg-chats
expect "1 deleted" 5 "the chat list counts deleted messages"
scroll_to "Bilal" >/dev/null; tap_text "Bilal"; sleep 4
expect "Deleted by sender" 10 "the chat shows the deleted voice note"
# The screen can only be read once it stops moving, which is after the voice note has ended. So ask Android
# whether the app is playing sound at this moment, then check that it played through to the end.
playing() { adb shell dumpsys audio | grep "u/pid:$APP_UID/" | grep -q "state:started"; }
APP_UID=$(adb shell pm list packages -U $PKG | grep -oE 'uid:[0-9]+' | head -1 | cut -d: -f2)
if playing; then fail "nothing plays before the button is tapped"; else pass "nothing plays before the button is tapped"; fi
if tap_text "Play voice note"; then
  sleep 3
  if playing; then pass "Android plays the deleted voice note"; else fail "Android plays the deleted voice note"; adb shell dumpsys audio | grep "u/pid:" | tail -5; fi
  sleep 11
  expect "0:12 / 0:12" 5 "the deleted voice note plays to its end, 12 seconds"
  if playing; then fail "the sound stops at the end"; else pass "the sound stops at the end"; fi
else
  fail "the deleted voice note has a play button"
fi
shot msg-playing
adb shell input keyevent KEYCODE_BACK; sleep 2

# ---- photos: a small one from the notification, then the real file takes its place ----
adb shell input keyevent KEYCODE_HOME
chat_show "Hina" 0 "60|Hina|📷 Photo|small.png"
sleep 5
open_app
expect "Hina" 5 "the photo's chat is listed"; tap_text "Hina"; sleep 4
expect_desc "Open photo" 6 "a photo in the notification is saved without its file"
adb shell input keyevent KEYCODE_BACK; sleep 1
chat_save "WhatsApp Images/IMG-20260101-WA0001.jpg" large.png
chat_save "WhatsApp Images/Sent/IMG-20260101-WA0002.jpg" large.png
sleep 8
tap_text "Files"; sleep 3; tap_text "Photos"; sleep 4
expect "Probably Hina" 10 "a photo is matched by time, and says so"
shot msg-files-photo
expect_not "Sender not known" 1 "the user's own sent photo is not saved"
expect_desc "Open photo" 3 "the photo can be opened" && { tap_text "Open photo"; sleep 3; expect_desc "Saved photo" 4 "the photo opens full screen"; shot msg-photo; adb shell input keyevent KEYCODE_BACK; sleep 1; }

# ---- it keeps saving after the app was closed and after a new weekly folder appears ----
adb shell am kill $PKG; adb shell input keyevent KEYCODE_HOME; sleep 2
chat_show "Zara" 0 "90|Zara|🎤 Voice message (0:05)"
chat_save "WhatsApp Voice Notes/209901/PTT-20260101-WA0009.opus" voice5.opus
sleep 10
open_app
tap_text "Files"; sleep 4; scroll_top
expect "Zara" 10 "a voice note in a new weekly folder is saved with the app closed"

# ---- settings ----
tap_text "Settings"; sleep 3
expect "Connected: new files are saved" 5 "Settings shows the folder is connected"
shot msg-settings
if adb logcat -d | grep -q "FATAL EXCEPTION"; then fail "nothing crashed so far"; else pass "nothing crashed so far"; fi

# ---- a backup made by 1.7.1 still restores ----
python3 - > /tmp/old-backup.json <<'PY'
import json, time
now = int(time.time() * 1000)
note = lambda key, title, text, **x: dict(dict(key=key, package='com.old.chat', app='Old Chat', title=title, text=text, category='msg', postedAt=now - 7_200_000, removedAt=now, removedBy='app', state='shown'), **x)
print(json.dumps({'format': 'notivault-backup', 'version': 1, 'appVersion': '1.7.1', 'exportedAt': now,
  'notifications': [note('k1', 'Old Friend', 'From the old phone'), note('k2', 'Old Group (3 messages)', 'Held for a digest', state='digest', ruleName='Quiet hours')],
  'settings': {'rules': [dict(id='r1', name='Old digest rule', enabled=True, apps=[], keywords=['liked'], action='digest')], 'digestTimes': [480], 'codes': True, 'includeOngoing': False, 'retentionDays': 30, 'quietHours': {'enabled': True, 'start': 0, 'end': 1439}}}))
PY
adb push /tmp/old-backup.json /sdcard/Download/old-backup.json >/dev/null
adb shell content call --uri content://media --method scan_volume --arg external_primary >/dev/null 2>&1
for i in $(seq 1 12); do has_text "Restore from a backup" && break; adb shell input swipe 160 500 160 200 300; sleep 1; done
tap_text "Restore from a backup"; sleep 5
if ! has_text "old-backup.json"; then tap_text "Show roots" && sleep 2; tap_text "Downloads" || tap_text "Download"; sleep 3; fi
tap_text "old-backup.json"; sleep 5
expect "Restore this backup?" 10 "a 1.7.1 backup opens"
tap_alert "Restore"; sleep 3
expect "2 notifications added, 1 rule added" 10 "a 1.7.1 backup restores"
tap_alert "OK"; sleep 1
tap_text "Chats"; sleep 3
expect "Old Friend" 10 "restored messages become chats"
expect "Old Group" 5 "a message count is not part of a restored chat's name"

# ---- updating from 1.7.1 ----
OLD=https://github.com/muhammadahmad545-code/notivault/releases/download/v1.7.1/notivault-1.7.1-x86_64.apk
if curl -sfL --retry 3 -o /tmp/old.apk "$OLD"; then
  adb uninstall $PKG >/dev/null
  adb install -g /tmp/old.apk >/dev/null
  adb shell cmd notification allow_listener $LISTENER; sleep 4
  chat_show "Upgrade Friend" 0 "200|Upgrade Friend|Saved by the old version"
  sleep 5
  adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 8
  tap_text "Skip"; sleep 4
  expect "Saved by the old version" 10 "1.7.1 saved a message"
  if adb install -r -g "$APK" | grep -q Success; then
    sleep 3; open_app
    expect "See messages after they are deleted" 15 "the update shows the new setup once"
    reach "New in this version" && pass "it says what changed" || fail "it says what changed"
    shot msg-updated
    tap_text "Skip"; sleep 4
    expect "Upgrade Friend" 10 "messages saved by 1.7.1 are now a chat"
    tap_text "Upgrade Friend"; sleep 4
    expect "Saved by the old version" 5 "and can still be read"
  else
    echo "::warning title=Update test skipped::This build is not signed with the release key, so it cannot update 1.7.1."
  fi
else
  echo "::warning title=Update test skipped::Could not download 1.7.1."
fi
