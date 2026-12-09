import { tashkentDate } from '../../../shared/lib/tashkentTime';
import {
  BOOKING_MINUTES,
  CALLBACK_GRACE_MINUTES,
  RED_WAIT_MINUTES,
  REMINDER_MINUTES,
  type QueueLead,
  type QueueOperator,
} from '../model/supervisorTypes';

const MINUTE = 60_000;
const time = (value: string | null | undefined) => (value ? Date.parse(value) : Number.NaN);

/**
 * Navbat sahifasi kesimlari (nazoratchi-navbat): backend tartibi — avval vaqti kelgan qayta qo'ng'iroqlar
 * (`next_attempt_at` ↑), keyin yangi lidlar (eng yangisi oldin). Shuning uchun eski lid navbat oxirida qoladi.
 */
export interface QueueView {
  /** Navbatda: o'rni bor lidlar, 1-o'rindan. */
  queue: QueueLead[];
  /** Bronda: natija muddati yaqinlashgani tepada. */
  booked: QueueLead[];
  /** Operatorda qolgan rejalashtirilgan qo'ng'iroqlar (navbatga kirmaydi), vaqt bo'yicha. */
  scheduled: QueueLead[];
}

/** Operator qo'ygan qo'ng'iroq («Keyinroq qiling», «O'ylab ko'radi» vaqt bilan) — lid operatorda qoladi (4-qoida). */
export const isOwnedCallback = (lead: QueueLead) => lead.status === 'CALLBACK' && Boolean(lead.operatorId);

/** Bron muddati: taklif `bookedUntil`, aks holda bron olingan vaqt + 10 daqiqa (5-qoida). */
export function bookedUntilOf(lead: QueueLead): number {
  const until = time(lead.bookedUntil);
  if (!Number.isNaN(until)) return until;
  const at = time(lead.statusAt);
  return Number.isNaN(at) ? Number.NaN : at + BOOKING_MINUTES * MINUTE;
}

/** Kutish boshi: qayta qo'ng'iroqda — uning vaqti, yangi lidda — ariza vaqti. */
export function waitingSince(lead: QueueLead): number {
  return lead.status === 'CALLBACK' ? time(lead.callbackAt) : time(lead.createdAt);
}

/** Necha daqiqa kutmoqda (butun, 0 dan kam emas). */
export function waitingMinutes(lead: QueueLead, now: number): number {
  const since = waitingSince(lead);
  return Number.isNaN(since) ? 0 : Math.max(0, Math.floor((now - since) / MINUTE));
}

/** Yangi lid 10 daqiqadan ortiq kutmoqda — qizil ro'yxatda. */
export const isRedNew = (lead: QueueLead, now: number) => lead.status === 'NEW' && waitingMinutes(lead, now) >= RED_WAIT_MINUTES;

/** Rejalashtirilgan qo'ng'iroq vaqti o'tdi (lid hali operatorda yoki navbatga qaytgan). */
export const isOverdueCallback = (lead: QueueLead, now: number) => isOwnedCallback(lead) && time(lead.callbackAt) <= now;

/** Qizil ro'yxatda: vaqti o'tgan rejalashtirilgan qo'ng'iroq yoki 10 daqiqadan ortiq kutgan yangi lid. */
export const isRedLead = (lead: QueueLead, now: number) => isOverdueCallback(lead, now) || isRedNew(lead, now);

/** Navbatga qaytish vaqti: rejalashtirilgan vaqt + 15 daqiqa (4-qoida). */
export const returnsToQueueAt = (lead: QueueLead) => time(lead.callbackAt) + CALLBACK_GRACE_MINUTES * MINUTE;

/** Eslatma vaqti: rejalashtirilgan vaqtdan 5 daqiqa oldin (8-qoida). */
export const reminderAt = (lead: QueueLead) => time(lead.callbackAt) - REMINDER_MINUTES * MINUTE;

/**
 * Ro'yxatni kesimlarga ajratadi. `today` berilsa, rejalashtirilganlardan faqat shu Toshkent kunidagilari qoladi
 * (backend taklif endpointi buni o'zi qiladi; `/admin/leads` zaxira yo'lida — shu yerda).
 */
export function splitQueue(items: readonly QueueLead[], today?: string): QueueView {
  const queue = items
    .filter((lead) => lead.queuePosition !== null && (lead.status === 'NEW' || lead.status === 'CALLBACK'))
    .sort((a, b) => (a.queuePosition ?? 0) - (b.queuePosition ?? 0));
  const booked = items
    .filter((lead) => lead.status === 'BOOKED')
    .sort((a, b) => bookedUntilOf(a) - bookedUntilOf(b) || a.id.localeCompare(b.id));
  const scheduled = items
    .filter((lead) => isOwnedCallback(lead) && lead.queuePosition === null && lead.callbackAt)
    .filter((lead) => !today || tashkentDate(time(lead.callbackAt)) === today)
    .sort((a, b) => time(a.callbackAt) - time(b.callbackAt) || a.id.localeCompare(b.id));
  return { queue, booked, scheduled };
}

/** Mahsulot filtri (uchala tab soni ham filtrga mos). */
export function filterQueueView(view: QueueView, productId: string | null): QueueView {
  if (!productId) return view;
  const match = (lead: QueueLead) => lead.productId === productId;
  return { queue: view.queue.filter(match), booked: view.booked.filter(match), scheduled: view.scheduled.filter(match) };
}

/** Navbatdagi eng eski yangi lid (eng uzoq kutayotgani). */
export function oldestNewLead(queue: readonly QueueLead[]): QueueLead | null {
  return queue.filter((lead) => lead.status === 'NEW').reduce<QueueLead | null>(
    (oldest, lead) => (!oldest || time(lead.createdAt) < time(oldest.createdAt) ? lead : oldest),
    null,
  );
}

/** Bo'sh operator: onlayn, suhbatda emas va bronlari chegaraga yetmagan — «Keyingi lid» ni hozir olishi mumkin. */
export function isFreeOperator(operator: QueueOperator): boolean {
  const busy = operator.activity && operator.activity.kind !== 'IDLE';
  return operator.state === 'ONLINE' && !busy && operator.activeBookings < operator.maxBookings;
}

export interface OperatorCounts {
  online: number;
  onBreak: number;
  offline: number;
  free: number;
}

export function operatorCounts(operators: readonly QueueOperator[]): OperatorCounts {
  return {
    online: operators.filter((item) => item.state === 'ONLINE').length,
    onBreak: operators.filter((item) => item.state === 'BREAK').length,
    offline: operators.filter((item) => item.state === 'OFFLINE').length,
    free: operators.filter(isFreeOperator).length,
  };
}

/** Bronlar necha operatorda («9 ta lid · 7 operatorda»). */
export const bookedOperators = (booked: readonly QueueLead[]) => new Set(booked.map((lead) => lead.operatorId).filter(Boolean)).size;
