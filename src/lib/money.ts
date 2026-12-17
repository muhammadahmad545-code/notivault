/**
 * Spots bank and wallet transaction alerts ("PKR 1,500.00 debited from your A/C…", "You have
 * received Rs. 2,000 from Ali") and reads the amount, direction and counterparty. Runs on the
 * phone over notifications Notivault already keeps; nothing is uploaded.
 *
 * Deliberately conservative: a notification needs both an amount with a currency and a clear
 * debit or credit word, and promotions ("up to Rs 500 off") and one-time-code messages are skipped.
 */
export type MoneyDirection = 'out' | 'in';

export interface MoneyEvent {
  amount: number;
  currency: string;
  direction: MoneyDirection;
  counterparty: string | null;
}

// (?<![a-z]): the "rs" in "hours 30" or "orders 12" is not money.
const CURRENCY = '((?<![a-z])(?:rs\\.?|pkr|inr|usd|aed|sar|eur|gbp|rupay|rupees?)|\\$|₹|€|£|روپے|روپیہ)';
const NUMBER = '([0-9]{1,3}(?:,[0-9]{2,3})+(?:\\.[0-9]{1,2})?|[0-9]+(?:\\.[0-9]{1,2})?)';
const BEFORE = new RegExp(`${CURRENCY}\\s*${NUMBER}`, 'i');
// Not the tail of a masked account number: "A/C **1234 PKR 1,500 debited" is about 1,500.
const AFTER = new RegExp(`(?<![0-9.,*#x-])(?<!\\b(?:a/c|acc?t?|account|card|no|ending|ending in)[.:]?\\s*)${NUMBER}\\s*${CURRENCY}(?![a-z])`, 'i');

// Roman Urdu and Urdu wording used by Pakistani banks and wallets (no \\b: it does not work for Urdu letters).
const OUT_UR = /(bheje|bheji|ada ki|ada kiye|katoti|kat gaye|nikale|بھیجے|بھیجی|ادا کی|کٹوتی|کاٹ لیے|نکلوائے|منتقل کی)/i;
const IN_UR = /(wasool|mosool|mile hain|jama hue|jama ho|وصول|موصول|جمع ہو|جمع کر)/i;

const OUT = /\b(debited|debit|spent|paid|payment of|purchase|purchased|withdrawn|withdrawal|withdraw|sent|transferred to|transfer of|funds? transfer|ibft|charged|deducted)\b/i;
const IN = /\b(credited|credit of|received|deposited|deposit of|refund(?:ed)?|cash ?back|transferred from)\b/i;
const PROMO = /\b(up ?to|% ?off|discount|sale|offer|win|cashback offer|voucher|coupon|deal)\b/i;
const OTP = /\b(otp|one[- ]time|verification code|passcode)\b/i;
const NOT_DONE = /\b(due|bill of|will be|request(?:ed)?|failed|declined|unsuccessful|reversed)\b/i;

const CURRENCY_NAMES: Record<string, string> = { rs: 'Rs', 'rs.': 'Rs', pkr: 'Rs', 'روپے': 'Rs', 'روپیہ': 'Rs', rupay: 'Rs', rupee: 'Rs', rupees: 'Rs', inr: '₹', '₹': '₹', usd: '$', $: '$', aed: 'AED', sar: 'SAR', eur: '€', '€': '€', gbp: '£', '£': '£' };

function counterparty(text: string, direction: MoneyDirection): string | null {
  const pattern = direction === 'out' ? /\b(?:to|at)\s+([A-Za-z][\w .&'-]{1,40}?)(?=\s+(?:on|via|ref|from|using|at|with|for|\d)|[.,;\n]|$)/ : /\bfrom\s+([A-Za-z][\w .&'-]{1,40}?)(?=\s+(?:on|via|ref|to|in|into|at|\d)|[.,;\n]|$)/;
  const m = pattern.exec(text);
  if (!m) return null;
  const name = m[1].trim();
  if (/^(your|a\/c|account|ac|card|wallet|bank)\b/i.test(name)) return null;
  return name.slice(0, 40);
}

export function parseMoney(title: string, text: string): MoneyEvent | null {
  const body = `${title}\n${text}`;
  if (OTP.test(body) || PROMO.test(body) || NOT_DONE.test(body)) return null;
  const out = OUT.exec(body) ?? OUT_UR.exec(body);
  const inn = IN.exec(body) ?? IN_UR.exec(body);
  if (!out && !inn) return null;
  // When both appear ("debited … transferred from"), the earlier word describes this account.
  const direction: MoneyDirection = out && (!inn || out.index <= inn.index) ? 'out' : 'in';
  const before = BEFORE.exec(body);
  const after = AFTER.exec(body);
  const pick = before && (!after || before.index <= after.index) ? { cur: before[1], num: before[2] } : after ? { cur: after[2], num: after[1] } : null;
  if (!pick) return null;
  const amount = Number(pick.num.replace(/,/g, ''));
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return {
    amount,
    currency: CURRENCY_NAMES[pick.cur.toLowerCase()] ?? pick.cur.toUpperCase(),
    direction,
    counterparty: counterparty(text || title, direction),
  };
}

export function formatMoney(amount: number, currency: string): string {
  const fixed = amount % 1 === 0 ? amount.toLocaleString('en-US') : amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currency.length === 1 ? `${currency}${fixed}` : `${currency} ${fixed}`;
}

export interface MoneyKey {
  key: string;
  package: string;
  postedAt: number;
  amount: number;
  currency: string;
  direction: MoneyDirection;
}

const SAME_ALERT_MS = 10 * 60_000;
const SAME_PAYMENT_MS = 3 * 60_000;

/**
 * Drops repeats of one payment: the same alert edited or posted again within 10 minutes, and the same
 * amount reported by two apps (the bank's own app and its SMS) within 3 minutes. The same amount on
 * another day is another payment.
 */
export function uniqueMoney<T extends MoneyKey>(rows: T[]): T[] {
  const out: T[] = [];
  for (const r of rows) {
    const repeat = out.some((o) => {
      const gap = Math.abs(o.postedAt - r.postedAt);
      if (gap > SAME_ALERT_MS || o.amount !== r.amount || o.currency !== r.currency || o.direction !== r.direction) return false;
      return o.package === r.package ? o.key === r.key : gap <= SAME_PAYMENT_MS;
    });
    if (!repeat) out.push(r);
  }
  return out;
}

/** People talk about money in chats ("sent you Rs 500"); only banks, wallets and SMS report it. */
const CHAT_APPS = /^(com\.whatsapp|org\.telegram|org\.thunderdog|com\.facebook\.(orca|katana)|com\.instagram|org\.thoughtcrime|com\.discord|com\.Slack|com\.snapchat|com\.viber|com\.imo|com\.microsoft\.teams)/;
export const isChatApp = (pkg: string) => CHAT_APPS.test(pkg);

/**
 * Quote a value for CSV (RFC 4180). Text starting like a formula gets a leading apostrophe, so a
 * message someone sent you cannot run as a formula in Excel or Sheets.
 */
export function csvCell(value: string | number | null | undefined): string {
  let s = value == null ? '' : String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
