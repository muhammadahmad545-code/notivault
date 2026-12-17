import { NativeModule, requireNativeModule } from 'expo';

export type NotificationState = 'shown' | 'muted' | 'digest';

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
  /** How many distinct versions this notification had (edits, deletions). */
  versions: number;
}

export interface AppSummary {
  package: string;
  app: string;
  count: number;
  lastAt: number;
}

export interface Stats {
  total: number;
  quieted: number;
  codes: number;
  perApp: { package: string; app: string; count: number }[];
  perHour: number[];
  perDay: Record<string, number>;
}

type Events = {
  onNotification: (row: CapturedNotification) => void;
};

declare class PulseListenerModule extends NativeModule<Events> {
  isListenerEnabled(): boolean;
  openListenerSettings(): void;
  openAppInfo(): void;
  openExactAlarmSettings(): void;
  /** state: 'shown' | 'muted' | 'digest' | 'starred' | null. Pages with (beforeAt, beforeId) from the last row. */
  query(search: string | null, pkg: string | null, state: string | null, beforeAt: number | null, beforeId: number | null, limit: number): Promise<CapturedNotification[]>;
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
  stats(since: number, pkg: string | null): Promise<Stats>;
  deleteAll(): Promise<void>;
  deleteOne(id: number): Promise<void>;
  /** Start of what the Digest screen shows: 24 hours, or more when the newest digest reached further back. */
  digestSince(): number;
  setRules(json: string): void;
  setDigestTimes(json: string): void;
  setOptions(codes: boolean, includeOngoing: boolean, retentionDays: number): Promise<void>;
  /** How many notifications the digest covers: 0 = nothing new, -1 = Android blocks Notivault's notifications. */
  sendDigestNow(): number;
  setQuietHours(enabled: boolean, start: number, end: number): void;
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
