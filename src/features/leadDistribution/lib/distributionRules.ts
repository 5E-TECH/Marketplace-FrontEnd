import { shortPersonName } from '../../../shared/lib/personName';
import {
  SELECTED_MAX,
  type DistributionMode,
  type DistributionOperator,
  type StreamDistribution,
  type StreamDistributionInput,
} from '../model/distributionTypes';

/** Kiritilayotgan tanlov: rejim va SELECTED operatorlari (OWN da lidni sotuvchining hamma o'z operatori oladi). */
export interface DistributionDraftValue {
  mode: DistributionMode;
  selected: DistributionOperator[];
}

/** Server ismni bermasa (identity da yo'q) — ID bilan. */
export const operatorName = (operator: Pick<DistributionOperator, 'id' | 'name'>) => operator.name?.trim() || `ID ${operator.id}`;

/** Faol operatorlar to'plami (`GET /affiliate/distribution-operators`); ro'yxat hali yo'q — `null` (ogohlantirish chiqmaydi). */
export const activeIdsOf = (operators: readonly DistributionOperator[] | null | undefined): ReadonlySet<string> | null =>
  operators ? new Set(operators.map((item) => item.id)) : null;

/**
 * TC2: tanlangan, lekin faol operatorlar ro'yxatida yo'q (bloklangan, o'chirilgan) — lid ololmaydi. Backend uni tanlovda
 * qoldiradi; muddat o'tgach lid umumiy navbatga o'tadi (lid yo'qolmaydi).
 */
export const inactiveOperators = (selected: readonly DistributionOperator[], activeIds: ReadonlySet<string> | null) =>
  activeIds ? selected.filter((item) => !activeIds.has(item.id)) : [];

/** Hamma tanlangan operator lid ololmaydi — lidlar muddatdan keyin umumiy navbatga tushadi. */
export const allInactive = (selected: readonly DistributionOperator[], activeIds: ReadonlySet<string> | null) =>
  selected.length > 0 && inactiveOperators(selected, activeIds).length === selected.length;

/** Saqlab bo'lmaydigan tanlov (backend ham 400 qaytaradi): operatorsiz, chegaradan ko'p, faol bo'lmagan operator bilan. */
export type DraftProblem = 'NO_OPERATOR' | 'TOO_MANY' | 'INACTIVE' | null;

export function draftProblem(draft: DistributionDraftValue, activeIds: ReadonlySet<string> | null): DraftProblem {
  if (draft.mode !== 'SELECTED') return null;
  if (!draft.selected.length) return 'NO_OPERATOR';
  if (draft.selected.length > SELECTED_MAX) return 'TOO_MANY';
  return inactiveOperators(draft.selected, activeIds).length ? 'INACTIVE' : null;
}

/** Yuboriladigan tana: `operatorIds` faqat SELECTED da (ALL va OWN da backend 400), takrorlar olib tashlanadi. */
export function distributionBody(draft: DistributionDraftValue): StreamDistributionInput {
  return draft.mode === 'SELECTED' ? { mode: 'SELECTED', operatorIds: [...new Set(draft.selected.map((item) => item.id))] } : { mode: draft.mode };
}

export function sameDraft(a: DistributionDraftValue, b: DistributionDraftValue): boolean {
  if (a.mode !== b.mode) return false;
  if (a.mode !== 'SELECTED') return true;
  const left = [...new Set(a.selected.map((item) => item.id))].sort();
  const right = [...new Set(b.selected.map((item) => item.id))].sort();
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

export const draftOf = (server: StreamDistribution): DistributionDraftValue => ({
  mode: server.mode,
  selected: server.mode === 'SELECTED' ? server.operators : [],
});

/** Sahifalar ro'yxatidagi qisqa holat (mezon 1). */
export interface DistributionSummary {
  mode: DistributionMode;
  /** SELECTED — tanlanganlar, OWN — sotuvchining o'z operatorlari. */
  names: string[];
  /** Tanlangan, lekin lid ololmaydigan operatorlar soni (TC2). */
  inactive: number;
  /** OWN, lekin amalda umumiy navbat: rejim sozlamada o'chiq yoki o'z operatori yo'q (backend shunday beradi). */
  ownOff: boolean;
}

export const DEFAULT_SUMMARY: DistributionSummary = { mode: 'ALL', names: [], inactive: 0, ownOff: false };

/**
 * Server taqsimotni bermasa (`null` — BE-82 gacha bo'lgan backend) — umumiy navbat: lid haqiqatan ham shu yerga tushadi
 * (mezon 3).
 */
export function summaryOf(distribution: StreamDistribution | null | undefined, operators: readonly DistributionOperator[] | null | undefined): DistributionSummary {
  if (!distribution) return DEFAULT_SUMMARY;
  if (distribution.mode === 'SELECTED') {
    return {
      mode: 'SELECTED',
      names: distribution.operators.map(operatorName),
      inactive: inactiveOperators(distribution.operators, activeIdsOf(operators)).length,
      ownOff: false,
    };
  }
  if (distribution.mode === 'OWN') {
    const own = operators ? operators.filter((item) => item.own) : null;
    return { mode: 'OWN', names: (own ?? []).map(operatorName), inactive: 0, ownOff: !distribution.ownModeEnabled || own?.length === 0 };
  }
  return DEFAULT_SUMMARY;
}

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
