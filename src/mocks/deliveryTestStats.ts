import type { DeliveryTestDifference } from '../features/deliveryTests/model/deliveryTestTypes';

/**
 * BE-102 `delivery-test-stats.ts` (backend dev 5d1d54a) nusxasi — mock hisobot server bilan bir xil son bersin:
 * ulushlar — ikki proporsiya z-testi (p umumiy ulush bilan, 95% oraliq — Wald), bir lidga natija — Welch farqi.
 * p < 0.05 — `SIGNIFICANT`, aks holda `INSUFFICIENT`; kuzatuv yetmasa qiymatlar `null`.
 */
export const SIGNIFICANCE_LEVEL = 0.05;
const Z_95 = 1.959963984540054;

const EMPTY: DeliveryTestDifference = { difference: null, ciLow: null, ciHigh: null, z: null, pValue: null, verdict: 'INSUFFICIENT' };

/** Φ(x): erf ning Abramowitz–Stegun 7.1.26 yaqinlashuvi (backend bilan bir xil). */
export function normalCdf(x: number): number {
  const t = 1 / (1 + (0.3275911 * Math.abs(x)) / Math.SQRT2);
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-(x * x) / 2);
  return x >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}

const twoSidedP = (z: number) => Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(z)))));
const round = (value: number, digits: number) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

function verdictOf(difference: number, se: number, z: number, pValue: number, digits: number): DeliveryTestDifference {
  return {
    difference: round(difference, digits),
    ciLow: round(difference - Z_95 * se, digits),
    ciHigh: round(difference + Z_95 * se, digits),
    z: round(z, 4),
    pValue: round(pValue, 6),
    verdict: pValue < SIGNIFICANCE_LEVEL ? 'SIGNIFICANT' : 'INSUFFICIENT',
  };
}

export function compareProportions(xA: number, nA: number, xB: number, nB: number): DeliveryTestDifference {
  if (nA <= 0 || nB <= 0) return EMPTY;
  const pA = xA / nA;
  const pB = xB / nB;
  const pooled = (xA + xB) / (nA + nB);
  const sePooled = Math.sqrt(pooled * (1 - pooled) * (1 / nA + 1 / nB));
  const seDiff = Math.sqrt((pA * (1 - pA)) / nA + (pB * (1 - pB)) / nB);
  const difference = pA - pB;
  if (sePooled === 0) return { ...EMPTY, difference: 0, ciLow: 0, ciHigh: 0 };
  const z = difference / sePooled;
  return verdictOf(difference, seDiff, z, twoSidedP(z), 4);
}

export interface SampleSums {
  n: number;
  sum: number;
  sumSquares: number;
}

const variance = ({ n, sum, sumSquares }: SampleSums) => (n > 1 ? Math.max(0, (sumSquares - (sum * sum) / n) / (n - 1)) : 0);

export function compareMeans(a: SampleSums, b: SampleSums): DeliveryTestDifference {
  if (a.n < 2 || b.n < 2) return EMPTY;
  const difference = a.sum / a.n - b.sum / b.n;
  const se = Math.sqrt(variance(a) / a.n + variance(b) / b.n);
  if (se === 0) return { ...EMPTY, difference: round(difference, 0) };
  const z = difference / se;
  return verdictOf(difference, se, z, twoSidedP(z), 0);
}
