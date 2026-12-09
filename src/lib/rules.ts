import { inWindow } from './quiet';

export type RuleAction = 'mute' | 'digest' | 'alert';

export interface PulseRule {
  id: string;
  name: string;
  enabled: boolean;
  /** Package names. Empty = any app. */
  apps: string[];
  /** Case-insensitive substrings of the title or text. Empty = anything. */
  keywords: string[];
  /** Sender or chat name: case-insensitive substrings of the title. Empty = anyone. */
  from?: string[];
  /** The rule does not apply when the title or text contains any of these. */
  except?: string[];
  /** Only between these minutes of the day (may run past midnight). Absent = all day. */
  hours?: { start: number; end: number } | null;
  action: RuleAction;
}

export const ACTION_INFO: Record<RuleAction, { label: string; detail: string }> = {
  mute: { label: 'Quiet', detail: 'Removed from the notification shade and kept in Notivault.' },
  digest: { label: 'Hold for digest', detail: 'Removed from the shade and summarised at your digest times.' },
  alert: { label: 'Priority alert', detail: 'Notivault repeats it as a high-priority alert, even when the app itself is quiet.' },
};

const words = (list: string[] | undefined) => (list ?? []).map((k) => k.trim().toLowerCase()).filter(Boolean);

/**
 * Mirrors Pulse.match in Kotlin: the first enabled rule whose apps, sender and keywords all match,
 * that has no exception word in the notification, and whose hours (if any) include `at`.
 */
export function matchRule(rules: PulseRule[], pkg: string, title: string, text: string, at: Date = new Date()): PulseRule | null {
  const haystack = `${title}\n${text}`.toLowerCase();
  const sender = title.toLowerCase();
  const minute = at.getHours() * 60 + at.getMinutes();
  for (const rule of rules) {
    if (!rule.enabled) continue;
    const appOk = rule.apps.length === 0 || rule.apps.includes(pkg);
    const from = words(rule.from);
    const fromOk = from.length === 0 || from.some((f) => sender.includes(f));
    const kw = words(rule.keywords);
    const wordOk = kw.length === 0 || kw.some((w) => haystack.includes(w));
    const excepted = words(rule.except).some((w) => haystack.includes(w));
    const timeOk = !rule.hours || inWindow(rule.hours.start, rule.hours.end, minute);
    if (appOk && fromOk && wordOk && !excepted && timeOk) return rule;
  }
  return null;
}

export function parseKeywords(input: string): string[] {
  return [...new Set(input.split(',').map((k) => k.trim()).filter(Boolean))];
}

export function validateRule(rule: PulseRule): string | null {
  if (!rule.name.trim()) return 'Give the rule a name.';
  if (rule.apps.length === 0 && rule.keywords.length === 0 && words(rule.from).length === 0) return 'Pick at least one app, sender or keyword, or the rule would catch every notification.';
  if (rule.hours && rule.hours.start === rule.hours.end) return 'The start and end time are the same. Pick different times or turn hours off.';
  return null;
}

/** Keyword-only starting points; app-specific rules are easier to make from a notification or app page. */
export const TEMPLATES: Omit<PulseRule, 'id' | 'enabled'>[] = [
  { name: 'Urgent always gets through', apps: [], keywords: ['urgent', 'emergency', 'asap', 'call me'], action: 'alert' },
  { name: 'Quiet sales and offers', apps: [], keywords: ['sale', 'offer', '% off', 'discount', 'deal', 'coupon'], action: 'mute' },
  { name: 'Digest social likes', apps: [], keywords: ['liked your', 'reacted to', 'started following', 'mentioned you'], action: 'digest' },
];
