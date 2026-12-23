import type { CountDisplayStatus, CountLine, CountStatus, CountSummary } from '../model/inventoryCountTypes';

/**
 * Inventarizatsiya farqi (OMB-7: «Farq 0.5% dan oshsa ogohlantirish»). Qoida — server bilan bir xil (taklif §3,
 * docs/api-taklif/fe-75-inventarizatsiya.md); frontend server bermagan maydonni shu bilan hisoblaydi.
 *
 * - Qator farqi: `sanaldi − tizimda` (manfiy — kam, musbat — ortiqcha).
 * - Qator foizi: `|farq| ÷ tizimda × 100`. Tizimda 0: sanaldi ham 0 — 0%, aks holda foiz yo‘q (`null`, «tizimda yo‘q»),
 *   bunday qator doim chegaradan oshgan hisoblanadi.
 * - Vazifa foizi: `Σ|farq| ÷ Σtizimda × 100` — kam va ortiqcha bir-birini yopmaydi (mutlaq farq).
 * - «Oshsa»: aniq 0,5% — oshmagan. Butun sonlarda tekshiriladi (`|farq| × 1000 > tizimda × 5`) — kasr xatosi yo‘q.
 */
export const THRESHOLD_PERCENT = 0.5;

/** `|farq| / tizimda > 0,5%` — butun sonlarda. Tizimda 0 va farq bor — oshgan. */
export function exceedsThreshold(expected: number, absDifference: number): boolean {
  if (absDifference <= 0) return false;
  return absDifference * 1000 > expected * THRESHOLD_PERCENT * 10;
}

export function differencePercent(expected: number, absDifference: number): number | null {
  if (absDifference === 0) return 0;
  if (expected <= 0) return null;
  return (absDifference / expected) * 100;
}

export interface LineDifference {
  difference: number;
  percent: number | null;
  over: boolean;
}

/** Sanalgan va tizimdagi son ma'lum bo‘lsa — farq; aks holda `null` (sanash davom etmoqda yoki sanalmagan). */
export function lineDifference(line: Pick<CountLine, 'expected' | 'counted'>): LineDifference | null {
  if (line.expected === null || line.counted === null) return null;
  const difference = line.counted - line.expected;
  const abs = Math.abs(difference);
  return { difference, percent: differencePercent(line.expected, abs), over: exceedsThreshold(line.expected, abs) };
}

/** Tuzatish taklifi: «120 → 118 (−2)»; farq yo‘q yoki noma'lum — `null`. */
export function correctionOf(line: Pick<CountLine, 'expected' | 'counted'>): { from: number; to: number; delta: number } | null {
  const diff = lineDifference(line);
  if (!diff || diff.difference === 0 || line.expected === null || line.counted === null) return null;
  return { from: line.expected, to: line.counted, delta: diff.difference };
}

export function summarize(lines: readonly Pick<CountLine, 'expected' | 'counted'>[]): CountSummary {
  let counted = 0;
  let differenceLines = 0;
  let overLines = 0;
  let expectedTotal = 0;
  let countedTotal = 0;
  let absDifference = 0;
  let netDifference = 0;
  for (const line of lines) {
    if (line.counted !== null) {
      counted += 1;
      countedTotal += line.counted;
    }
    const diff = lineDifference(line);
    if (!diff || line.expected === null) continue;
    expectedTotal += line.expected;
    absDifference += Math.abs(diff.difference);
    netDifference += diff.difference;
    if (diff.difference !== 0) differenceLines += 1;
    if (diff.over) overLines += 1;
  }
  return {
    lines: lines.length,
    counted,
    differenceLines,
    overLines,
    expectedTotal,
    countedTotal,
    absDifference,
    netDifference,
    percent: differencePercent(expectedTotal, absDifference),
    overThreshold: exceedsThreshold(expectedTotal, absDifference),
  };
}

/** Ekrandagi holat: tasdiq kutayotgan va chegaradan oshgan — «Farq > 0,5%». */
export function displayStatus(status: CountStatus, overThreshold: boolean): CountDisplayStatus {
  return status === 'REVIEW' && overThreshold ? 'OVER_THRESHOLD' : status;
}

/**
 * Foiz yozuvi: 2 xonagacha («0,64%», «3,57%», «100%»), o‘zbek va rus — vergul. Chegaradan oshgan, lekin yaxlitlanganda
 * 0,5 ga tushadigan son (199 dan 1 — 0,5025%) 3 xona bilan: «0,503%» — «0,5%» deb ko‘rinib, qizil bo‘lmasin.
 */
export function formatPercent(value: number, language: string, over = false): string {
  const rounded = Math.round(value * 100) / 100;
  const digits = over && rounded <= THRESHOLD_PERCENT ? 3 : 2;
  const text = value.toFixed(digits).replace(/\.?0+$/, '');
  return `${language === 'en' ? text : text.replace('.', ',')}%`;
}

/** «−2», «+3», «0». */
export const signed = (value: number) => (value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : '0');
