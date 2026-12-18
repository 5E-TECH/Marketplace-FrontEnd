import type { LeadEvent, SellerLeadDetail } from '../model/sellerLeadsTypes';
import { orderGroup } from './leadView';

/**
 * «Lid yo'li» (sotuvchi-lidlar.holatlar §3): lid → buyurtma → pul. Bosqichlar lid va buyurtma holatidan quriladi;
 * vaqt va postback — taklif `events[]` dan (bo'lmasa qatordagi `createdAt`, `statusAt`, `orderStatusAt`).
 */
export type StepState = 'done' | 'current' | 'todo' | 'fail';
export type StepKey =
  | 'created' | 'queue' | 'calling' | 'callback' | 'outcome'
  | 'confirmed' | 'shipped' | 'rejected' | 'invalid' | 'merged' | 'noContact'
  | 'picking' | 'packed' | 'handed' | 'transit' | 'deliver' | 'delivered'
  | 'fee' | 'available' | 'refused' | 'cancelled' | 'returnAsked' | 'reversed';

export interface LeadStep {
  key: StepKey;
  state: StepState;
  at: string | null;
  postback: LeadEvent['postback'];
}

const EVENT_STEP: Record<string, StepKey> = {
  CREATED: 'created',
  BOOKED: 'calling',
  CALLBACK: 'callback',
  CONFIRMED: 'confirmed',
  REJECTED: 'rejected',
  INVALID: 'invalid',
  MERGED: 'merged',
  NO_CONTACT: 'noContact',
  ORDER_PICKING: 'picking',
  ORDER_PACKED: 'packed',
  ORDER_HANDED_TO_ELCHI: 'handed',
  ORDER_IN_TRANSIT: 'transit',
  ORDER_DELIVERED: 'delivered',
  ORDER_REFUSED: 'refused',
  ORDER_CANCELLED: 'cancelled',
  ORDER_RETURN_REQUESTED: 'returnAsked',
  FEE_HOLD: 'fee',
  FEE_AVAILABLE: 'available',
  FEE_REVERSED: 'reversed',
};

/** Buyurtma yo'lidagi o'rni: Tasdiqlandi va Yig'ilmoqda — omborda navbat, keyin qadoq, topshirish, yo'l. */
const ORDER_INDEX: Record<string, number> = { CONFIRMED: 0, PICKING: 0, PACKED: 1, HANDED_TO_ELCHI: 2, IN_TRANSIT: 3 };
const ORDER_STEPS: readonly StepKey[] = ['picking', 'packed', 'handed', 'transit', 'deliver'];

export function buildLeadSteps(detail: SellerLeadDetail): LeadStep[] {
  const { lead, events } = detail;
  const byStep = new Map<StepKey, LeadEvent>();
  for (const event of events) {
    const key = EVENT_STEP[event.type];
    if (key) byStep.set(key, event);
  }
  const step = (key: StepKey, state: StepState, fallbackAt: string | null = null): LeadStep => ({
    key,
    state,
    at: byStep.get(key)?.at ?? fallbackAt,
    postback: byStep.get(key)?.postback ?? null,
  });

  const steps: LeadStep[] = [step('created', 'done', lead.createdAt)];
  switch (lead.status) {
    case 'NEW':
      return [...steps, step('queue', 'current'), step('outcome', 'todo')];
    case 'BOOKED':
      return [...steps, step('calling', 'current', lead.statusAt), step('outcome', 'todo')];
    case 'CALLBACK':
      return [...steps, step('callback', 'current', lead.statusAt), step('outcome', 'todo')];
    case 'REJECTED':
    case 'INVALID':
    case 'MERGED':
    case 'NO_CONTACT': {
      const key: StepKey = lead.status === 'REJECTED' ? 'rejected' : lead.status === 'INVALID' ? 'invalid' : lead.status === 'MERGED' ? 'merged' : 'noContact';
      return [...steps, step(key, 'fail', lead.statusAt)];
    }
    default:
      break;
  }

  // Tasdiqlangan lid: buyurtma yo'li.
  const group = orderGroup(lead.orderStatus);
  const orderAt = lead.orderStatusAt;
  if (group === 'REFUSED') return [...steps, step('shipped', 'done', lead.statusAt), step('refused', 'fail', orderAt)];
  if (group === 'CANCELLED') return [...steps, step('confirmed', 'done', lead.statusAt), step('cancelled', 'fail', orderAt)];
  steps.push(step('confirmed', 'done', lead.statusAt));
  if (group === 'DELIVERED') {
    steps.push(step('handed', 'done'), step('delivered', 'done', lead.orderStatus === 'DELIVERED' ? orderAt : null));
    if (lead.commissionState === 'REVERSED') return [...steps, step('reversed', 'fail')];
    if (lead.orderStatus === 'RETURN_REQUESTED') return [...steps, step('returnAsked', 'current', orderAt)];
    if (lead.commissionState === 'AVAILABLE') return [...steps, step('fee', 'done'), step('available', 'done')];
    return [...steps, step('fee', lead.commissionState === 'HOLD' ? 'current' : 'todo'), step('available', 'todo')];
  }
  // Yo'lda (yoki buyurtma hali kelmagan): omborda navbat → … → yetkazildi.
  const index = lead.orderStatus ? ORDER_INDEX[lead.orderStatus] ?? 0 : 0;
  ORDER_STEPS.forEach((key, position) => {
    const state: StepState = position < index ? 'done' : position === index ? 'current' : 'todo';
    steps.push(step(key, state, position === index ? orderAt : null));
  });
  return steps;
}

export type DetailBanner = 'waiting' | 'delivered' | 'hold' | 'available' | 'reversed' | 'refused' | 'cancelled' | 'returnAsked' | null;

/** Tafsilot boshidagi xulosa (holatlar §3): yo'lda — haq kutilmoqda, yetkazildi — yozildi, qaytdi — teskari. */
export function detailBanner(detail: SellerLeadDetail): DetailBanner {
  const { lead } = detail;
  if (lead.status !== 'CONFIRMED' || lead.underReview) return null;
  if (lead.commissionState === 'REVERSED') return 'reversed';
  const group = orderGroup(lead.orderStatus);
  if (group === 'REFUSED') return 'refused';
  if (group === 'CANCELLED') return 'cancelled';
  if (lead.orderStatus === 'RETURN_REQUESTED') return 'returnAsked';
  if (group === 'DELIVERED') {
    if (lead.commissionState === 'AVAILABLE') return 'available';
    if (lead.commissionState === 'HOLD') return 'hold';
    // Yetkazildi, lekin moliya yozuvi hali yo'q (backend `commissionOf`: ledger bo'lmasa — PENDING).
    return lead.commissionState === 'NONE' ? null : 'delivered';
  }
  return 'waiting';
}
