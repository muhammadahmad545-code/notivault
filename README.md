<p align="center"><img src="assets/icon.png" width="112" alt="Notivault logo: a vault door with a bell at its centre"></p>

<h1 align="center">Notivault</h1>

<p align="center"><b>A private, searchable inbox for every notification on your Android phone.</b><br>
Read what was deleted, quiet what is noisy, and find last week's message. Everything stays on the phone: no account, no server, no tracking.</p>

<p align="center">
<a href="https://github.com/muhammadahmad545-code/notivault/releases/latest"><img src="https://img.shields.io/github/v/release/muhammadahmad545-code/notivault?label=Download%20APK&style=for-the-badge&color=c2410c" alt="Download the latest APK"></a>
<a href="https://github.com/muhammadahmad545-code/notivault/actions/workflows/build.yml"><img src="https://img.shields.io/github/actions/workflow/status/muhammadahmad545-code/notivault/build.yml?branch=main&style=for-the-badge&label=build%20and%20tests" alt="Build and test status"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-c2410c?style=for-the-badge" alt="MIT licence"></a>
</p>

<p align="center">
<img src="docs/screenshots/inbox.png" width="24%" alt="The inbox: today's notifications grouped by conversation, with a one-time code picked out">
<img src="docs/screenshots/rules.png" width="24%" alt="Rules that quiet, hold or escalate notifications">
<img src="docs/screenshots/money.png" width="24%" alt="Money: spending and income read from bank and wallet alerts">
<img src="docs/screenshots/insights-dark.png" width="24%" alt="Insights: how many notifications were quieted and the busiest hours, in the dark theme">
</p>
<p align="center"><sub>Real screens from an Android emulator. The notifications in them are made up.</sub></p>

## Why it is interesting

- **It keeps what apps take back.** When a chat message is edited or deleted, the original stays in your history, marked as removed by the app.
- **Every chat message, once.** Messages that arrive together are all stored, and a chat that re-posts itself ten times adds nothing twice.
- **It works with the app closed.** Capture, rules, code detection and digests run in native Kotlin inside Android's own notification system.
- **Spending without bank access.** Debit and credit alerts from banks and wallets, in English, Roman Urdu and Urdu, become monthly totals. No SMS permission and no bank login.
- **Tested like a person would use it.** Every code change installs the app on an emulator, posts real notifications, and checks that the right ones were kept, quieted and brought back.

## Install

1. Download **`notivault-<version>-arm64-v8a.apk`** from the [latest release](https://github.com/muhammadahmad545-code/notivault/releases/latest). It fits almost every phone from the last several years; `armeabi-v7a` is for older 32-bit phones.
2. Open it and allow the install.
3. Give Notivault **notification access** when it asks. On Android 13 or later you may first have to open App info, tap ⋮ and choose **Allow restricted settings**. The app walks you through both steps.

New versions are offered inside the app. See the [changelog](CHANGELOG.md) for what changed.

## What it does

**Keep and find**
- **Full history**, searchable by the start of any word: “inv pay” finds “Invoice payment due”.
- **Star** what matters; starred notifications are never deleted by the history limit.
- **Keep history for** 3 days up to a year, or forever.
- **Remind me later**: in an hour, this evening, tomorrow, or any time you pick.

**Rules**: match by app, sender or chat, and words, with exceptions and hours. The first match decides.

| Action | What happens |
|---|---|
| **Quiet** | Removed from the shade, kept in Notivault |
| **Hold for digest** | Removed now, summarised at the times you choose |
| **Priority alert** | Repeated as a loud alert, even when that app is muted |

- The editor shows how many of your last 300 notifications a rule would have caught, before you save it.
- **Quiet one conversation** from any of its messages; the rest of that app still comes through.
- **Quiet hours** hold everything for the digest, except priority alerts and one-time codes.

**Codes, money and insights**
- **One-time codes** get a Copy button and a Quick Settings tile. Copied codes stay out of clipboard previews.
- **Money** totals what you spent and received per currency, with the merchant or sender, and exports to CSV.
- **Insights**: your noisiest apps, your busiest hour, and how much your rules quieted.

**Yours to keep**
- **Backup file** with every notification, rule and setting, optionally sealed with a password (AES-256-GCM).
- **App lock** with fingerprint or screen lock.
- **Your style**: light and dark themes, accent colours, fonts, text size and reduced motion.
- **Updates itself** from this repository's releases.

## How it works

```
Android ──▶ PulseListenerService (NotificationListenerService, Kotlin)
              ├─ extract title / text / every new chat message
              ├─ match rules ─▶ cancel from shade · repost as alert
              ├─ detect codes ─▶ "Copy" notification
              └─ SQLite + FTS4 full-text index ◀── React Native UI (query, stats)
DigestReceiver (exact alarm) ─▶ summary notification at digest times
```

- The listener runs as part of Android's notification system, so it works whether or not the app is open. Rules, digest times and options are mirrored into native storage for that reason.
- A chat app re-posts its whole list of unread messages each time one arrives. Notivault compares that list with what it already has, so every message is stored exactly once, even when several arrive together.
- Code detection only considers messages that talk about codes, and ignores years and digits that are part of longer numbers. Codes and rules exist in both Kotlin (the listener) and TypeScript (the rule preview and exports), and the same cases are tested in both.

## Built with

- React Native 0.88 + Expo SDK 58, TypeScript, Expo Router
- Kotlin Expo module: `NotificationListenerService`, SQLite with an FTS4 full-text index, alarms and broadcast receivers
- [Basalt Core](https://github.com/muhammadahmad545-code/basalt-core) for the shared theme, UI kit, settings and updater
- **29 unit tests** for rules, codes, money, backups and times, and **5 more in Kotlin** for the listener's own copy of the rules and for chat messages
- **End-to-end tests** that drive the finished app on an Android emulator before a change counts as passing

## Privacy

Notifications contain your messages, so they are stored only in the app's private storage, left out of Android's cloud backup, and never uploaded. A backup or CSV file leaves the phone only if you save or share it yourself. The only network request Notivault makes is the update check against GitHub.

## Honest limits

- Android lets an app read notifications but not stop their sound. *Quiet* removes one at once, but the original app may already have played its sound. For full silence, turn that app's sound off in Android's settings.
- On Android 15 and later, the system may hide one-time codes from apps like this one.
- “Removed by app” also appears when you read a message on another device, because Android reports both the same way.
- Money reads only clear wording and can miss an unusual alert. Two payments of the same amount reported by two apps within three minutes count as one. Use it as a guide, not as a bank statement.

## Development

```bash
npm install
npm test
npm run typecheck
npm run prebuild
npx expo run:android
```

Pushing a tag `vX.Y.Z` that matches `package.json` builds a signed APK in GitHub Actions and publishes it as a release.

Notivault was called **Pulse** before 1.2.2, which is why the package is named `dev.basalt.pulse`.

## Part of Basalt

Notivault belongs to **Basalt**, a family of offline Android apps that share one design and one update system:
[Nearchat](https://github.com/muhammadahmad545-code/nearchat) ·
[Gymdesk](https://github.com/muhammadahmad545-code/gymdesk) ·
[Relay](https://github.com/muhammadahmad545-code/relay) ·
[Autopilot](https://github.com/muhammadahmad545-code/autopilot) ·
[Scanly](https://github.com/muhammadahmad545-code/scanly) ·
[Clocked](https://github.com/muhammadahmad545-code/clocked) ·
[Plania](https://github.com/muhammadahmad545-code/plania)

## Licence

[MIT](LICENSE)
