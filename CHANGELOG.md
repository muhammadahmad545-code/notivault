# Changelog

The main changes in each version of Notivault, newest first. Signed APKs are on the [releases page](https://github.com/muhammadahmad545-code/notivault/releases).

## 2.1

Only what is worth reading, from any app you choose.

- **Choose your apps:** save every app, or only the ones you pick, in the setup or in Settings → Apps to save.
- **No more empty entries:** "Ali is typing…" is not saved. Alerts such as "sent you a Snap" or "commented on DP-2345" that do not say what was sent are kept apart from real messages, on one line in *All*. They are deleted after 7 days.
- **More of each notification:** when an app includes the comment or the whole email in the notification, all of it is saved.
- **Open in the app:** every notification has a button that opens the app it came from, at the right place when Android allows it. Alerts with nothing to read open it with one tap.
- **Any app's folder:** besides WhatsApp, connect the folder of any app that keeps its files where you can see them, such as Pictures/Telegram.
- **Fixed:** on Android 14 and later the app could close right after opening, once in a while.
- **Real app icons**, and a setup that is no longer about WhatsApp only.
- Android's own notices (charging, USB, screenshots) are not saved any more.

## 2.0

Notivault now has one clear job: keep messages, voice notes and photos, also after they are deleted.

- **Voice notes, photos, videos and documents from WhatsApp are saved** as soon as WhatsApp downloads them, and stay after the sender deletes them. Voice notes play inside the app. Connect WhatsApp's folder once in the new setup.
- **Chats:** messages are grouped per person or group, like in the chat app.
- **Deleted:** everything the sender deleted or edited, in one place, with the original words. An optional silent notification tells you when it happens, without showing the message.
- **Files:** every saved file, by kind. Share it, star it or delete it.
- **A short setup** explains the benefit, each permission and what cannot be saved.
- **You decide the space:** a limit for saved files and one history setting for messages and files. Starred ones are kept.
- **Fixed:** a message you had only read on another device was labelled as removed by the app. Only real deletions are marked now.
- **Fixed:** quieting a chat called "Ali" could also quiet "Ali Khan".

Removed, because few people would use them:

- **Digests and quiet hours.** A rule that held notifications for a digest now simply quiets them. What a digest held before is still in your history.
- **Insights** and the page per app. *All* still filters by app.
- **CSV export of the history.** The backup file stays, and so does the Money export.

Your history, rules and settings are kept when you update, and backups from older versions still restore. **Money** moved to Settings, under Extras.

## 1.7.1

- **Rules match whole words:** "sale" still catches "Sale!" and "sales", but no longer quiets messages from Saleem, and a rule for "Ali" no longer catches Khalid. If you relied on part of a word, add the full word to the rule.
- **Every chat message is kept:** when several messages arrive in one update (for example after being offline), all of them are stored, not only the last.
- **Codes are really hidden in the CSV:** the history export left the code inside the message text. It is now replaced with dots. Times in exports are your local time, and text that looks like a formula cannot run in a spreadsheet.
- **Shortening the history asks first:** choosing a shorter *Keep history for* deleted older notifications at once, with no question.
- **Rules you can order:** the first matching rule wins, and now you can move a rule up. A rule for one conversation goes to the top by itself, and the buttons on an app's page no longer overwrite it.
- **Quiet a group whose name shows a message count:** "Family Group (3 messages)" now quiets *Family Group*.
- **Money is more accurate:** two equal payments on different days both count, one payment reported by the bank app and by SMS counts once, account numbers and phrases like "2 hours 30 minutes" are not read as amounts, and chats are skipped.
- **Reminders can be seen and cancelled**, and deleting a notification deletes its reminder too. They also survive a force-stop.
- **Digests:** restored history is no longer announced as new, "Send now" says when there is nothing new, and what quiet hours held back is summarised even with no digest times set.
- **Priority alerts** sound for every new matching message and open the notification itself.
- Notifications that arrived before quiet hours are no longer swept away when Android restarts the listener.
- The minute buttons go from 55 to 00 (they went to 04), and changing a digest time no longer swallows another one.
- Codes copied inside the app stay out of clipboard previews, leaving a rule with unsaved changes asks first, and scrolled content no longer shows through behind the clock.

## 1.7

- **Quiet one conversation:** open any notification and tap *Quiet “Family Group”* (or any chat or sender). Other chats from the same app still come through.
- **Smarter rules:** match by sender or chat name, add *Except when it contains* words (so "sale" can be quiet but "your order" still gets through), and *Only during these hours* (the window can run past midnight).
- **Remind me at any time:** besides 1 hour, 3 hours, this evening and tomorrow, pick any time today or tomorrow.
- **Keep history for** 3, 7, 14, 30, 60, 90 days, 6 months, a year or forever.
- **Money reads more Pakistani alerts:** Roman Urdu (*wasool hue*, *bheje*), Urdu (*وصول*, *روپے*) and *Funds Transfer of PKR …* messages.

## 1.6

- **Updates keep going in the background:** after you tap Update you can leave the app or let the phone sleep; the download continues (progress is in the notification shade) and a notification says when it is ready to install. Opening the app picks it up where it is.
- **Clearer Updates section:** Settings → Updates shows *Check for updates* with your version and the app's size, and a Check button. Release notes are tidied and hidden while downloading.

## 1.5

- **Appearance, your way:** Settings → Appearance. Pick the theme (system, light, dark), an accent from 12 presets or any colour with the colour picker, a background tone (neutral, warm, cool, tinted or pure black), the font (Inter, Manrope, Space Grotesk, Lora or the system font), text size and bold text, density, corner shape, depth (flat, soft shadows or glass), the navigation bar style and animations.
- **Live preview:** the Appearance screen redraws itself with your choices before you press Apply, and Reset to default is one tap away. Custom colours are adjusted just enough to stay readable in both themes.
- **Calmer motion when you want it:** reduced motion (or Android's Remove animations) turns sliding, scaling and springs into simple fades.

## 1.4

- **Backup and restore for a new phone:** Settings → *Back up to a file* saves every notification, your rules and your settings into one file, through Android's own "Save to" screen (Downloads, Drive, a USB stick…). On the new phone, install Notivault and use *Restore from a backup*.
- **Optional password:** the backup can be sealed with AES-256-GCM under a key derived from your password (PBKDF2-SHA256, 210,000 rounds). A wrong password or a damaged file is detected, never half-imported. Without a password the file is readable JSON.
- **Safe to repeat:** restoring adds to what is already on the phone. Notifications already there are skipped, rules are merged, and history is never shortened by an import.

## 1.3

- **A real logo:** a vault door with a bell at its centre.
- **Money:** spending and income read from your bank and wallet alerts (Meezan, HBL, JazzCash, Easypaisa, cards…). Totals per currency, the merchant or sender, this month / last month / 90 days, and CSV export. It is conservative: an alert needs an amount with a currency and a clear debited/spent/sent or credited/received word; promotions, bills that are only *due*, declined payments and one-time-code messages are ignored. No SMS permission and no bank login: it reads the notifications Notivault already keeps.
- **Copy-code tile:** a Quick Settings tile that copies the newest one-time code from the last 15 minutes, marked sensitive so it stays out of clipboard previews.
- **Export history as CSV** (last 30 days) through Android's share sheet. One-time codes are left out of the file.

## 1.2

- **Calmer, cleaner design:** plain surfaces, a docked tab bar, clear type and no distracting motion.
- **Quiet hours:** during the hours you choose, notifications are held for your digest; priority rules and verification codes still come through.
- **Tested end to end on every build:** an Android emulator runs the app like a user before any release.

## 1.1

- **Redesigned** with tab navigation (Inbox, Digest, Insights, Settings), live counts for today, day-grouped history and a first-run introduction.
- **Starred notifications** are kept forever, whatever the retention setting. **Remind me later** brings any notification back at a time you pick, and survives reboots.
- **App pages:** per-app notifications per day, peak hour, recent notifications and one-tap Quiet / Digest / Priority rules. **Rule templates** for urgent messages, sales and social noise.
- **Chat apps are read message by message**, so a group chat shows who said what and search finds the actual words.
- **Fixes:** listener work moved off the main thread; quieted notifications stay quiet on re-post; leftover group summaries removed; priority alerts update in place; codes are hidden on the lock screen; code detection picks the right number and ignores amounts; search handles punctuation; no skipped rows when paging.
