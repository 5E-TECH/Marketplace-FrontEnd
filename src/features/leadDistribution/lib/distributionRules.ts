import { shortPersonName } from '../../../shared/lib/personName';
import {
  DISTRIBUTION_MODES,
  SELECTED_MAX,
  type DistributionMode,
  type DistributionOperator,
  type StreamDistributionInput,
  type StreamDistributionSummary,
} from '../model/distributionTypes';

/** Rejim tanlanmagan sahifa (yoki server taqsimotni hali bermaydi) — lid umumiy navbatda (16-qoida, sukut). */
export const DEFAULT_SUMMARY: StreamDistributionSummary = { mode: 'ALL', operatorCount: 0, operatorNames: [], unavailable: 0 };

const isMode = (value: unknown): value is DistributionMode => (DISTRIBUTION_MODES as readonly unknown[]).includes(value);

/**
 * Sahifa ro'yxatidagi `distribution` (taklif §1). Server bermasa yoki shakli noto'g'ri bo'lsa — umumiy navbat:
 * bu holatda lid haqiqatan ham umumiy navbatga tushadi (backend hali boshqa rejimni bilmaydi).
 */
export function summaryOf(stream: object): StreamDistributionSummary {
  const raw = (stream as { distribution?: unknown }).distribution;
  if (typeof raw !== 'object' || raw === null) return DEFAULT_SUMMARY;
  const value = raw as Partial<Record<keyof StreamDistributionSummary, unknown>>;
  if (!isMode(value.mode)) return DEFAULT_SUMMARY;
  const names = Array.isArray(value.operatorNames) ? value.operatorNames.filter((name): name is string => typeof name === 'string') : [];
  return {
    mode: value.mode,
    operatorCount: typeof value.operatorCount === 'number' ? value.operatorCount : names.length,
    operatorNames: names,
    unavailable: typeof value.unavailable === 'number' ? value.unavailable : 0,
  };
}

/** Saqlab bo'lmaydigan tanlov: tanlangan yoki o'z operatori rejimida operator yo'q, chegaradan ko'p. */
export type DraftProblem = 'NO_OPERATOR' | 'TOO_MANY' | null;

export function draftProblem(draft: StreamDistributionInput): DraftProblem {
  if (draft.mode === 'ALL') return null;
  if (!draft.operatorIds.length) return 'NO_OPERATOR';
  if (draft.mode === 'SELECTED' && draft.operatorIds.length > SELECTED_MAX) return 'TOO_MANY';
  return null;
}

/** Yuboriladigan tana: umumiy navbatda operator ro'yxati bo'sh, takrorlar olib tashlanadi. */
export function distributionBody(draft: StreamDistributionInput): StreamDistributionInput {
  return { mode: draft.mode, operatorIds: draft.mode === 'ALL' ? [] : [...new Set(draft.operatorIds)] };
}

export function sameDraft(a: StreamDistributionInput, b: StreamDistributionInput): boolean {
  if (a.mode !== b.mode) return false;
  if (a.mode === 'ALL') return true;
  const left = [...new Set(a.operatorIds)].sort();
  const right = [...new Set(b.operatorIds)].sort();
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

/** Lid ololmaydigan operatorlar (TC2: «Operator bozordan chiqdi → sozlamada ogohlantirish»). */
export const unavailableOperators = (operators: readonly DistributionOperator[]) => operators.filter((item) => item.availability !== 'ACTIVE');

/**
 * Hamma biriktirilgan operator lid ololmaydi — lidlar umumiy navbatga tushadi (lid yo'qolmaydi). Umumiy navbatda — `false`.
 */
export const fallsBackToQueue = (mode: DistributionMode, operators: readonly DistributionOperator[]) =>
  mode !== 'ALL' && operators.length > 0 && operators.every((item) => item.availability !== 'ACTIVE');

/** Ismlar ro'yxati (karkas-E 1.6 qisqa ism): «Sardor A., Dildora Y.» va ko'p bo'lsa «+2». */
export function namesLine(names: readonly string[], max = 2): string {
  const shown = names.slice(0, max).map(shortPersonName).join(', ');
  return names.length > max ? `${shown} +${(names.length - max).toString()}` : shown;
}

/** Kutish vaqti daqiqada (eng eski lid), bo'lmasa `null`. */
export function waitingMinutes(oldestAt: string | null, now: number): number | null {
  if (!oldestAt) return null;
  const at = Date.parse(oldestAt);
  return Number.isFinite(at) ? Math.max(0, Math.floor((now - at) / 60_000)) : null;
}
