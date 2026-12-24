import type { MediaKind } from '../../modules/pulse-listener';

export const KIND_LABEL: Record<MediaKind, string> = { voice: 'Voice note', audio: 'Audio', photo: 'Photo', video: 'Video', document: 'Document' };

const WHATSAPP = ['com.whatsapp', 'com.whatsapp.w4b'];
export const isWhatsApp = (pkg: string): boolean => WHATSAPP.includes(pkg);

/** 72000 -> "1:12". */
export function clockLength(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** The message without the "Sara: " a group puts in front. */
export function messageBody(text: string, sender: string | null): string {
  return sender && text.startsWith(`${sender}: `) ? text.slice(sender.length + 2) : text;
}

/** "2026-12-25" style label people read: Today, Yesterday, Monday, 3 December. */
export function dayLabel(ts: number, now = new Date()): string {
  const d = new Date(ts);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(now) - start(d)) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff > 0 && diff < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
}

export const timeOf = (ts: number): string => new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
