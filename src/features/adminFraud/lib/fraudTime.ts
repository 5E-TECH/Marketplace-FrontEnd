import { addDays, tashkentClock, tashkentDate } from '../../../shared/lib/tashkentTime';

const DAY_MS = 24 * 60 * 60 * 1000;

const time = (value: string | number) => (typeof value === 'number' ? value : Date.parse(value));

/** «14.01» — Toshkent kuni va oyi. */
export function shortDay(value: string | number): string {
  const ms = time(value);
  if (Number.isNaN(ms)) return '—';
  const [, month, day] = tashkentDate(ms).split('-');
  return `${day}.${month}`;
}

/** «14.01, 12:40» — tarix jadvali, ro'yxat. */
export function dayClock(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  const ms = time(value);
  return Number.isNaN(ms) ? '—' : `${shortDay(ms)}, ${tashkentClock(ms)}`;
}

/** «14.01.2027, 10:41» — qaror vaqti, ushlov tarixi. */
export function fullDayClock(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  const ms = time(value);
  if (Number.isNaN(ms)) return '—';
  const [year, month, day] = tashkentDate(ms).split('-');
  return `${day}.${month}.${year}, ${tashkentClock(ms)}`;
}

/** Bugungi vaqt bo'lsa — `today` matni («bugun, 14:20»), aks holda «13.01, 18:00». */
export function relativeDayClock(value: string | null | undefined, today: (clock: string) => string, now = Date.now()): string {
  if (!value) return '—';
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) return '—';
  return tashkentDate(ms) === tashkentDate(now) ? today(tashkentClock(ms)) : dayClock(ms);
}

/** Davr filtri: `7` (sukut) · `30` · `all` (parametrsiz). */
export type FraudPeriod = '7' | '30' | 'all';

export interface PeriodRange {
  from: string;
  to: string;
}

/** Toshkent sanalari: bugun va undan oldingi `days - 1` kun. */
export function periodRange(period: FraudPeriod, now = Date.now()): PeriodRange | null {
  if (period === 'all') return null;
  const to = tashkentDate(now);
  return { from: addDays(to, -(Number(period) - 1)), to };
}

/** «08.01–14.01.2027»; yil har xil bo'lsa — «26.12.2026–01.01.2027». */
export function periodLabel(range: PeriodRange): string {
  const [fy, fm, fd] = range.from.split('-');
  const [ty, tm, td] = range.to.split('-');
  return fy === ty ? `${fd}.${fm}–${td}.${tm}.${ty}` : `${fd}.${fm}.${fy}–${td}.${tm}.${ty}`;
}

/**
 * Ushlov kuni — Toshkent kunlari farqi (dizayn: 14.01 da ushlangan — 14.01 «1-kun», 11.02 «28-kun», 14.02 «31-kun»).
 */
export function holdDay(heldAt: string, now = Date.now()): number {
  const start = Date.parse(`${tashkentDate(Date.parse(heldAt))}T00:00:00Z`);
  const today = Date.parse(`${tashkentDate(now)}T00:00:00Z`);
  return Math.max(1, Math.floor((today - start) / DAY_MS));
}

/** TZ 7: haq 30 kungacha ushlanadi; 28-kundan muddat yaqin, 30 dan keyin — qaror kerak. */
export const HOLD_LIMIT_DAYS = 30;
export const HOLD_NEAR_DAYS = 28;

/** Tekshiruv har soatda (cron EVERY_HOUR): taklif `lastCheckAt` kelmasa — joriy soat boshi. */
export function lastHourlyCheck(now = Date.now()): number {
  return now - (now % (60 * 60 * 1000));
}
