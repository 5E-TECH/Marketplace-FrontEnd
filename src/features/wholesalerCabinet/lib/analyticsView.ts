import { addDays } from '../../../shared/lib/tashkentTime';
import type {
  AnalyticsRegion, AnalyticsTotal, AnalyticsWeek, RejectReasonKey, StaleLot, StaleLotReturnRequest, WholesalerAnalytics,
} from '../model/analyticsTypes';

/**
 * «Sotuv tahlili» va «Sekin sotilayotgan tovar» sof qoidalari (FE-76). Sahifa o'zi sanamaydi: hamma son — server
 * javobidan; bu yerda faqat davr, holat va ko'rinish.
 */

/** Davr — Toshkent haftalari: joriy hafta (bugungacha) va undan oldingi N − 1 hafta. 52 hafta ≤ 366 kun (backend chegarasi). */
export const ANALYTICS_WEEKS = [4, 12, 26, 52] as const;
export type AnalyticsWeeks = (typeof ANALYTICS_WEEKS)[number];
export const DEFAULT_WEEKS: AnalyticsWeeks = 12;

export const isAnalyticsWeeks = (value: unknown): value is AnalyticsWeeks =>
  (ANALYTICS_WEEKS as readonly unknown[]).includes(value);

const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** Shu kunning Toshkent haftasi dushanbasi (backend `wholesalerAnalyticsWeek` bilan bir xil). */
export function mondayOf(day: string): string {
  const sinceMonday = (new Date(dayMs(day)).getUTCDay() + 6) % 7;
  return addDays(day, -sinceMonday);
}

export function weeksRange(weeks: AnalyticsWeeks, today: string): { from: string; to: string } {
  return { from: addDays(mondayOf(today), -7 * (weeks - 1)), to: today };
}

/** Yakunlangan buyurtmalar — sotilish foizining maxraji (yetkazildi + mijoz olmadi). */
export const closedOf = (row: Pick<AnalyticsTotal, 'delivered' | 'refused'>) => row.delivered + row.refused;

/**
 * «Ma’lumot kam» (TC2): davrda 10 tadan kam buyurtma yakunlangan — sotilish foizi tasodifiy bo'lishi mumkin, sahifa
 * ogohlantiradi (sonlar baribir ko'rinadi). Davrda buyurtma umuman yo'q — «bo'sh».
 */
export const LOW_DATA_CLOSED = 10;
export type AnalyticsState = 'empty' | 'sparse' | 'full';

export function analyticsState(total: AnalyticsTotal): AnalyticsState {
  if (total.orders === 0) return 'empty';
  return closedOf(total) < LOW_DATA_CLOSED ? 'sparse' : 'full';
}

/** CSV qatori — bitta jadval: jami, viloyatlar, haftalar va rad sabablari («Bo‘lim» ustuni bilan). */
export interface AnalyticsCsvRow {
  section: string;
  name: string;
  orders: number | null;
  delivered: number | null;
  refused: number | null;
  saleRate: number | null;
  rejects: number | null;
  share: number | null;
}

export interface AnalyticsCsvLabels {
  sections: { total: string; region: string; week: string; reason: string };
  total: string;
  region: (row: AnalyticsRegion) => string;
  week: (row: AnalyticsWeek) => string;
  reason: (key: RejectReasonKey) => string;
}

const counts = (row: Pick<AnalyticsTotal, 'delivered' | 'refused' | 'saleRate'> & { orders: number }) => ({
  orders: row.orders, delivered: row.delivered, refused: row.refused, saleRate: row.saleRate, rejects: null, share: null,
});

export function analyticsCsvRows(data: WholesalerAnalytics, labels: AnalyticsCsvLabels): AnalyticsCsvRow[] {
  return [
    { section: labels.sections.total, name: labels.total, ...counts(data.total) },
    ...data.regions.map((row) => ({ section: labels.sections.region, name: labels.region(row), ...counts(row) })),
    ...data.weeks.map((row) => ({ section: labels.sections.week, name: labels.week(row), ...counts(row) })),
    ...data.rejectReasons.items.map((row) => ({
      section: labels.sections.reason, name: labels.reason(row.reason),
      orders: null, delivered: null, refused: null, saleRate: null, rejects: row.count, share: row.share,
    })),
  ];
}

// ── Sekin sotilayotgan tovar (OMB-8) ────────────────────────────────────────

/**
 * Ochiq qaytarib olish so'rovi (`REQUESTED` — admin hali kun belgilamagan, `SCHEDULED` — olib ketish kuni bor). Backend
 * faqat ochiq so'rovni beradi; boshqa holat kelsa ham partiya «so'rovsiz» sanaladi.
 */
export function openRequestOf(lot: Pick<StaleLot, 'returnRequest'>): StaleLotReturnRequest | null {
  const request = lot.returnRequest;
  return request && (request.status === 'REQUESTED' || request.status === 'SCHEDULED') ? request : null;
}

export interface StaleSummary {
  lots: number;
  units: number;
  /** Ochiq qaytarib olish so'rovi bor partiyalar. */
  requested: number;
}

export function staleSummary(items: readonly StaleLot[]): StaleSummary {
  return {
    lots: items.length,
    units: items.reduce((sum, item) => sum + item.onHand, 0),
    requested: items.filter((item) => openRequestOf(item) !== null).length,
  };
}

/** «Qaytarib olish» tugmasi faqat ochiq so'rovi yo'q va qoldig'i bor partiyada (backend: ochiq so'rov — 409). */
export const canRequestReturn = (lot: Pick<StaleLot, 'returnRequest' | 'onHand'>) => openRequestOf(lot) === null && lot.onHand > 0;

/** Mahsulot filtri: ro'yxatdagi mahsulotlar, birinchi uchragan tartibda (ro'yxat sotuvsiz kunlar bo'yicha saralangan). */
export function staleProducts(items: readonly StaleLot[]): { value: string; label: string }[] {
  const seen = new Map<string, string>();
  for (const item of items) if (!seen.has(item.productId)) seen.set(item.productId, item.productName);
  return [...seen].map(([value, label]) => ({ value, label }));
}
