<p align="center"><img src="assets/icon.png" width="112" alt="Notivault logo: a vault door with a bell at its centre"></p>

<h1 align="center">Notivault</h1>

<p align="center"><b>Read it, even after it is gone.</b><br>
Notivault keeps what your notifications say, from any app you choose, also after a message is deleted. Everything stays on your phone: no account, no server, no tracking.</p>

<p align="center">
<a href="https://github.com/muhammadahmad545-code/notivault/releases/latest"><img src="https://img.shields.io/github/v/release/muhammadahmad545-code/notivault?label=Download%20APK&style=for-the-badge&color=c2410c" alt="Download the latest APK"></a>
<a href="https://github.com/muhammadahmad545-code/notivault/actions/workflows/build.yml"><img src="https://img.shields.io/github/actions/workflow/status/muhammadahmad545-code/notivault/build.yml?branch=main&style=for-the-badge&label=build%20and%20tests" alt="Build and test status"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-c2410c?style=for-the-badge" alt="MIT licence"></a>
</p>

<p align="center">
<img src="docs/screenshots/chats.png" width="24%" alt="Chats: one line per person, with a count of deleted messages">
<img src="docs/screenshots/chat.png" width="24%" alt="A chat with a deleted message and a deleted voice note that is playing">
<img src="docs/screenshots/deleted.png" width="24%" alt="Deleted: every message and file the sender deleted or changed">
<img src="docs/screenshots/photos.png" width="24%" alt="Files: a saved photo, matched to its probable sender">
</p>
<p align="center"><sub>Real screens from an Android emulator. The people and messages are made up, and a small test app plays WhatsApp.</sub></p>

## What it does for you

- **Read what was deleted.** Someone deletes a message: the original words are still in Notivault, marked *Deleted by sender*. Edited messages keep their first wording too.
- **Hear deleted voice notes.** WhatsApp voice notes are copied within seconds of being downloaded and play inside the app, also after the sender deletes them.
- **Keep photos, videos and documents** the same way.
- **One chat per person**, like the app the messages came from. The *Deleted* tab shows only what somebody tried to take back.
- **Any app, your choice.** Chats, email, work, bank: save every app, or only the ones you pick.
- **Only what is worth reading.** "Typing…" is not saved, and alerts that only say "sent you a Snap" are kept apart from real messages. One tap opens the app.
- **Know when it happens.** A silent notification says *Sara deleted a message in Family Group*. It never shows the message itself.
- **Find anything.** Search every notification from every app, not only chats.

## Install

1. Download **`notivault-<version>-arm64-v8a.apk`** from the [latest release](https://github.com/muhammadahmad545-code/notivault/releases/latest). It fits almost every phone from the last several years; `armeabi-v7a` is for older 32-bit phones.
2. Open it and allow the install.
3. Follow the setup. You choose which apps to save, and it asks for two things and says why:
   - **Notification access**, to save the text of messages. Android may first ask you to open App info, tap ⋮ and choose **Allow restricted settings**, as it does for every app from outside the Play Store.
   - **A media folder** (optional), to save voice notes and photos. For WhatsApp, Android opens the right folder; tap *Use this folder*, then *Allow*. You can also add the folder of another app. Notivault can read the folders you allow and nothing else on your phone.

New versions are offered inside the app. See the [changelog](CHANGELOG.md) for what changed.

## What it can and cannot save

Works from the moment you set it up:

- The text of notifications from any app you choose, with the whole comment or email when the app includes it.
- Voice notes, photos, videos and documents from WhatsApp and WhatsApp Business, once WhatsApp has downloaded them to the phone.
- New files in the folder of any other app that keeps them where you can see them, such as `Pictures/Telegram`.

It cannot:

- **Bring back anything from before you set it up.**
- **Show what the app left out.** "Ali sent you a Snap" does not contain the Snap, and "Rabia commented on DP-2345" may not contain the comment. No app can save what is not in the notification. Alerts like these are recognised by their English wording.
- **Save a file WhatsApp never downloaded.** Turn on *Media auto-download* in WhatsApp to save more. Voice notes normally download by themselves. If the sender deletes something before it has downloaded, there is nothing to save.
- **Save text that had no notification:** a muted chat, or a chat that is open on your screen. Its files are still saved.
- **Save view-once photos, videos or voice notes.** They are private on purpose, and Notivault does not try.
- **Always know who sent a file.** WhatsApp does not write the sender on it. Notivault matches files to messages by time and length, says *Probably* when it is not certain, and *Sender not known* when it cannot tell.
- **Save files that apps keep locked away.** Many chat apps do. A photo attached to a chat notification itself is saved.

Some phone makers stop apps in the background to save battery. If messages stop being saved, allow Notivault to run in the background in the phone's battery settings.

Notivault has been tested on Android 14 and 16 emulators with a test app that behaves like WhatsApp. WhatsApp itself can change how it works at any time.

## Also in the app

- **Quiet and important:** quiet a noisy app or one chat, or always get an alert for certain words or people. Quieted messages are still saved.
- **One-time codes** get a Copy button and a Quick Settings tile.
- **Remind me later** about any message, and **star** the ones to keep for good.
- **Money**, under *Extras* in Settings: spending and income read from bank and wallet alerts, in English, Roman Urdu and Urdu. A guide, not a bank statement.
- **Backup file** with your messages, rules and settings, optionally sealed with a password (AES-256-GCM). Saved voice notes and photos are not in it; share or star the ones that matter.
- **App lock** with fingerprint, face or screen lock. It covers saved files too.
- **Your style:** light and dark themes, accent colours, fonts and text size.

## Storage

You choose how long to keep messages and files (3 days up to forever) and how much space files may use (1 GB unless you change it). When that is full, the oldest files go first; starred ones stay. Files over 100 MB are skipped, and Notivault stops copying when the phone is nearly full.

## Privacy

Messages and files are kept in the app's private storage, left out of Android's cloud backup, and never uploaded. Something leaves the phone only if you share it or save a backup yourself. The only network requests Notivault makes are to GitHub, to check for and download updates. The list of your apps, used for choosing which to save, never leaves the phone.

Other people deleted these messages for a reason. Please keep what you read to yourself.

## How it works

```
Android notification ──▶ PulseListenerService (Kotlin)
                           ├─ new chat messages, each stored once
                           ├─ "deleted" notice, edit, or message gone ─▶ mark the original
                           ├─ nothing to read? ─▶ kept apart, or not at all
                           ├─ rules ─▶ quiet · alert
                           └─ SQLite + FTS4 index ◀── React Native UI
WhatsApp media folder ───▶ MediaVault (Kotlin) ─▶ private copy ─▶ matched by kind, time and length
```

- The listener is part of Android's notification system, so saving works whether or not the app is open.
- A chat app re-posts its unread messages each time something changes. Notivault compares that list with what it already has. A message replaced by a deletion notice, in many languages, or missing from the middle of the list, is marked and its original kept.
- The media folder is read through Android's own folder permission. No broad storage permission is asked for, and WhatsApp's files are never changed.
- Notivault never touches WhatsApp's encryption or databases.

## Built with

- React Native 0.88 + Expo SDK 58, TypeScript, Expo Router
- Kotlin Expo module: `NotificationListenerService`, Storage Access Framework, SQLite with an FTS4 full-text index
- [Basalt Core](https://github.com/muhammadahmad545-code/basalt-core) for the shared theme, UI kit, settings and updater
- **39 unit tests** in TypeScript and **19 in Kotlin**
- **End-to-end tests** on emulators: a stand-in chat app sends messages, voice notes and photos, deletes them, and the test checks they can still be read and played. They also choose apps, open the app behind a notification, restore a 1.7.1 backup and update from 1.7.1.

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
