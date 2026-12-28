# Notivault end-to-end, any app: alerts with nothing to read are kept apart, a notification opens the app it
# came from, the user chooses which apps are saved, and any folder can be connected.
# Sourced by smoke.sh. The test chat app (scripts/fakechat) sends the notifications.
adb install -r -g /tmp/fakechat.apk || fail "the test chat app installs"
source scripts/chat.sh
plain() { chat_do "$(python3 -c 'import json,sys; a=sys.argv; print(json.dumps(dict(title=a[1], plain=a[2], **({"big": a[3]} if len(a) > 3 else {}))))' "$@")"; }
tap_alert() { tap_text "$1" || tap_text "$(echo "$1" | tr '[:lower:]' '[:upper:]')"; }
focus() { adb shell dumpsys window | grep mCurrentFocus; }
opened_settings() { for i in 1 2 3 4 5; do focus | grep -q "com.android.settings" && return 0; sleep 2; done; focus; return 1; }
adb shell cmd notification allow_listener $PKG/expo.modules.pulselistener.PulseListenerService
sleep 4

# ---- alerts with nothing to read ----
plain "Test Social" "Ali is typing…"
plain "Test Social" "Ali sent you a Snap"
plain "Test Work" "Rabia commented on DP-2345" "Please check the login page"
plain "Test Work" "Omar commented on DP-9"
sleep 5
fresh_app
tap_text "All"; sleep 4
expect "Please check the login page" 10 "a comment is saved when the app puts it in the notification"
expect "Rabia commented on DP-2345" 3 "with who commented, and where"
scroll_top
expect "Alerts with nothing to read" 5 "empty alerts are counted in one line"
expect_not "sent you a Snap" 1 "they do not sit between real messages"
expect_not "is typing" 1 "typing is not saved"
shot apps-all
tap_text "Alerts with nothing to read"; sleep 4
expect "Ali sent you a Snap" 10 "the empty alerts have their own list"
expect "Omar commented on DP-9" 3 "a comment without its text is one of them"
expect_not "is typing" 1 "typing is not in that list either"
shot apps-alerts

# ---- opening the app a notification came from ----
tap_text "Ali sent you a Snap"
if opened_settings; then pass "one tap opens what the notification itself opens"; else fail "one tap opens what the notification itself opens"; fi
shot apps-opened
adb shell am force-stop com.android.settings
fresh_app
tap_text "All"; sleep 3
scroll_to "Please check the login page" >/dev/null; tap_text "Test Work"; sleep 4
expect "Open in Test Chat" 10 "a saved notification offers to open its app"
shot apps-detail
tap_text "Open in Test Chat"; sleep 4
# After a restart of the app Android no longer knows the exact screen: then the app itself opens.
if focus | grep -qE "com.android.settings|com.whatsapp"; then pass "it opens the app"; else fail "it opens the app"; focus; fi

# ---- choosing apps ----
fresh_app
tap_text "Settings"; sleep 3
expect "All apps" 5 "every app is saved to begin with"
tap_text "Apps to save"; sleep 5
expect "Test Chat" 15 "the apps on the phone are listed"
shot apps-choose
tap_text "Save Test Chat"; sleep 2
plain "Test Work" "You should not find this"
sleep 4
fresh_app
tap_text "All"; sleep 4
expect_not "You should not find this" 2 "an app that is switched off is not saved"
expect "Please check the login page" 5 "what was saved before stays"
fresh_app
tap_text "Settings"; sleep 3
expect "All apps except 1" 5 "Settings says one app is off"
tap_text "Apps to save"; sleep 5
tap_text "Only apps I choose"; sleep 2
expect "Only the apps you switch on are saved" 5 "the user can choose apps one by one"
expect "Test Chat" 10 "the list is still there"
tap_text "Save Test Chat"; sleep 2
shot apps-chosen
adb shell "cmd notification post -t 'Not chosen' other1 'From an app that was not chosen'" >/dev/null
plain "Test Work" "The meeting is at three"
sleep 4
fresh_app
tap_text "All"; sleep 4
expect "The meeting is at three" 10 "a chosen app is saved"
expect_not "From an app that was not chosen" 2 "an app that was not chosen is not"

# ---- a folder of any other app ----
adb shell mkdir -p /sdcard/Pictures/Telegram
fresh_app
tap_text "Settings"; sleep 3
scroll_to "Add a folder from another app" >/dev/null
tap_text "Add a folder from another app"; sleep 6
shot apps-folder-screen
if ! has_text "Telegram"; then tap_text "Show roots"; sleep 2; tap_text "Pictures"; sleep 3; fi
tap_text "Telegram"; sleep 3
tap_alert "Use this folder"; sleep 3
tap_alert "Allow"; sleep 5
expect "Connected: new files are saved" 10 "any folder can be connected"
shot apps-folder
python3 - <<'PY'
import struct, zlib
rows = b''.join(b'\0' + bytes((200, 120, 60)) * 300 for _ in range(300))
chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
open('/tmp/folder.png', 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 300, 300, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b''))
PY
adb push /tmp/folder.png /sdcard/Pictures/Telegram/IMG_1.png >/dev/null
adb shell touch /sdcard/Pictures/Telegram/IMG_1.png
sleep 10
fresh_app
tap_text "Files"; sleep 3; tap_text "Photos"; sleep 4
dump; if grep -q 'content-desc="Open photo"' /tmp/ui.xml; then pass "a new photo in that folder is saved"; else fail "a new photo in that folder is saved"; fi
shot apps-folder-photo
adb shell rm /sdcard/Pictures/Telegram/IMG_1.png; sleep 6
fresh_app
tap_text "Deleted"; sleep 4
expect "No longer in its folder" 10 "the photo stays after it is deleted from the folder"
shot apps-folder-deleted
