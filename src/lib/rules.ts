import { inWindow } from './quiet';

export type RuleAction = 'mute' | 'alert';

export interface PulseRule {
  id: string;
  name: string;
  enabled: boolean;
  /** Package names. Empty = any app. */
  apps: string[];
  /** Case-insensitive words or phrases in the title or text. Empty = anything. */
  keywords: string[];
  /** Sender or chat name: case-insensitive words in the title. Empty = anyone. */
  from?: string[];
  /** The rule does not apply when the title or text contains any of these. */
  except?: string[];
  /** `from` is the full name of one chat, so quieting "Ali" leaves "Ali Khan" alone. */
  exact?: boolean;
  /** Only between these minutes of the day (may run past midnight). Absent = all day. */
  hours?: { start: number; end: number } | null;
  action: RuleAction;
}

export const ACTION_INFO: Record<RuleAction, { label: string; detail: string }> = {
  mute: { label: 'Quiet', detail: 'Taken out of your notifications, and still saved in Notivault.' },
  alert: { label: 'Always alert me', detail: 'Notivault repeats it as a loud alert, even when the app itself is quiet.' },
};

/** 1 = a letter with upper and lower case, 2 = a digit, 0 = anything else (spaces, punctuation, Urdu, Arabic...). */
const kind = (c: string | undefined): number => (!c ? 0 : c >= '0' && c <= '9' ? 2 : c.toLowerCase() !== c.toUpperCase() ? 1 : 0);
const joined = (a: string | undefined, b: string | undefined) => kind(a) !== 0 && kind(a) === kind(b);

/**
 * Whole words only, so "sale" finds "Sale!" and "sales" but not "Saleem". Both must be lower case.
 * Same as Matching.hasWord in Kotlin: keep the two in step.
 */
export function hasWord(text: string, word: string): boolean {
  if (!word) return false;
  const last = word[word.length - 1];
  for (let i = text.indexOf(word); i >= 0; i = text.indexOf(word, i + 1)) {
    const end = i + word.length;
    const endOk = ['', 's', 'es'].some(
      (plural) => text.startsWith(plural, end) && !joined(plural ? 's' : last, text[end + plural.length]) && (!plural || kind(last) === 1),
    );
    if (!joined(text[i - 1], word[0]) && endOk) return true;
  }
  return false;
}

/** "Family Group (3 messages)" -> "Family Group": the count changes with every message, the chat does not. */
export function conversationName(title: string): string {
  return title.replace(/\s*\([0-9]+\s+(?:new\s+)?(?:messages?|msgs?)\)\s*(?::.*)?$/i, '').trim() || title;
}

/** The rule made with one tap for a whole chat, if there is one. */
export function chatRule(rules: PulseRule[], pkg: string, chat: string): PulseRule | undefined {
  const name = chat.trim().toLowerCase();
  return rules.find(
    (r) => r.enabled && r.apps.length === 1 && r.apps[0] === pkg && r.from?.length === 1 && r.from[0].trim().toLowerCase() === name && !r.keywords.length && !r.except?.length && !r.hours,
  );
}

/** Quiets a chat (or always alerts for it) with one tap; null puts it back to normal. */
export function setChatRule(rules: PulseRule[], id: string, pkg: string, chat: string, action: RuleAction | null): PulseRule[] {
  const existing = chatRule(rules, pkg, chat);
  const rest = rules.filter((r) => r !== existing);
  if (!action) return rest;
  const rule: PulseRule = { id: existing?.id ?? id, name: `${action === 'mute' ? 'Quiet' : 'Always alert for'} ${chat}`, enabled: true, apps: [pkg], keywords: [], from: [chat], exact: true, action };
  // The first matching rule wins, so a rule for one chat goes above the general ones.
  return [rule, ...rest];
}

/** Digests were removed in 2.0: a rule that held things for one now quiets them. */
export function withoutDigests(rules: PulseRule[]): PulseRule[] {
  return rules.map((r) => ((r.action as string) === 'digest' ? { ...r, action: 'mute' } : r));
}

/** The first matching rule wins, so one step up gives a rule more say. */
export function moveUp(rules: PulseRule[], id: string): PulseRule[] {
  const i = rules.findIndex((r) => r.id === id);
  if (i < 1) return rules;
  const next = [...rules];
  [next[i - 1], next[i]] = [next[i], next[i - 1]];
  return next;
}

const words = (list: string[] | undefined) => (list ?? []).map((k) => k.trim().toLowerCase()).filter(Boolean);

/**
 * Mirrors Pulse.match in Kotlin: the first enabled rule whose apps, sender and keywords all match,
 * that has no exception word in the notification, and whose hours (if any) include `at`.
 */
export function matchRule(rules: PulseRule[], pkg: string, title: string, text: string, at: Date = new Date()): PulseRule | null {
  const haystack = `${title}\n${text}`.toLowerCase();
  const sender = title.toLowerCase();
  const chat = conversationName(title).toLowerCase();
  const minute = at.getHours() * 60 + at.getMinutes();
  for (const rule of rules) {
    if (!rule.enabled) continue;
    const appOk = rule.apps.length === 0 || rule.apps.includes(pkg);
    const from = words(rule.from);
    const fromOk = from.length === 0 || from.some((f) => (rule.exact ? chat === f : hasWord(sender, f)));
    const kw = words(rule.keywords);
    const wordOk = kw.length === 0 || kw.some((w) => hasWord(haystack, w));
    const excepted = words(rule.except).some((w) => hasWord(haystack, w));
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
  { name: 'Quiet social likes', apps: [], keywords: ['liked your', 'reacted to', 'started following'], action: 'mute' },
];
