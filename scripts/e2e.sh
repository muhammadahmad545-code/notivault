# Notivault end-to-end, everyday part: capture, codes, search, quiet rules, money, reminders, backup,
# appearance and updates. Deleted messages and saved files are in e2e-messages.sh.
# Sourced by smoke.sh (helpers come from there).

adb shell cmd notification allow_listener dev.basalt.pulse/expo.modules.pulselistener.PulseListenerService
sleep 5
adb shell "cmd notification post -t 'HBL Bank' otp1 'Your OTP for login is 482913. Do not share it.'" >/dev/null
adb shell "cmd notification post -t 'Ali' chat1 'Lunch at 2 tomorrow?'" >/dev/null
sleep 6

# Return to the inbox and check both arrived, with the code recognised.
adb shell monkey -p dev.basalt.pulse -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 6
tap_text "All"; sleep 3
expect "HBL Bank" 20 "notification captured in the inbox"
expect "Lunch at 2 tomorrow" 10 "second notification captured"
expect "482913" 10 "one-time code detected on the notification"
if adb shell dumpsys notification --noredact | grep -q "Code 482913"; then pass "copy-code notification posted"; else fail "copy-code notification posted"; fi
shot e2e-inbox

# Search narrows the list.
tap_text "Search every notification"; sleep 1
type_text "lunch"; sleep 4
expect "Lunch at 2 tomorrow" 10 "search finds the matching notification"
expect_not "HBL Bank" 2 "search hides non-matching notifications"
shot e2e-search
adb shell input keyevent KEYCODE_BACK; sleep 1
tap_text "Clear search"; sleep 2

# Add the "Quiet sales and offers" template, then post a sale: it must leave the shade.
tap_text "Settings"; sleep 3
scroll_to "Quiet and important" >/dev/null
tap_text "Quiet and important"; sleep 3
expect "Quiet sales and offers" 10 "rules screen shows templates"
tap_text "Quiet sales and offers"; sleep 3
adb shell "cmd notification post -t 'Daraz' sale1 'Mega sale today: 50% off everything'" >/dev/null
sleep 6
if adb shell dumpsys notification --noredact | grep -q "Mega sale today"; then fail "quiet rule removes the sale from the shade"; else pass "quiet rule removes the sale from the shade"; fi
adb shell input keyevent KEYCODE_BACK; sleep 2
tap_text "All"; sleep 4
expect "Mega sale today" 10 "quieted notification is still kept in Notivault"
tap_text "Quieted"; sleep 4
expect "Mega sale today" 10 "the Quieted filter shows it"
expect_not "HBL Bank" 2 "the Quieted filter hides normal notifications"
shot e2e-quieted

# The app is called Notivault everywhere a user can see.
tap_text "Settings"; sleep 3
expect "Notivault" 10 "Settings uses the new name"

# Money: bank and wallet alerts are read into spending and income.
adb shell "cmd notification post -t 'Meezan Bank' bank1 'PKR 1,500.00 debited from your A/C **1234 on 23-Nov at DARAZ ONLINE.'" >/dev/null
adb shell "cmd notification post -t 'Easypaisa' bank2 'You have received Rs 2,000 from Sara Khan in your Easypaisa account.'" >/dev/null
sleep 6
# Start fresh so the tab bar is showing (earlier steps can leave a detail page open).
adb shell am force-stop dev.basalt.pulse; sleep 1
adb shell monkey -p dev.basalt.pulse -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 6
tap_text "Settings"; sleep 3
scroll_to "Money" >/dev/null
tap_text "Money"; sleep 5
expect "Rs 1,500" 15 "money screen totals what was spent"
expect "Rs 2,000" 5 "money screen totals what was received"
expect "DARAZ ONLINE" 5 "the merchant is read from the alert"
expect "Sara Khan" 5 "the sender is read from the alert"
shot e2e-money
tap_text "Export as CSV"; sleep 5
if adb shell dumpsys window | grep -E "mCurrentFocus|mFocusedApp" | grep -qiE "chooser|resolver|intentresolver"; then pass "money CSV reached the share sheet"; else fail "money CSV reached the share sheet"; fi
shot e2e-money-share
adb shell input keyevent KEYCODE_BACK; sleep 2
adb shell input keyevent KEYCODE_BACK; sleep 2

# The Copy-code tile copies the newest code without opening the app.
TILE=dev.basalt.pulse/expo.modules.pulselistener.CodeTileService
adb shell "cmd notification post -t 'Bank' otp2 'Your verification code is 556677'" >/dev/null
sleep 4
adb shell cmd statusbar add-tile $TILE >/dev/null 2>&1; sleep 3
adb logcat -c
# Android ignores taps on a tile it has not loaded yet, and it loads one when the panel opens, so open
# the panel first, as a person would.
adb shell cmd statusbar expand-settings >/dev/null 2>&1; sleep 4
adb shell cmd statusbar click-tile $TILE >/dev/null 2>&1; sleep 3
adb shell cmd statusbar collapse >/dev/null 2>&1; sleep 1
if adb logcat -d | grep -q "FATAL EXCEPTION"; then fail "Copy-code tile runs without crashing"; else pass "Copy-code tile runs without crashing"; fi
# Paste into the search box: the code must be on the clipboard.
adb shell am force-stop dev.basalt.pulse; sleep 1
adb shell monkey -p dev.basalt.pulse -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 6
tap_text "All"; sleep 2; scroll_top
tap_text "Search every notification"; sleep 1
adb shell input keyevent 279; sleep 3; dump
if grep -oE '<node [^>]*EditText[^>]*>' /tmp/ui.xml | grep -q 'text="556677"'; then pass "the tile copied the newest code"; else fail "the tile copied the newest code"; shot fail-tile-copy; fi
adb shell input keyevent KEYCODE_BACK; sleep 1
tap_text "Clear search"; sleep 2

# 1.7.1: rules match whole words, so a person called Saleem is not a sale; and every message of a chat
# that arrives in one update is kept, once.
adb shell "cmd notification post -t 'Saleem' saleem1 'Salaam, kal milte hain'" >/dev/null
adb shell "cmd notification post -S messaging --conversation 'Cricket Club' --message 'Bilal:Match starts at four' --message 'Usman:Bring the new ball' club1 'club'" >/dev/null
sleep 3
adb shell "cmd notification post -S messaging --conversation 'Cricket Club' --message 'Bilal:Match starts at four' --message 'Usman:Bring the new ball' --message 'Bilal:Ground two please' club1 'club'" >/dev/null
sleep 5
if adb shell dumpsys notification --noredact | grep -q "kal milte hain"; then pass "a message from Saleem is not taken for a sale"; else fail "a message from Saleem is not taken for a sale"; fi
# The inbox is newest first and expect only scrolls down, so start from the top for every message.
scroll_top
expect "Match starts at four" 10 "the first chat message of one update is kept"
scroll_top
expect "Bring the new ball" 5 "the second chat message of one update is kept"
scroll_top
expect "Ground two please" 5 "the next chat message is kept"
scroll_top
tap_text "Chats"; sleep 3; scroll_top
tap_text "Cricket Club, Shell" || tap_text "Cricket Club"; sleep 4
dump
if [ "$(grep -o 'text="Match starts at four"' /tmp/ui.xml | wc -l)" = 1 ]; then pass "each chat message is stored once"; else fail "each chat message is stored once"; fi
shot e2e-chat-messages

# 1.7: quiet one conversation from its notification, and remind me at a time I pick.
adb shell "cmd notification post -t 'Promo Group' promo1 'Weekend deals inside'" >/dev/null
sleep 5
adb shell am force-stop dev.basalt.pulse; sleep 1
adb shell monkey -p dev.basalt.pulse -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 6
tap_text "All"; sleep 3
scroll_top
tap_text "Promo Group"; sleep 4
expect "Remind me" 10 "the notification opens"
tap_text "Remind me"; sleep 2
expect "Or pick a time" 5 "Remind me offers any time, not only fixed choices"
shot e2e-remind-pick
tap_text "In 1 hour"; sleep 3
expect "Reminder set for" 10 "a reminder that is set is shown"
tap_text "Cancel reminder"; sleep 2
expect_not "Reminder set for" 2 "a reminder can be cancelled"
scroll_to "Quiet “Promo Group”" >/dev/null
tap_text "Quiet “Promo Group”"; sleep 3
expect "Stop quieting “Promo Group”" 10 "one tap quiets a conversation"
shot e2e-quiet-conversation
adb shell "cmd notification post -t 'Promo Group' promo2 'Party starts at nine'" >/dev/null
adb shell "cmd notification post -t 'Hamza' chat9 'Are you coming tonight?'" >/dev/null
sleep 6
if adb shell dumpsys notification --noredact | grep -q "Party starts at nine"; then fail "the quieted conversation leaves the shade"; else pass "the quieted conversation leaves the shade"; fi
if adb shell dumpsys notification --noredact | grep -q "Are you coming tonight"; then pass "other chats from the same app still come through"; else fail "other chats from the same app still come through"; fi
adb shell input keyevent KEYCODE_BACK; sleep 1

# Backup and restore: save a password-protected backup with Android's "Save to" screen, wipe the
# history, then restore it from the file picker (wrong password first) and check it all came back.
tap_alert() { tap_text "$1" || tap_text "$(echo "$1" | tr '[:lower:]' '[:upper:]')"; }
adb shell "find /sdcard/Download -name 'notivault-backup-*' -delete" >/dev/null 2>&1
adb shell am force-stop dev.basalt.pulse; sleep 1
adb shell monkey -p dev.basalt.pulse -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 6
tap_text "Settings"; sleep 3
scroll_to "Back up to a file" >/dev/null
tap_text "Back up to a file"; sleep 2
expect "Protect this backup?" 10 "backup asks about a password"
tap_text "Password"; sleep 1; type_text "secret123"; sleep 1
tap_text "Repeat password"; sleep 1; type_text "secret123"; sleep 1
hide_keyboard() { adb shell dumpsys input_method | grep -q "mInputShown=true" && adb shell input keyevent KEYCODE_BACK; sleep 1; }
hide_keyboard
tap_text "Save with password"; sleep 5
shot e2e-backup-save-screen
tap_alert "Save"; sleep 2
expect "are in the file" 15 "backup saved through Android's Save screen"
tap_alert "OK"; sleep 1
BACKUP=$(adb shell "find /sdcard/Download -name 'notivault-backup-*.json'" 2>/dev/null | tr -d '\r' | head -1)
if [ -n "$BACKUP" ]; then pass "backup file written ($BACKUP)"; else fail "backup file written to Downloads"; fi
if [ -n "$BACKUP" ] && adb shell cat "$BACKUP" | grep -q '"encrypted":true'; then pass "backup file is encrypted"; else fail "backup file is encrypted"; fi
if [ -n "$BACKUP" ] && adb shell cat "$BACKUP" | grep -q "HBL Bank"; then fail "notification text is not readable in the encrypted file"; else pass "notification text is not readable in the encrypted file"; fi

# Keeping history for less time deletes the older part, so it must ask first.
scroll_top
scroll_to "3 days" >/dev/null
tap_text "3 days"; sleep 2
expect "Keep only 3 days" 5 "shortening the history asks before deleting"
tap_alert "Cancel"; sleep 1

scroll_to "Delete all history" >/dev/null
tap_text "Delete all history"; sleep 2
tap_alert "Delete all"; sleep 4
tap_text "All"; sleep 4
expect_not "HBL Bank" 3 "history wiped before the restore"

tap_text "Settings"; sleep 3
scroll_to "Restore from a backup" >/dev/null
tap_text "Restore from a backup"; sleep 5
shot e2e-restore-picker
NAME=$(basename "${BACKUP:-notivault-backup.json}")
if ! has_text "$NAME"; then tap_text "Downloads" || tap_text "Download"; sleep 3; fi
tap_text "$NAME"; sleep 5
expect "Backup password" 15 "a protected backup asks for its password"
type_text "wrongpass"; sleep 1
tap_text "Open backup"; sleep 8
expect "That password is not right" 15 "a wrong password is refused"
adb shell input keyevent KEYCODE_MOVE_END
for i in $(seq 1 12); do adb shell input keyevent KEYCODE_DEL; done
type_text "secret123"; sleep 1
tap_text "Open backup"; sleep 8
expect "Restore this backup?" 15 "the right password opens the backup"
shot e2e-restore-confirm
tap_alert "Restore"; sleep 2
expect "Restore finished" 15 "restore reports what it brought back"
shot e2e-restore-done
tap_alert "OK"; sleep 1
tap_text "All"; sleep 4
expect "HBL Bank" 15 "restored notifications are back in the inbox"
expect "Lunch at 2 tomorrow" 10 "every restored notification is back"
shot e2e-restored

# Restoring the same file again adds nothing new.
tap_text "Settings"; sleep 3
scroll_to "Restore from a backup" >/dev/null
tap_text "Restore from a backup"; sleep 5
if ! has_text "$NAME"; then tap_text "Downloads" || tap_text "Download"; sleep 3; fi
tap_text "$NAME"; sleep 5
type_text "secret123"; sleep 1
tap_text "Open backup"; sleep 8
tap_alert "Restore"; sleep 2
expect "0 notifications added" 15 "restoring the same backup twice adds no duplicates"
tap_alert "OK"; sleep 1

# Appearance: change accent, font, background, depth and navigation; the screen previews the draft,
# Apply uses it everywhere, and it is still there after the app restarts.
# Swatches and font rows are found by their accessibility label (content-desc), not their text.
desc_y() { dump; python3 - "$1" <<'PY'
import re, sys
xml = open('/tmp/ui.xml', encoding='utf-8', errors='ignore').read()
for m in re.finditer(r'<node [^>]*>', xml):
    n = m.group(0)
    if f'content-desc="{sys.argv[1]}"' in n:
        b = re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', n)
        x1, y1, x2, y2 = map(int, b.groups())
        print((x1 + x2) // 2, (y1 + y2) // 2, 'selected' if ('selected="true"' in n or 'checked="true"' in n) else 'no')
        break
PY
}
# Scroll until the labelled control sits in the upper two thirds of the screen, then tap it.
tap_desc() {
  local last=""
  for i in $(seq 1 12); do
    read -r x y _ <<<"$(desc_y "$1")"
    # Tap once it is in the upper part of the screen, or when scrolling no longer moves it (end of list).
    if [ -n "$y" ] && { { [ "$y" -gt 80 ] && [ "$y" -lt 420 ]; } || [ "$y" = "$last" ]; }; then adb shell input tap $x $y; echo "tapped '$1'"; sleep 1; return 0; fi
    last="$y"
    if [ -n "$y" ] && [ "$y" -le 80 ]; then adb shell input swipe 160 250 160 450 300; else adb shell input swipe 160 450 160 250 300; fi
    sleep 1
  done
  echo "could not reach '$1'"; return 1
}
is_selected_desc() {
  for i in $(seq 1 12); do
    read -r x y state <<<"$(desc_y "$1")"
    if [ -n "$y" ]; then [ "$state" = selected ]; return; fi
    adb shell input swipe 160 450 160 250 300; sleep 1
  done
  return 1
}
adb shell am force-stop dev.basalt.pulse; sleep 1
adb shell monkey -p dev.basalt.pulse -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 6
tap_text "Settings"; sleep 3
tap_desc "Appearance" || { scroll_to "Appearance" >/dev/null; tap_text "Appearance"; }
sleep 3
expect "your way" 15 "Appearance screen opens with a live preview"
shot e2e-appearance-default
tap_desc "Teal accent"
tap_desc "Manrope font"
tap_desc "Warm background"
tap_desc "Glass"
tap_desc "Floating"
shot e2e-appearance-draft
expect "Apply" 5 "changes wait for Apply"
tap_text "Apply"; sleep 2
expect_not "Discard" 2 "Apply saves the draft"
adb shell input keyevent KEYCODE_BACK; sleep 2
tap_text "All"; sleep 3
shot e2e-appearance-applied-inbox
adb shell am force-stop dev.basalt.pulse; sleep 1
adb shell monkey -p dev.basalt.pulse -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 6
tap_text "Settings"; sleep 3
tap_desc "Appearance" || { scroll_to "Appearance" >/dev/null; tap_text "Appearance"; }
sleep 3
scroll_top
if is_selected_desc "Teal accent"; then pass "accent choice survives a restart"; else fail "accent choice survives a restart"; fi
if is_selected_desc "Manrope font"; then pass "font choice survives a restart"; else fail "font choice survives a restart"; fi
if is_selected_desc "Floating"; then pass "navigation choice survives a restart"; else fail "navigation choice survives a restart"; fi
# Dark mode with the same choices, for the screenshots.
scroll_top
tap_desc "Dark"; tap_text "Apply"; sleep 2
scroll_top; shot e2e-appearance-dark
tap_desc "Reset to default"; tap_text "Apply"; sleep 2
scroll_top
if is_selected_desc "Notivault accent"; then pass "Reset to default returns to the app colour"; else fail "Reset to default returns to the app colour"; fi
adb shell input keyevent KEYCODE_BACK; sleep 1

# Updates: Settings shows "Check for updates" with the version and size and a Check button, and no
# GitHub wording. Then a real update download (the latest release, via the test intent extra) keeps
# going while the app is left and the screen is off, and is ready to install afterwards.
adb shell am force-stop $PKG; sleep 1
adb shell am start -n $PKG/.MainActivity --ez basalt.update.test true >/dev/null 2>&1; sleep 8
wait_contains "Settings" 20 >/dev/null
tap_text "Settings"; sleep 3
tap_desc "Check" >/dev/null
expect "Check for updates" 10 "Settings shows Check for updates"
if has_text " MB"; then pass "the installed version and size are shown"; else fail "the installed version and size are shown"; fi
shot e2e-updates-row
dump; if grep -qi "github" /tmp/ui.xml; then fail "Settings does not mention GitHub"; else pass "Settings does not mention GitHub"; fi
# GitHub's API sometimes rate-limits the shared CI address; wait and check again.
for i in 1 2 3; do
  wait_contains "is available" 10 && break
  if [ "$i" -lt 3 ] && has_text "Update problem"; then tap_text "Dismiss"; sleep 20; tap_desc "Check" >/dev/null || tap_text "Check"; sleep 5; fi
done
# Only GitHub's exact rate-limit answer skips the download; any other update problem still fails.
if ! has_text "is available" && has_text "The update server is busy right now"; then
  shot e2e-update-rate-limited
  echo "::warning title=Update test skipped::GitHub rate-limited this runner, so the update download was not tested in this run."
  echo "E2E SKIP: update download (GitHub rate-limited this runner)"
else
  expect "is available" 30 "Check finds the update (test mode)"
  shot e2e-update-available
  # Slow the emulator's network (about 14 Mbit/s) so the download is still running when the app is left.
  adb emu network speed hsdpa >/dev/null 2>&1
  tap_desc "Update"; sleep 2
  # On the CI network the whole APK can arrive within a second or two, so either the downloading
  # state or the finished state counts as a good start; what matters is that it never errors.
  if wait_contains "continues in the background" 5; then
    pass "the download starts and says it continues in the background"
    shot e2e-update-downloading
    if adb shell dumpsys notification --noredact | grep -qE "Updating |Update ready"; then pass "download progress is in the notification shade"; else fail "download progress is in the notification shade"; fi
  elif has_text "Ready to install"; then
    pass "the download finished straight away (fast network)"
    shot e2e-update-downloading
  else
    fail "the download starts (saw neither downloading nor ready)"
    shot fail-update-download
  fi
  adb shell input keyevent KEYCODE_HOME; sleep 1
  adb shell input keyevent 223; sleep 30
  adb shell input keyevent 224; sleep 2
  adb shell wm dismiss-keyguard >/dev/null 2>&1; sleep 1
  for i in $(seq 1 20); do adb shell dumpsys notification --noredact | grep -q "Update ready" && break; sleep 3; done
  if adb shell dumpsys notification --noredact | grep -q "Update ready"; then pass "an Update ready notification appears"; else fail "an Update ready notification appears"; fi
  adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 6
  wait_contains "Settings" 20 >/dev/null
  tap_text "Settings"; sleep 3
  for i in $(seq 1 6); do has_text "Ready to install" && break; adb shell input swipe 160 450 160 250 300; sleep 1; done
  expect "Ready to install" 60 "after leaving the app with the screen off, the update is ready to install"
  expect "Install update" 10 "Install update is offered"
  expect_not "Update problem" 1 "leaving the app did not turn the download into an error"
  shot e2e-update-ready
  adb emu network speed full >/dev/null 2>&1
fi
