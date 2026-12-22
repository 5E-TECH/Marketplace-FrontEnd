import type { ElchiForecast, ForecastDay, ForecastDispatch, ForecastRegion } from '../model/forecastTypes';

/**
 * Elchi prognozi qoidalari (FE-79, ELC-7): prognoz va kunlik yuborish serverda (BE-101); ekran faqat oxirgi yuborish
 * holatini, viloyat qatorlarini (kunlar bo'yicha) va eng band viloyatni aniqlaydi — sonlarni qayta hisoblamaydi.
 */

/**
 * Sahifadagi yuborish holati — tarixdagi eng yangi qator (kunga bitta) va bugungi Toshkent kuni bo'yicha:
 * - `failed` — oxirgi qator `FAILED` (urinishlar tugadi, adminlarga xabar berildi) — qaysi kun bo'lmasin;
 * - `pending` — oxirgi qator `PENDING` (yuborilmoqda yoki qayta urinish kutilmoqda);
 * - `sent` / `skipped` — bugungi qator: yuborildi / kanal o'chiq (saqlandi, Elchi'ga yuborilmadi);
 * - `waiting` — bugungi qator hali yo'q (server belgilangan vaqtda yaratadi);
 * - `none` — tarix bo'sh.
 */
export type DispatchState = 'sent' | 'skipped' | 'pending' | 'failed' | 'waiting' | 'none';

export function dispatchState(latest: ForecastDispatch | null | undefined, today: string): DispatchState {
  if (!latest) return 'none';
  if (latest.status === 'FAILED') return 'failed';
  if (latest.status === 'PENDING') return 'pending';
  if (latest.date !== today) return 'waiting';
  return latest.status === 'SENT' ? 'sent' : 'skipped';
}

/** Qo'lda qayta yuborish (taklif) — faqat `FAILED` kunda. */
export const canRetry = (state: DispatchState) => state === 'failed';

export interface RegionRow {
  regionSoato: string;
  regionName: string | null;
  /** `forecast.days` tartibida; viloyat shu kunda bo'lmasa — null. */
  cells: Array<ForecastRegion | null>;
  /** Kunlar bo'yicha prognozlar yig'indisi. */
  total: number;
}

/**
 * Viloyat × kun qatorlari: server har kunda bir xil viloyatlarni beradi (SOATO tartibida); ekran ko'pidan ozga
 * (kunlar jami bo'yicha, teng bo'lsa — SOATO) tartiblaydi. Biror kunda yo'q viloyat — bo'sh katak.
 */
export function regionRows(days: readonly ForecastDay[]): RegionRow[] {
  const rows = new Map<string, RegionRow>();
  days.forEach((day, index) => {
    for (const region of day.regions) {
      let row = rows.get(region.regionSoato);
      if (!row) {
        row = { regionSoato: region.regionSoato, regionName: region.regionName, cells: days.map(() => null), total: 0 };
        rows.set(region.regionSoato, row);
      }
      row.regionName ??= region.regionName;
      row.cells[index] = region;
      row.total += region.forecast;
    }
  });
  return [...rows.values()].sort((a, b) => b.total - a.total || a.regionSoato.localeCompare(b.regionSoato));
}

/** Kunlar jami (server `day.total` lari yig'indisi). */
export const forecastTotal = (forecast: Pick<ElchiForecast, 'days'>) => forecast.days.reduce((sum, day) => sum + day.total, 0);

/** Ertangi kundagi tasdiqlangan, hali Elchi'ga topshirilmagan buyurtmalar. */
export const pendingOf = (day: ForecastDay | undefined) => (day ? day.regions.reduce((sum, region) => sum + region.pending, 0) : 0);

/** Eng band viloyat (qatorlar allaqachon tartiblangan) — prognozi 0 bo'lsa yo'q. */
export const busiestRegion = (rows: readonly RegionRow[]): RegionRow | null => (rows[0] && rows[0].total > 0 ? rows[0] : null);

/** Kuniga o'rtacha (butun): jami / kunlar. */
export const dailyAverage = (total: number, days: number) => (days ? Math.round(total / days) : 0);

/** `YYYY-MM-DD` → hafta kuni (0 — yakshanba). */
export const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();

/** «22.12» */
export const shortDay = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}`;

/** «22.12.2026» */
export const fullDay = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}.${day.slice(0, 4)}`;
