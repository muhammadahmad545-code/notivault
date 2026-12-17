export function clock(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60) % 24;
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Next value of a - / + stepper. Lands on multiples of `step`, and `wrap` goes round from the last one to `min`. */
export function stepValue(value: number, delta: number, min: number, max: number, wrap: boolean): number {
  const step = Math.abs(delta);
  const down = min + Math.floor((value - min) / step) * step;
  const next = delta > 0 ? down + step : down === value ? value - step : down;
  if (!wrap) return Math.min(max, Math.max(min, next));
  if (next > max) return min;
  if (next < min) return min + Math.floor((max - min) / step) * step;
  return next;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Local date, e.g. 2026-12-01. (toISOString is UTC: in Pakistan it names the previous day until 5:00.) */
export function localDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function localDateTime(d: Date): string {
  return `${localDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** Suggested reminder: an hour from now on a 5-minute step, which may already be tomorrow. */
export function defaultReminder(now: Date): { day: 0 | 1; minute: number } {
  const at = new Date(now.getTime() + 3_600_000);
  const minute = at.getHours() * 60 + Math.ceil(at.getMinutes() / 5) * 5;
  const day = at.getDate() !== now.getDate() || minute >= 24 * 60 ? 1 : 0;
  return { day, minute: minute % (24 * 60) };
}
