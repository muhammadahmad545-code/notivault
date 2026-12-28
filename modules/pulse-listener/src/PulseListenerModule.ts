import { NativeModule, requireNativeModule } from 'expo';

export type NotificationState = 'shown' | 'muted';
export type MediaKind = 'voice' | 'audio' | 'photo' | 'video' | 'document';

/** A file saved from a chat app. */
export interface SavedMedia {
  id: number;
  kind: MediaKind;
  name: string;
  mime: string | null;
  size: number;
  uri: string;
  durationMs: number | null;
  receivedAt: number;
  /** When the original disappeared from the chat app's folder. */
  goneAt: number | null;
  /** removed = one or a few files taken away; cleanup = many at once. */
  goneBy: 'removed' | 'cleanup' | null;
  /** False when the message it belongs to is only a likely match. */
  sure: boolean;
  /** A small picture taken from the notification itself. */
  preview: boolean;
  starred: boolean;
}

/** A saved file with the message it belongs to, when known. */
export interface MediaItem extends SavedMedia {
  package: string;
  noteId: number | null;
  app: string | null;
  chat: string | null;
  sender: string | null;
  gone: 'deleted' | 'edited' | null;
}

export interface CapturedNotification {
  id: number;
  key: string;
  package: string;
  app: string;
  title: string;
  text: string;
  category: string | null;
  postedAt: number;
  removedAt: number | null;
  /** opened | dismissed | app | pulse | expired | other */
  removedBy: string | null;
  state: NotificationState;
  ruleName: string | null;
  code: string | null;
  starred: boolean;
  /** How many messages share this notification's key. */
  versions: number;
  /** Name of the chat, or null when this is not a chat message. */
  chat: string | null;
  /** Who wrote it, in a group. `text` then starts with "sender: ". */
  sender: string | null;
  /** The sender deleted or edited this message after it arrived. */
  gone: 'deleted' | 'edited' | null;
  goneAt: number | null;
  /** What the message said it carries, saved or not. */
  mediaKind: MediaKind | null;
  media: SavedMedia | null;
  /** Says only that something happened ("sent you a Snap"), so there is nothing to read. */
  hint: boolean;
}

/** The same alert with nothing to read, counted. `id` is the newest one. */
export interface HintSummary {
  id: number;
  package: string;
  app: string;
  title: string;
  text: string;
  count: number;
  lastAt: number;
}

export interface InstalledApp {
  package: string;
  app: string;
  /** A chat, mail or social app. */
  social: boolean;
}

export interface ChatSummary {
  package: string;
  app: string;
  chat: string;
  text: string;
  gone: 'deleted' | 'edited' | null;
  mediaKind: MediaKind | null;
  lastAt: number;
  count: number;
  deleted: number;
}

export interface MediaStatus {
  folders: { package: string; label: string; installed: boolean; connected: boolean }[];
  bytes: number;
  count: number;
}

export interface PlayerState {
  id: number;
  playing: boolean;
  active: boolean;
  error: boolean;
  positionMs: number;
  durationMs: number;
}

export interface AppSummary {
  package: string;
  app: string;
  count: number;
  lastAt: number;
}

type Events = {
  onNotification: (row: CapturedNotification) => void;
  /** Something already saved changed: a message was deleted, a file was saved. */
  onChange: () => void;
  onPlayer: (state: PlayerState) => void;
};

declare class PulseListenerModule extends NativeModule<Events> {
  isListenerEnabled(): boolean;
  openListenerSettings(): void;
  openAppInfo(): void;
  openExactAlarmSettings(): void;
  /** state: 'muted' | 'starred' | 'codes' | 'gone' | null. Pages with (beforeAt, beforeId) from the last row. */
  query(search: string | null, pkg: string | null, state: string | null, chat: string | null, beforeAt: number | null, beforeId: number | null, limit: number): Promise<CapturedNotification[]>;
  setStarred(id: number, starred: boolean): Promise<void>;
  remindLater(id: number, at: number): Promise<void>;
  /** When a pending reminder for this notification fires, or null. */
  reminderAt(id: number): number | null;
  cancelReminder(id: number): void;
  /** Copy text holding a one-time code, hidden from clipboard previews. */
  copySensitive(text: string): void;
  notificationsEnabled(): boolean;
  versions(key: string): Promise<CapturedNotification[]>;
  byId(id: number): Promise<CapturedNotification | null>;
  apps(): Promise<AppSummary[]>;
  deleteAll(): Promise<void>;
  deleteOne(id: number): Promise<void>;
  setRules(json: string): void;
  setOptions(codes: boolean, includeOngoing: boolean, retentionDays: number): Promise<void>;
  chats(): Promise<ChatSummary[]>;
  hints(): Promise<HintSummary[]>;
  clearHints(): Promise<void>;
  /** Opens the app this came from, at the right place when possible. False when it cannot be opened. */
  openSource(id: number): Promise<boolean>;
  /** JSON of SavedApps in src/lib/savedApps.ts. */
  setSavedApps(json: string): void;
  installedApps(): Promise<InstalledApp[]>;
  /** file:// address of the app's icon, or null when it is not installed. */
  appIcon(pkg: string): Promise<string | null>;
  deleteChat(pkg: string, chat: string): Promise<void>;
  /** filter: a kind, 'gone' (files taken out of the chat app that match no message) or null for all. */
  media(filter: string | null, beforeAt: number | null, beforeId: number | null, limit: number): Promise<MediaItem[]>;
  mediaStatus(): Promise<MediaStatus>;
  /** Android's folder screen. Null when cancelled; rejects with ERR_WRONG_FOLDER for another folder. */
  connectFolder(pkg: string): Promise<true | null>;
  /** Connects any app's folder. Resolves to its name, or null when cancelled. */
  addFolder(): Promise<string | null>;
  disconnectFolder(pkg: string): Promise<void>;
  setMediaOptions(kinds: string, limitMb: number): void;
  setDeletedAlerts(on: boolean): void;
  starMedia(id: number, starred: boolean): Promise<void>;
  deleteMedia(id: number): Promise<void>;
  /** Opens a file in the phone's own viewer, or the share sheet. Settles when the user comes back. */
  openMedia(id: number, share: boolean): Promise<true | null>;
  play(id: number): void;
  pause(): void;
  seek(ms: number): void;
  setSpeed(speed: number): void;
  stopPlayer(): void;
  /** Android's "Save to" screen. Null when cancelled. */
  pickBackupDestination(name: string): Promise<string | null>;
  /** Android's file picker. Null when cancelled. */
  pickBackupFile(): Promise<string | null>;
  exportBackup(uri: string, settingsJson: string, appVersion: string, password: string | null): Promise<number>;
  /** Rejects with code ERR_NEEDS_PASSWORD or ERR_WRONG_PASSWORD for protected backups. */
  inspectBackup(uri: string, password: string | null): Promise<BackupInfo>;
  importBackupNotifications(uri: string, password: string | null): Promise<{ added: number; skipped: number }>;
}

export interface BackupInfo {
  exportedAt: number;
  count: number;
  encrypted: boolean;
  /** JSON text of the backed-up settings. */
  settings: string;
}

export default requireNativeModule<PulseListenerModule>('PulseListener');
