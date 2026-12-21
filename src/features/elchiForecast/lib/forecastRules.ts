import { tashkentClock, tashkentDate } from '../../../shared/lib/tashkentTime';
import type { ElchiForecast, ForecastRegion, ForecastSend } from '../model/forecastTypes';

/**
 * Elchi prognozi qoidalari (FE-79, ELC-7): prognoz va yuborish serverda; ekran faqat bugungi yuborish holatini, eng
 * band viloyatni va hafta kunini aniqlaydi.
 */

/**
 * Yuborish holati (bugungi jadval bo'yicha; oxirgi yuborish xato bo'lsa — qaysi kun bo'lmasin, xato):
 * - `sent` — bugun yuborildi; `failed` — oxirgi urinish xato; `pending` — navbatda;
 * - `waiting` — bugungi vaqt hali kelmadi (kechagisi yuborilgan); `late` — jadval vaqti o'tdi, bugun yuborilmagan;
 * - `none` — hali bironta yuborish yo'q.
 */
export type SendState = 'sent' | 'failed' | 'pending' | 'waiting' | 'late' | 'none';

export function sendState(lastSend: ForecastSend | null, scheduleTime: string, now: number): SendState {
  if (!lastSend) return 'none';
  if (lastSend.status === 'FAILED') return 'failed';
  if (lastSend.status === 'PENDING') return 'pending';
  if (lastSend.day === tashkentDate(now)) return 'sent';
  return tashkentClock(now) < scheduleTime ? 'waiting' : 'late';
}

/** Qayta yuborish tugmasi: xato, kechikkan yoki hali yuborilmagan kunda (navbatdagisi bor — yo'q). */
export const canResend = (state: SendState) => state === 'failed' || state === 'late' || state === 'none';

/** 7 kun jami bo'yicha eng band viloyat (teng bo'lsa — ro'yxatdagi birinchi). */
export function busiestRegion(regions: readonly ForecastRegion[]): ForecastRegion | null {
  return regions.reduce<ForecastRegion | null>((best, region) => (!best || region.total > best.total ? region : best), null);
}

/** Kuniga o'rtacha (butun): jami / kunlar. */
export function dailyAverage(forecast: Pick<ElchiForecast, 'total' | 'dates'>): number {
  return forecast.dates.length ? Math.round(forecast.total / forecast.dates.length) : 0;
}

/** `YYYY-MM-DD` → hafta kuni (0 — yakshanba). */
export const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();

/** «22.12» */
export const shortDay = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}`;
