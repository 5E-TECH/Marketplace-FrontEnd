import type { FinanceRow, MetricsRow } from '../model/metricsTypes';
import { periodLength } from './period';

/**
 * TZ 9-bo'lim: platforma 12 ko'rsatkich bilan boshqariladi; maqsadlar — TZ 1 «Maqsadlar jadvali» (6 va 12-oy). Qiymat —
 * faqat serverdan (BE-46), frontend faqat maqsad bilan solishtiradi (holat belgisi).
 */

export type IndicatorId =
  | 'dailySales'
  | 'firstCall'
  | 'validRate'
  | 'approveRate'
  | 'saleRate'
  | 'lostRate'
  | 'upsellRate'
  | 'averageCheck'
  | 'epc'
  | 'contribution'
  | 'reconciliationDiff'
  | 'withdrawalTime';

/** Maqsadda · Maqsaddan past · Hali yo‘q (qiymat yo'q) · 2-bosqich · Farq bor (sverka) · belgisiz. */
export type IndicatorStatus = 'ok' | 'low' | 'none' | 'stage2' | 'diff' | null;

interface Target {
  /** `min` — kamida (≥), `max` — ko'pi bilan (≤), `zero` — aynan 0. */
  kind: 'min' | 'max' | 'zero';
  value: number;
}

/** 12-oy maqsadlari (admin-panel «Maqsad, 12-oy»). EPC — «Raqobatchi offerlardan yuqori» (son emas), upsell — 2-bosqich. */
export const TARGETS_12: Partial<Record<IndicatorId, Target>> = {
  dailySales: { kind: 'min', value: 3000 },
  firstCall: { kind: 'max', value: 5 },
  validRate: { kind: 'min', value: 85 },
  approveRate: { kind: 'min', value: 50 },
  saleRate: { kind: 'min', value: 74 },
  lostRate: { kind: 'max', value: 10 },
  upsellRate: { kind: 'min', value: 15 },
  averageCheck: { kind: 'min', value: 250_000 },
  contribution: { kind: 'min', value: 9000 },
  reconciliationDiff: { kind: 'zero', value: 0 },
  withdrawalTime: { kind: 'max', value: 24 },
};

/** 6-oy maqsadlari (nazoratchi-panel: «Maqsad, 6-oy: ≤ 10 daqiqa»). */
export const TARGETS_6: Partial<Record<IndicatorId, Target>> = {
  firstCall: { kind: 'max', value: 10 },
  approveRate: { kind: 'min', value: 45 },
  saleRate: { kind: 'min', value: 68 },
};

export const INDICATOR_ORDER: readonly IndicatorId[] = [
  'dailySales', 'firstCall', 'validRate', 'approveRate', 'saleRate', 'lostRate',
  'upsellRate', 'averageCheck', 'epc', 'contribution', 'reconciliationDiff', 'withdrawalTime',
];

/** Upsell (TZ 9, 7-qator) — 12-qoida tasdiqlanmagan, BE-46 da yo'q: 2-bosqich. */
export const STAGE_TWO: ReadonlySet<IndicatorId> = new Set(['upsellRate']);

export function meetsTarget(target: Target, value: number): boolean {
  if (target.kind === 'zero') return value === 0;
  return target.kind === 'min' ? value >= target.value : value <= target.value;
}

/** Kunlik sotuv: bir kunda — yetkazilganlar, davrda — kuniga o'rtacha (maqsad «3 000 / kun»). */
export function dailySalesValue(row: Pick<MetricsRow, 'delivered'>, from: string, to: string): number {
  const days = periodLength(from, to);
  return days > 1 ? Math.round(row.delivered / days) : row.delivered;
}

/** Ko'rsatkich qiymati serverdan (null — hali hisoblanmagan: maxraj 0 yoki moliya qismi yo'q). */
export function indicatorValue(id: IndicatorId, totals: MetricsRow, finance: FinanceRow | null, from: string, to: string): number | null {
  switch (id) {
    case 'dailySales':
      return dailySalesValue(totals, from, to);
    case 'firstCall':
      return totals.firstCallMedianMinutes;
    case 'validRate':
      return totals.validLeadRate;
    case 'approveRate':
      return totals.approveRate;
    case 'saleRate':
      return totals.saleRate;
    case 'lostRate':
      return totals.lostLeadRate;
    case 'upsellRate':
      return null;
    case 'averageCheck':
      return totals.averageCheck;
    case 'epc':
      return totals.epc;
    case 'contribution':
      return finance?.contributionPerSale ?? null;
    case 'reconciliationDiff':
      return finance ? finance.reconciliationDiff : null;
    case 'withdrawalTime':
      return finance?.withdrawalMedianHours ?? null;
  }
}

export function indicatorStatus(id: IndicatorId, value: number | null, targets: Partial<Record<IndicatorId, Target>> = TARGETS_12): IndicatorStatus {
  if (STAGE_TWO.has(id)) return 'stage2';
  const target = targets[id];
  if (!target) return null;
  if (value === null) return id === 'contribution' ? null : 'none';
  if (target.kind === 'zero') return value === 0 ? 'ok' : 'diff';
  return meetsTarget(target, value) ? 'ok' : 'low';
}

/** «12 ko‘rsatkichdan 5 tasi maqsadda» — faqat qiymati bor va maqsadga yetgani. */
export const countOnTarget = (statuses: readonly IndicatorStatus[]) => statuses.filter((status) => status === 'ok').length;
