import { addDays } from '../../../shared/lib/tashkentTime';
import type { OperatorStatsRow } from '../../staff/model/operatorTypes';
import type { OperatorDayStats, OperatorPeriodStats, OperatorTodayStats, ProfilePeriod, TeamTodayStats } from '../model/operatorProfileTypes';

/** Butun foiz; maxraj 0 — null («—»). Backend formulasi: `Math.round(part * 100 / whole)` (29 / 200 — 15). */
export function percentOf(part: number | null | undefined, whole: number | null | undefined): number | null {
  if (part == null || whole == null || whole <= 0) return null;
  return Math.round((part * 100) / whole);
}

/** Rad foizi (p-n3 §2.2 [taklif] 1): mijoz olmadi / (oldi + olmadi) — faqat yakunlangan buyurtmalar. */
export function refusalRate(stats: { received: number; refused: number } | null | undefined): number | null {
  return stats ? percentOf(stats.refused, stats.received + stats.refused) : null;
}

/** Jamoa o'rtachasi bilan taqqoslash: belgi faqat «yuqori / yuqori emas» («ancha» chegarasi TZ'da yo'q). */
export function teamComparison(rate: number | null, teamRate: number | null): 'above' | 'notAbove' | null {
  if (rate === null || teamRate === null) return null;
  return rate > teamRate ? 'above' : 'notAbove';
}

/** Davr: oxirgi 7 kun (bugun bilan) yoki undan oldingi 7 kun — Toshkent sanalari. */
export function periodRange(period: ProfilePeriod, today: string): { from: string; to: string } {
  const to = period === 'prev7' ? addDays(today, -7) : today;
  return { from: addDays(to, -6), to };
}

const dotted = (date: string) => date.split('-').reverse().join('.');

/** «14.01.2027» */
export const fullDay = (date: string) => dotted(date);

/** «10.01» */
export const shortDay = (date: string) => dotted(date).slice(0, 5);

/** «08.01–14.01.2027»; yil almashsa — «29.12.2026–04.01.2027». */
export function rangeLabel(from: string, to: string): string {
  return from.slice(0, 4) === to.slice(0, 4) ? `${shortDay(from)}–${fullDay(to)}` : `${fullDay(from)}–${fullDay(to)}`;
}

/** Hafta kuni (0 — yakshanba) Toshkent sanasidan. */
export const weekdayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();

/** Jadval qatorlari: davrning har kuni, yangisi tepada; backend bermagan kun — `null` («—»). */
export function dayRows(stats: OperatorPeriodStats | null | undefined, range: { from: string; to: string }): Array<{ date: string; day: OperatorDayStats | null }> {
  const byDate = new Map((stats?.days ?? []).map((day) => [day.date, day]));
  const rows: Array<{ date: string; day: OperatorDayStats | null }> = [];
  for (let date = range.to; date >= range.from; date = addDays(date, -1)) rows.push({ date, day: byDate.get(date) ?? null });
  return rows;
}

/** Ish kuni bo'lmagan kunlar — sarlavha izohi «10.01 — dam olish». */
export const daysOff = (stats: OperatorPeriodStats | null | undefined) => (stats?.days ?? []).filter((day) => !day.workday).map((day) => day.date).sort().reverse();

export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

/** Zaxira: profil taklifi yo'q — «Bugun» `/supervisor/metrics` operator qatoridan (BE-55; suhbatlar soni yo'q — null). */
export function todayFromStatsRow(row: OperatorStatsRow | null | undefined): OperatorTodayStats | null {
  if (!row) return null;
  return {
    attempts: row.attempts,
    answered: row.answered ?? null,
    confirmed: row.confirmed,
    valid: row.valid,
    firstCallMedianMinutes: row.firstCallMedianMinutes,
    upsellRate: null,
    bonusAmount: null,
  };
}

/** Jamoa bugun (zaxira): tasdiq va yaroqli yig'indisi, birinchi qo'ng'iroq — operatorlar medianalarining medianasi. */
export function teamFromStatsRows(rows: readonly OperatorStatsRow[] | null | undefined): TeamTodayStats | null {
  if (!rows?.length) return null;
  return {
    confirmed: rows.reduce((sum, row) => sum + row.confirmed, 0),
    valid: rows.reduce((sum, row) => sum + row.valid, 0),
    firstCallMedianMinutes: median(rows.map((row) => row.firstCallMedianMinutes).filter((value): value is number => value !== null)),
  };
}

/**
 * «Ma’lumot kam» (holatlar 4): operator hali kirmagan yoki bugun ham, davrda ham urinish va qo'ng'iroq yo'q.
 * Noma'lum (null) qiymat bo'yicha xulosa qilinmaydi — taklif endpointi yo'q bo'lsa bloklar «—» bilan qoladi.
 */
export function isSparse({ neverLoggedIn, todayAttempts, periodAttempts, callsTotal }: {
  neverLoggedIn: boolean;
  todayAttempts: number | null;
  periodAttempts: number | null;
  callsTotal: number | null;
}): boolean {
  if (neverLoggedIn) return true;
  return todayAttempts === 0 && periodAttempts === 0 && callsTotal === 0;
}
