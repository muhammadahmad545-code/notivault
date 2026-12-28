import type { PulseRule, RuleAction } from './rules';
import { cleanSavedApps, type SavedApps } from './savedApps';

/**
 * The settings a backup carries. App lock and folder access stay per-phone. Backups from before 2.0 also
 * hold digest times and quiet hours: both features are gone, so they are ignored.
 */
export interface BackupSettings {
  rules: PulseRule[];
  codes: boolean;
  includeOngoing: boolean;
  retentionDays: number;
  savedApps: SavedApps;
}

const ACTIONS: RuleAction[] = ['mute', 'alert'];
const RETENTION = [0, 3, 7, 14, 30, 60, 90, 180, 365];
const minute = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 24 * 60;
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : []);

function cleanRule(raw: unknown): PulseRule | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id || typeof r.name !== 'string' || !r.name.trim()) return null;
  const action = (r.action === 'digest' ? 'mute' : r.action) as RuleAction;
  if (!ACTIONS.includes(action)) return null;
  const apps = strings(r.apps);
  const keywords = strings(r.keywords);
  const from = strings(r.from);
  const except = strings(r.except);
  if (apps.length === 0 && keywords.length === 0 && from.length === 0) return null;
  const h = r.hours && typeof r.hours === 'object' ? (r.hours as Record<string, unknown>) : null;
  const hours = h && minute(h.start) && minute(h.end) && h.start !== h.end ? { start: h.start as number, end: h.end as number } : null;
  return { id: r.id, name: r.name, enabled: r.enabled !== false, apps, keywords, from, except, exact: r.exact === true, hours, action };
}

/**
 * Combines this phone's settings with a backup's. Rules are merged (a rule already here, by id, is kept
 * as it is); the other settings come from the backup, except that history is never kept for less time
 * than either side asked for. Anything malformed in the backup is ignored.
 */
export function mergeSettings(current: BackupSettings, raw: unknown): { settings: BackupSettings; rulesAdded: number } {
  const b = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const have = new Set(current.rules.map((r) => r.id));
  const incoming = (Array.isArray(b.rules) ? b.rules : []).map(cleanRule).filter((r): r is PulseRule => r !== null && !have.has(r.id));
  const unique = incoming.filter((r, i) => incoming.findIndex((x) => x.id === r.id) === i);
  return {
    settings: {
      rules: [...current.rules, ...unique],
      codes: typeof b.codes === 'boolean' ? b.codes : current.codes,
      includeOngoing: typeof b.includeOngoing === 'boolean' ? b.includeOngoing : current.includeOngoing,
      retentionDays: typeof b.retentionDays === 'number' && RETENTION.includes(b.retentionDays) ? longerRetention(current.retentionDays, b.retentionDays) : current.retentionDays,
      savedApps: cleanSavedApps(b.savedApps) ?? current.savedApps,
    },
    rulesAdded: unique.length,
  };
}

/** Never shorten history while importing: keep whichever retention keeps more. 0 means forever. */
export function longerRetention(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return Math.max(a, b);
}

export function backupFileName(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `notivault-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}
