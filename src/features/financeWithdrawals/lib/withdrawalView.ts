import { shortPersonName } from '../../../shared/lib/personName';
import { addDays, tashkentDate } from '../../../shared/lib/tashkentTime';
import { formatMoneyNbsp } from '../../../shared/ui/MoneyText/formatMoney';
import type { SellerEntry } from '../../selfEmployedReview/model/selfEmployedTypes';
import {
  WITHDRAWAL_STATUSES,
  type CardSystem,
  type SelfEmployedState,
  type Withdrawal,
  type WithdrawalCounts,
  type WithdrawalFilters,
} from '../model/withdrawalTypes';

/**
 * Pul yechish qoidalari (MOL-5, T01:471, BE-32) — sof funksiyalar: holat, ikki tasdiq, JShShIR va balans to'sig'i,
 * 24 soatlik muddat, karta, filtr, median va «So‘nggi amallar». Sahifa va testlar shu yerdan oladi.
 */

/** 5 mln so'mdan katta so'rov — ikki xil xodim tasdiqlaydi (backend `requiredApprovals = 2`). */
export const TWO_APPROVALS_OVER = 5_000_000;
/** To'lov muddati — so'rovdan 24 soat (T01:498, TZ 9). */
export const PAY_LIMIT_MS = 24 * 3_600_000;
/** `withdrawal_min` o'qilmasa — pilot qiymati. */
export const MIN_AMOUNT_FALLBACK = 50_000;
export const MINUS = '−';

/** «390 000»; manfiy — «−3 900». */
export function money(value: number): string {
  return value < 0 ? `${MINUS}${formatMoneyNbsp(Math.abs(value))}` : formatMoneyNbsp(value);
}

export type RowState = 'requested' | 'second' | 'approved' | 'paying' | 'paid' | 'rejected' | 'failed';

/** Ekrandagi holat: 2 tasdiqli so'rov birinchi tasdiqdan keyin ham `REQUESTED` — «Ikkinchi tasdiq kutilmoqda». */
export function rowState(item: Withdrawal): RowState {
  switch (item.status) {
    case 'REQUESTED':
      return item.approvals.length > 0 && item.approvals.length < item.requiredApprovals ? 'second' : 'requested';
    case 'APPROVED':
      return 'approved';
    case 'PAYING':
      return 'paying';
    case 'PAID':
      return 'paid';
    case 'REJECTED':
      return 'rejected';
    default:
      return 'failed';
  }
}

export const needsTwo = (item: Withdrawal) => item.requiredApprovals >= 2;
export const isOpen = (item: Withdrawal) => item.status === 'REQUESTED' || item.status === 'APPROVED' || item.status === 'PAYING';
export const payDeadline = (item: Withdrawal) => Date.parse(item.createdAt) + PAY_LIMIT_MS;
export const isOverdue = (item: Withdrawal, now: number) => isOpen(item) && now > payDeadline(item);

/** Davomiylik: «19 soat 3 daqiqa» uchun soat va daqiqa (daqiqa pastga yaxlitlanadi). */
export function splitDuration(ms: number): { hours: number; minutes: number } {
  const minutes = Math.floor(Math.abs(ms) / 60_000);
  return { hours: Math.floor(minutes / 60), minutes: minutes % 60 };
}

/** Karta: `cardMask` (yuborilgan) yoki taklif `affiliateCardMask` (sotuvchining faol kartasi). */
export const cardMaskOf = (item: Withdrawal) => item.cardMask ?? item.affiliateCardMask ?? null;

export function cardLast4(mask: string | null | undefined): string | null {
  const digits = (mask ?? '').replace(/\D/g, '');
  return digits.length >= 4 ? digits.slice(-4) : null;
}

/** Karta turi: taklif `cardSystem`, bo'lmasa raqam boshidan (8600, 5614 — Uzcard; 9860 — Humo). */
export function cardSystemOf(item: Withdrawal): CardSystem | null {
  if (item.cardSystem) return item.cardSystem;
  const digits = (cardMaskOf(item) ?? '').replace(/[^\d*]/g, '');
  if (/^(8600|5614)/.test(digits)) return 'UZCARD';
  if (/^9860/.test(digits)) return 'HUMO';
  return null;
}

/** «Uzcard ···· 1459», «···· 1459» yoki `null` (karta noma'lum). */
export function cardLabel(item: Withdrawal): string | null {
  const last4 = cardLast4(cardMaskOf(item));
  if (!last4) return null;
  const system = cardSystemOf(item);
  return `${system ? `${system === 'UZCARD' ? 'Uzcard' : 'Humo'} ` : ''}···· ${last4}`;
}

/**
 * Sotuvchining JShShIR maqomi: taklif `selfEmployedStatus` → JShShIR ro'yxati (oxirgi ariza) → ro'yxat yuklangan
 * bo'lsa «yo'q» (`NONE`); hali noma'lum — `null` (to'siq qo'yilmaydi, backend o'zi tekshiradi).
 */
export function sellerState(item: Withdrawal, directory: ReadonlyMap<string, SellerEntry> | null | undefined): SelfEmployedState | null {
  if (item.selfEmployedStatus) return item.selfEmployedStatus;
  if (!directory) return null;
  const entry = directory.get(String(item.affiliateId));
  if (!entry) return 'NONE';
  return entry.status === 'SUPERSEDED' ? 'PENDING' : entry.status;
}

/** Sotuvchi ismi: taklif `affiliateName` → JShShIR arizasidagi F.I.Sh. → `null` («Sotuvchi #42»). */
export function sellerFullName(item: Withdrawal, directory: ReadonlyMap<string, SellerEntry> | null | undefined): string | null {
  return item.affiliateName ?? directory?.get(String(item.affiliateId))?.fullName ?? null;
}

export type ApproveBlock = 'status' | 'mine' | 'selfEmployed' | 'balance';

export interface CheckContext {
  meId: string | null;
  seller: SelfEmployedState | null;
  /** Sotuvchining «mavjud» balansi; noma'lum — `null`. */
  available: number | null;
}

/**
 * Tasdiqlab bo'lmaydigan sabab (dizayn: qizil qulf qatori): holat, birinchi tasdiqni o'zi bergan (backend 409),
 * JShShIR tasdiqlanmagan (backend 400), mavjud balans yetmaydi. `null` — tasdiqlash mumkin.
 */
export function approveBlock(item: Withdrawal, context: CheckContext): ApproveBlock | null {
  if (item.status !== 'REQUESTED') return 'status';
  if (context.meId && item.approvals.some((approval) => String(approval.approvedBy) === context.meId)) return 'mine';
  if (context.seller && context.seller !== 'VERIFIED') return 'selfEmployed';
  if (context.available !== null && context.available < item.amount) return 'balance';
  return null;
}

export type PaidBlock = 'status' | 'auto' | 'approvals' | 'selfEmployed' | 'balance';

/** «To‘landi» faqat tasdiqlangan, qo'lda to'lanadigan, belgili sotuvchining so'roviga (backend 400/409 bilan bir xil). */
export function paidBlock(item: Withdrawal, context: Omit<CheckContext, 'meId'>): PaidBlock | null {
  if (item.status !== 'APPROVED') return 'status';
  if (item.autoPayout) return 'auto';
  if (item.approvals.length < item.requiredApprovals) return 'approvals';
  if (context.seller && context.seller !== 'VERIFIED') return 'selfEmployed';
  if (context.available !== null && context.available < item.amount) return 'balance';
  return null;
}

/** Ommaviy tasdiqqa faqat bitta tasdiqli, hali tasdiqlanmagan va tekshiruvdan o'tgan so'rov kiradi. */
export function bulkEligible(item: Withdrawal, context: CheckContext): boolean {
  return !needsTwo(item) && item.approvals.length === 0 && approveBlock(item, context) === null;
}

/** Muddati o'tgan ochiq so'rovlar ro'yxat tepasida (eskisi birinchi), qolgani backend tartibida (yangisi tepada). */
export function sortRows(items: readonly Withdrawal[], now: number): Withdrawal[] {
  const overdue = items.filter((item) => isOverdue(item, now)).sort((a, b) => payDeadline(a) - payDeadline(b));
  return [...overdue, ...items.filter((item) => !isOverdue(item, now))];
}

export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

/** To'lov muddati medianasi: so'rovdan «To‘landi» gacha (ms). */
export function payMedian(items: readonly Withdrawal[]): number | null {
  return median(items.flatMap((item) => (item.status === 'PAID' && item.paidAt ? [Math.max(0, Date.parse(item.paidAt) - Date.parse(item.createdAt))] : [])));
}

export const sum = (items: readonly Withdrawal[], pick: (item: Withdrawal) => number) => items.reduce((total, item) => total + pick(item), 0);

/** Shu sotuvchining shu kundagi boshqa (rad etilmagan) so'rovlari — «kuniga 1 ta» qoidasi. */
export function sameDayOthers(item: Withdrawal, items: readonly Withdrawal[]): Withdrawal[] {
  const day = tashkentDate(Date.parse(item.createdAt));
  return items.filter((other) => other.id !== item.id && String(other.affiliateId) === String(item.affiliateId) && other.status !== 'REJECTED'
    && tashkentDate(Date.parse(other.createdAt)) === day);
}

export type Period = '7' | '30' | 'all';

/** Davr: bugun bilan birga 7 yoki 30 kun (Toshkent sanalari); «Hammasi» — `null`. */
export function periodRange(period: Period, now: number): { from: string; to: string } | null {
  if (period === 'all') return null;
  const to = tashkentDate(now);
  return { from: addDays(to, -(Number(period) - 1)), to };
}

/** «08.01–14.01.2027» (yil bir xil bo'lsa bir marta). */
export function periodLabel(range: { from: string; to: string }): string {
  const [fy, fm, fd] = range.from.split('-');
  const [ty, tm, td] = range.to.split('-');
  return fy === ty ? `${fd}.${fm}–${td}.${tm}.${ty}` : `${fd}.${fm}.${fy}–${td}.${tm}.${ty}`;
}

/** «08.01–14.01» — median qatori uchun. */
export function periodShort(range: { from: string; to: string }): string {
  const [, fm, fd] = range.from.split('-');
  const [, tm, td] = range.to.split('-');
  return `${fd}.${fm}–${td}.${tm}`;
}

/**
 * Taklif filtrlari backendda yo'q bo'lsa (`dropped`) — eng yangi 100 ta so'rov ichida brauzerda: qidiruv sotuvchi
 * ismi, karta raqami yoki sotuvchi ID si bo'yicha, davr — so'rov kuni (Toshkent).
 */
export function matchesFilters(item: Withdrawal, filters: WithdrawalFilters, name: string | null): boolean {
  const query = filters.search?.trim().toLocaleLowerCase('uz') ?? '';
  if (query) {
    const card = (cardMaskOf(item) ?? '').replace(/\D/g, '');
    const digits = query.replace(/\D/g, '');
    const byName = (name ?? '').toLocaleLowerCase('uz').includes(query);
    const byCard = digits.length >= 2 && card.includes(digits);
    if (!byName && !byCard && String(item.affiliateId).toLocaleLowerCase('uz') !== query) return false;
  }
  const day = tashkentDate(Date.parse(item.createdAt));
  if (filters.from && day < filters.from) return false;
  if (filters.to && day > filters.to) return false;
  return true;
}

export function countByStatus(items: readonly Withdrawal[]): WithdrawalCounts {
  const counts = { ALL: items.length } as WithdrawalCounts;
  WITHDRAWAL_STATUSES.forEach((status) => { counts[status] = items.filter((item) => item.status === status).length; });
  return counts;
}

export type EventKind = 'approved' | 'firstApproval' | 'paid' | 'rejected' | 'failed' | 'sent';

export interface RecentEvent {
  key: string;
  at: string;
  kind: EventKind;
  item: Withdrawal;
  by: string | null;
  byName: string | null;
  byRole: string | null;
}

/**
 * «So‘nggi amallar» — ro'yxatdagi so'rovlardan: tasdiqlar (2 tasdiqlida birinchisi alohida), «To‘landi», kartaga
 * yuborish, «To‘lov o‘tmadi», rad (taklif `rejectedAt` bo'lsa). Backend bu amallarni audit jurnaliga yozmaydi
 * (taklif §5) — ro'yxat so'rov maydonlaridan yig'iladi. Yangisi birinchi.
 */
export function recentEvents(items: readonly Withdrawal[]): RecentEvent[] {
  const events: RecentEvent[] = [];
  for (const item of items) {
    item.approvals.forEach((approval, index) => {
      const final = index + 1 >= item.requiredApprovals;
      events.push({
        key: `${item.id}-a${index}`, at: approval.approvedAt, kind: final ? 'approved' : 'firstApproval', item,
        by: String(approval.approvedBy), byName: approval.approvedByName ?? null, byRole: approval.approvedByRole ?? null,
      });
    });
    if (item.payoutSentAt) events.push({ key: `${item.id}-s`, at: item.payoutSentAt, kind: 'sent', item, by: null, byName: null, byRole: null });
    if (item.paidAt) events.push({ key: `${item.id}-p`, at: item.paidAt, kind: 'paid', item, by: item.paidBy, byName: item.paidByName ?? null, byRole: null });
    if (item.failedAt) events.push({ key: `${item.id}-f`, at: item.failedAt, kind: 'failed', item, by: null, byName: null, byRole: null });
    if (item.rejectedAt) events.push({ key: `${item.id}-r`, at: item.rejectedAt, kind: 'rejected', item, by: item.rejectedBy ?? null, byName: item.rejectedByName ?? null, byRole: null });
  }
  return events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** Xodim qisqa ismi: o'zim — profil ismim; boshqasi — taklif ismi; noma'lum — `null` («Xodim #7»). */
export function staffName(id: string | null, name: string | null | undefined, me: { id: string; name: string } | null | undefined): string | null {
  if (id && me && String(id) === me.id) return shortPersonName(me.name);
  return name ? shortPersonName(name) : null;
}
