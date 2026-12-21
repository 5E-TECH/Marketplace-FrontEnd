import { displayName } from '../../../features/staff/lib/staffFormat';
import type { OperatorStatsRow, WorkState } from '../../../features/staff/model/operatorTypes';
import { memberState, type TeamMember } from '../../../features/staff/model/teamTypes';
import { isFreeOperator } from '../../../features/supervisor/lib/queueView';
import type { QueueOperator } from '../../../features/supervisor/model/supervisorTypes';
import { shortPersonName } from '../../../shared/lib/personName';
import { tashkentDate } from '../../../shared/lib/tashkentTime';

/** «Operatorlar ro'yxati» tablari (nazoratchi-operatorlar): Hammasi / Onlayn / Tanaffus / Oflayn. */
export const NOW_FILTERS = ['all', 'ONLINE', 'BREAK', 'OFFLINE'] as const;
export type NowFilter = (typeof NOW_FILTERS)[number];
export const parseNowFilter = (value: string | null): NowFilter => ((NOW_FILTERS as readonly string[]).includes(value ?? '') ? value as NowFilter : 'all');

/** Qo'ng'iroq vaqti (3-qoida): 09:00–21:00 — undan tashqarida «Onlayn operator yo‘q» izohi boshqacha. */
export const WORK_START_HOUR = 9;
export const WORK_END_HOUR = 21;

export interface NowRow {
  id: string;
  name: string;
  operator: QueueOperator;
  stats: OperatorStatsRow | null;
}

const STATE_ORDER: Record<WorkState, number> = { ONLINE: 0, BREAK: 1, OFFLINE: 2 };
const time = (value: string | null | undefined) => (value ? Date.parse(value) : Number.NaN);

/** Holat bugun o'zgarganmi (Toshkent kuni): «Oflayn · 14:20 dan» yoki «bugun kirmagan». */
export const sinceToday = (operator: QueueOperator, now: number) => {
  const at = time(operator.since);
  return !Number.isNaN(at) && tashkentDate(at) === tashkentDate(now);
};

/**
 * Qatorlar: jamoa bo'lsa — faqat jamoadagi ishlay oladigan operatorlar (bloklangan va nofaol — ro'yxatda yo'q);
 * jonli holati kelmagan a'zo — oflayn. Tartib: onlayn, tanaffus, oflayn (bugun chiqqanlar avval); ichida — manba tartibi.
 */
export function buildNowRows(
  operators: readonly QueueOperator[],
  members: readonly TeamMember[] | null,
  stats: readonly OperatorStatsRow[] | null | undefined,
  now: number,
  /** Holati hozirgina o'zgargan operator — oldingi holati bo'yicha joyida qoladi (TC2 kadri: qator sakramaydi). */
  rankState?: (id: string) => WorkState | null,
): { rows: NowRow[]; blocked: string[] } {
  const statsById = new Map((stats ?? []).map((row) => [row.operatorId, row]));
  const team = members?.filter((member) => member.user.role === 'OPERATOR_LEAD') ?? [];
  const blocked = team.filter((member) => memberState(member) === 'BLOCKED').map((member) => shortPersonName(displayName(member.user)));
  const working = team.filter((member) => !['BLOCKED', 'INACTIVE'].includes(memberState(member)));
  const allowed = team.length ? new Set(working.map((member) => member.user.id)) : null;
  const live = operators.filter((item) => !allowed || allowed.has(item.operatorId));
  const seen = new Set(live.map((item) => item.operatorId));
  const missing: QueueOperator[] = working.filter((member) => !seen.has(member.user.id)).map((member) => ({
    operatorId: member.user.id,
    name: shortPersonName(displayName(member.user)),
    state: 'OFFLINE',
    since: null,
    activeBookings: 0,
    maxBookings: 5,
    scheduledCalls: 0,
    activity: null,
  }));
  const rows = [...live, ...missing].map((operator) => ({ id: operator.operatorId, name: operator.name, operator, stats: statsById.get(operator.operatorId) ?? null }));
  const rank = (row: NowRow) => {
    const state = rankState?.(row.id) ?? row.operator.state;
    return STATE_ORDER[state] * 2 + (state === 'OFFLINE' && !sinceToday(row.operator, now) ? 1 : 0);
  };
  return { rows: rows.map((row, index) => ({ row, index })).sort((a, b) => rank(a.row) - rank(b.row) || a.index - b.index).map((item) => item.row), blocked };
}

export const matchesNowFilter = (row: NowRow, filter: NowFilter) => filter === 'all' || row.operator.state === filter;

export interface NowCounts {
  total: number;
  online: number;
  onBreak: number;
  offline: number;
  free: number;
  busy: number;
}

export function nowCounts(rows: readonly NowRow[]): NowCounts {
  const online = rows.filter((row) => row.operator.state === 'ONLINE');
  const free = online.filter((row) => isFreeOperator(row.operator)).length;
  return {
    total: rows.length,
    online: online.length,
    onBreak: rows.filter((row) => row.operator.state === 'BREAK').length,
    offline: rows.filter((row) => row.operator.state === 'OFFLINE').length,
    free,
    busy: online.length - free,
  };
}

/** «Hozir» kartasi guruhlari: suhbatda, qo'ng'iroq boshlanmoqda, natija kiritmoqda, lid kutmoqda (bo'sh onlayn). */
export type ActivityGroup = 'talking' | 'dialing' | 'wrapUp' | 'waiting';
export const ACTIVITY_GROUPS: readonly ActivityGroup[] = ['talking', 'dialing', 'wrapUp', 'waiting'];

export function activityGroup(operator: QueueOperator): ActivityGroup | null {
  if (operator.state !== 'ONLINE') return null;
  switch (operator.activity?.kind) {
    case 'IN_CALL': return 'talking';
    case 'RINGING':
    case 'CONNECTING': return 'dialing';
    case 'WRAP_UP': return 'wrapUp';
    default: return 'waiting';
  }
}

export interface TeamTotals {
  bookings: number;
  scheduled: number;
  /** Ko'rsatkichlar kelmagan bo'lsa — null («—»). */
  attempts: number | null;
  confirmed: number | null;
  valid: number | null;
  sold: number | null;
  shipped: number | null;
  /**
   * Jamoa medianasi — jadvaldagi operatorlar medianalarining medianasi. Backend `leads.totals` butun jamoa bo'yicha
   * (bloklangan va nofaol a'zolar bilan), jadval qatorlari esa faqat ishlay oladiganlar — jami qatori qatorlardan yig'iladi.
   */
  firstCallMedian: number | null;
}

const sum = (values: number[]) => (values.length ? values.reduce((total, value) => total + value, 0) : null);

export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

export function teamTotals(rows: readonly NowRow[]): TeamTotals {
  const stats = rows.map((row) => row.stats).filter((row): row is OperatorStatsRow => row !== null);
  const pick = (read: (row: OperatorStatsRow) => number | null | undefined) => sum(stats.map(read).filter((value): value is number => typeof value === 'number'));
  return {
    bookings: rows.reduce((total, row) => total + (row.operator.state === 'OFFLINE' ? 0 : row.operator.activeBookings), 0),
    scheduled: rows.reduce((total, row) => total + row.operator.scheduledCalls, 0),
    attempts: pick((row) => row.attempts),
    confirmed: pick((row) => row.confirmed),
    valid: pick((row) => row.valid),
    sold: pick((row) => row.sold),
    shipped: pick((row) => row.shipped),
    firstCallMedian: median(stats.map((row) => row.firstCallMedianMinutes).filter((value): value is number => value !== null)),
  };
}

/** Foiz: «41%» (maxraj 0 — null). Backend formulasi (`Math.round(part * 100 / whole)`) — «Statistikam» bilan bir xil yaxlitlash. */
export const percent = (part: number | null | undefined, whole: number | null | undefined) => (part != null && whole ? Math.round((part * 100) / whole) : null);
