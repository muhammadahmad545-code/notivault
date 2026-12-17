import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { CapturedNotification } from '../../modules/pulse-listener';
import { csvCell, isChatApp, parseMoney, uniqueMoney } from './money';
import { extractCode, hideCode } from './otp';
import { Listener } from './settings';
import { localDate, localDateTime } from './time';

/** Read every notification posted from `since` until `until`, newest first, in pages. Stops at `cap` rows. */
export async function readSince(since: number, until: number | null = null, cap = 50000): Promise<CapturedNotification[]> {
  const out: CapturedNotification[] = [];
  let beforeAt: number | null = until;
  let beforeId: number | null = until === null ? null : 0;
  while (out.length < cap) {
    const page = await Listener.query(null, null, null, beforeAt, beforeId, 500);
    if (page.length === 0) break;
    for (const row of page) {
      if (row.postedAt < since) return out;
      out.push(row);
    }
    const last = page[page.length - 1];
    beforeAt = last.postedAt;
    beforeId = last.id;
    if (page.length < 500) break;
  }
  return out;
}

const when = (ms: number) => localDateTime(new Date(ms));

/** Shared CSV files are plain text, so old ones are not left in the app's cache. */
export function clearExports(): void {
  try {
    for (const entry of Paths.cache.list()) if (entry instanceof File && /^notivault-.*\.csv$/.test(entry.name)) entry.delete();
  } catch {
    // Nothing to clear.
  }
}

async function share(name: string, lines: string[]): Promise<void> {
  clearExports();
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  // The leading mark tells Excel the file is UTF-8, so Urdu text opens correctly.
  file.write(`\uFEFF${lines.join('\r\n')}`);
  await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', dialogTitle: name, UTI: 'public.comma-separated-values-text' });
}

/** History as CSV. One-time codes are hidden, also inside the text and when the code helper was off. */
export async function exportHistory(days: number): Promise<number> {
  const rows = await readSince(Date.now() - days * 86_400_000);
  const lines = ['time,app,title,text,state,rule,removed_by'];
  for (const r of rows) {
    const code = r.code ?? extractCode(r.title, r.text);
    lines.push([when(r.postedAt), r.app, hideCode(r.title, code), hideCode(r.text, code), r.state, r.ruleName, r.removedBy].map(csvCell).join(','));
  }
  await share(`notivault-history-${localDate(new Date())}.csv`, lines);
  return rows.length;
}

export interface MoneyRow {
  notification: CapturedNotification;
  amount: number;
  currency: string;
  direction: 'out' | 'in';
  counterparty: string | null;
}

/** Bank and wallet transactions found in notifications from `since` until `until`. */
export async function moneyBetween(since: number, until: number): Promise<MoneyRow[]> {
  const rows = await readSince(since, until);
  const out: MoneyRow[] = [];
  for (const n of rows) {
    const m = isChatApp(n.package) ? null : parseMoney(n.title, n.text);
    if (m) out.push({ notification: n, ...m });
  }
  return uniqueMoney(out.map((r) => ({ ...r, key: r.notification.key, package: r.notification.package, postedAt: r.notification.postedAt })));
}

export async function exportMoney(rows: MoneyRow[], label: string): Promise<void> {
  const lines = ['time,app,direction,amount,currency,counterparty,text'];
  for (const r of rows) {
    lines.push([when(r.notification.postedAt), r.notification.app, r.direction === 'out' ? 'spent' : 'received', r.amount, r.currency, r.counterparty, r.notification.text].map(csvCell).join(','));
  }
  await share(`notivault-money-${label}.csv`, lines);
}
