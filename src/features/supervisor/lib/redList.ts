import { getApiErrorCode, getApiErrorStatus, isConnectionError } from '../../../shared/api/apiError';
import type { QueueOperator, RedList, RedListItem } from '../model/supervisorTypes';

/**
 * Qizil ro'yxat (FE-21, nazoratchi-qizil): tablar, mahsulot filtri, o'tkazish uchun operatorlar, xato turi va
 * daqiqalik o'zgarish («14:38 · L-1255 ro‘yxatdan chiqdi»).
 */

export const RED_TABS = ['all', 'new', 'overdue'] as const;
export type RedTab = (typeof RED_TABS)[number];

export const parseRedTab = (value: string | null): RedTab => ((RED_TABS as readonly string[]).includes(value ?? '') ? value as RedTab : 'all');

export const inRedTab = (item: RedListItem, tab: RedTab) =>
  tab === 'all' || (tab === 'new' ? item.reason === 'NEW_WAITING' : item.reason === 'CALLBACK_OVERDUE');

/** Mahsulot filtri variantlari — ro'yxatdagi mahsulotlar (nom bo'yicha). */
export function redProducts(items: readonly RedListItem[] | undefined): Array<{ id: string; name: string }> {
  const seen = new Map<string, string>();
  for (const item of items ?? []) if (item.productId && !seen.has(item.productId)) seen.set(item.productId, item.productName || item.productId);
  return [...seen].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'uz'));
}

/** Eng uzoq kutgani tepada (backend tartibi `since` ↑; mock yoki eski javob boshqacha bo'lsa ham). */
export const sortRedItems = (items: readonly RedListItem[]) =>
  [...items].sort((a, b) => Date.parse(a.since) - Date.parse(b.since) || a.leadId.localeCompare(b.leadId));

// ── O'tkazish ────────────────────────────────────────────────────────────────────

/** Bo'sh bron joyi: chegara − faol bronlar. */
export const freeSlots = (operator: QueueOperator) => Math.max(0, operator.maxBookings - operator.activeBookings);

/** Hozir bo'sh (natija kiritmoqda yoki kutmoqda) operator oldinroq — lidga tezroq qo'ng'iroq qiladi. */
const ACTIVITY_RANK: Record<string, number> = { IDLE: 0, WRAP_UP: 1 };
const activityRank = (operator: QueueOperator) => (operator.activity ? ACTIVITY_RANK[operator.activity.kind] ?? 2 : 0);

export interface TransferTargets {
  /** Onlayn operatorlar: bronlari kami tepada, keyin bo'shrog'i (taklif tartibi). */
  online: QueueOperator[];
  onBreak: string[];
  offline: string[];
}

/**
 * Kimga o'tkazish mumkin: faqat onlayn operator (BE-35: tanaffus — 409 OPERATOR_ON_BREAK, oflayn — OPERATOR_OFFLINE).
 * Hamma lid bitta operatorda bo'lsa, u ro'yxatda chiqmaydi (o'ziga o'tkazib bo'lmaydi — LEAD_NOT_TRANSFERABLE).
 */
export function transferTargets(operators: readonly QueueOperator[], leads: ReadonlyArray<{ operatorId: string | null }>): TransferTargets {
  const owners = new Set(leads.map((lead) => lead.operatorId ?? ''));
  const owner = owners.size === 1 && leads[0]?.operatorId ? leads[0].operatorId : null;
  const rest = operators.filter((item) => item.operatorId !== owner);
  const online = rest
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.state === 'ONLINE')
    .sort((a, b) => a.item.activeBookings - b.item.activeBookings || activityRank(a.item) - activityRank(b.item) || a.index - b.index)
    .map(({ item }) => item);
  return {
    online,
    onBreak: rest.filter((item) => item.state === 'BREAK').map((item) => item.name),
    offline: rest.filter((item) => item.state === 'OFFLINE').map((item) => item.name),
  };
}

/** Xato turi: dizayndagi matnlar kod bo'yicha (apiError matnlari operatorga yozilgan — bu yerda ishlatilmaydi). */
export type TransferErrorKind = 'OPERATOR_ON_BREAK' | 'OPERATOR_OFFLINE' | 'BOOKING_LIMIT_REACHED' | 'LEAD_NOT_TRANSFERABLE' | 'NETWORK' | 'OTHER';

export function transferErrorKind(error: unknown): TransferErrorKind {
  const code = getApiErrorCode(error);
  if (code === 'OPERATOR_ON_BREAK' || code === 'OPERATOR_OFFLINE' || code === 'BOOKING_LIMIT_REACHED' || code === 'LEAD_NOT_TRANSFERABLE') return code;
  // 404 — lid topilmadi (yopilgan yoki birlashtirilgan): «endi o'tkazilmaydi».
  if (getApiErrorStatus(error) === 404) return 'LEAD_NOT_TRANSFERABLE';
  return isConnectionError(error) ? 'NETWORK' : 'OTHER';
}

// ── Daqiqalik o'zgarish ──────────────────────────────────────────────────────────

export interface RedChange {
  /** Yangi ro'yxat vaqti (`generatedAt`). */
  at: number;
  removed: RedListItem[];
  added: RedListItem[];
  /** Qolganlarining kutish vaqti necha daqiqaga oshdi (median); 0 — aytilmaydi. */
  minutes: number;
}

/**
 * Oldingi va yangi ro'yxat farqi: chiqqan va qo'shilgan lidlar. O'zi o'tkazgan lidlar (`ignore`) hisobga olinmaydi —
 * ular haqida toast chiqqan. Tarkib o'zgarmagan bo'lsa — null.
 */
export function diffRedList(prev: RedList, next: RedList, ignore: ReadonlySet<string> = new Set()): RedChange | null {
  const before = new Map(prev.items.map((item) => [item.leadId, item]));
  const after = new Map(next.items.map((item) => [item.leadId, item]));
  const removed = prev.items.filter((item) => !after.has(item.leadId) && !ignore.has(item.leadId));
  const added = next.items.filter((item) => !before.has(item.leadId));
  if (!removed.length && !added.length) return null;
  return { at: Date.parse(next.generatedAt) || Date.now(), removed, added, minutes: waitGrowth(prev, next) };
}

/** Ikki ro'yxat orasida qolgan lidlarning kutishi necha daqiqaga oshdi (median, manfiy emas). */
export function waitGrowth(prev: RedList, next: RedList): number {
  const before = new Map(prev.items.map((item) => [item.leadId, item.waitingMinutes]));
  const deltas = next.items
    .filter((item) => before.has(item.leadId))
    .map((item) => item.waitingMinutes - (before.get(item.leadId) ?? item.waitingMinutes))
    .sort((a, b) => a - b);
  return deltas.length ? Math.max(0, deltas[Math.floor(deltas.length / 2)]) : 0;
}
