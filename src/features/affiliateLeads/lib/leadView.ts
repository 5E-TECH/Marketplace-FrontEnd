import type { AffiliateStatsRow } from '../../affiliate/api/affiliateApi';
import { tashkentClock, tashkentDate } from '../../../shared/lib/tashkentTime';
import type { CommissionState, OrderGroup, ReviewSummary, SellerLead, SellerLeadsQuery } from '../model/sellerLeadsTypes';

/**
 * «Lidlar va buyurtmalar» qoidalari (sotuvchi-lidlar): buyurtma guruhlari, «Lidlaringiz taqdiri», qator izohlari,
 * «Haq» ustuni va taklif filtrlarining mahalliy (frontend) varianti. Hammasi sof funksiya — unit testlanadi.
 */

/** Backend `DELIVERED_LIKE` (lead-order.service): yetkazilgan buyurtmaning keyingi holatlari ham — «Yetkazildi». */
const DELIVERED = ['DELIVERED', 'REMITTED', 'SETTLED', 'RETURN_REQUESTED'];
/** Backend `REFUSED_LIKE`: mijoz olmadi va qaytish yo'li (qaytarilgan posilka ham shu guruhda). */
const REFUSED = ['REFUSED', 'RETURNING', 'RETURNED_GRADED'];

/**
 * Buyurtma holati → guruh (BUY-2, 13 holat). Tasdiqlandi … Yo'lda (CONFIRMED, PICKING, PACKED, HANDED_TO_ELCHI,
 * IN_TRANSIT) va noma'lum yangi holat — «yo'lda» (hali yakunlanmagan).
 */
export function orderGroup(orderStatus: string | null): OrderGroup {
  if (!orderStatus) return 'NONE';
  if (DELIVERED.includes(orderStatus)) return 'DELIVERED';
  if (REFUSED.includes(orderStatus)) return 'REFUSED';
  if (orderStatus === 'CANCELLED') return 'CANCELLED';
  return 'ACTIVE';
}

export interface LeadFate {
  leads: number;
  orders: number;
  delivered: number;
  inTransit: number;
  refused: number;
  noOrder: number;
  invalid: number;
  income: number;
  available: number;
  hold: number;
}

/**
 * «Lidlaringiz taqdiri» (BE-28 `totals`, Statistika bilan bir xil): yetkazildi, yo'lda (tasdiq − yetkazildi − rad),
 * rad etildi, buyurtmasiz (yaroqli − tasdiq), yaroqsiz va dublikat (barcha − yaroqli). Yig'indi = lidlar.
 */
export function leadFate(totals: AffiliateStatsRow): LeadFate {
  const delivered = Math.max(0, totals.delivered);
  const refused = Math.max(0, totals.refused);
  const confirmed = Math.max(0, totals.confirmed);
  const valid = Math.max(0, Math.min(totals.validLeads, totals.leads));
  return {
    leads: Math.max(0, totals.leads),
    orders: confirmed,
    delivered,
    refused,
    inTransit: Math.max(0, confirmed - delivered - refused),
    noOrder: Math.max(0, valid - confirmed),
    invalid: Math.max(0, totals.leads - valid),
    income: totals.incomeHold + totals.incomeAvailable,
    available: totals.incomeAvailable,
    hold: totals.incomeHold,
  };
}

/** «bugun» yoki «13.01.2027» (Toshkent kuni). */
export function dayLabel(iso: string, today: string): { today: boolean; date: string } {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return { today: false, date: '' };
  const day = tashkentDate(date);
  return { today: day === today, date: `${day.slice(8, 10)}.${day.slice(5, 7)}.${day.slice(0, 4)}` };
}

/** «14:32» */
export const clockOf = (iso: string | null): string => {
  if (!iso) return '';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : tashkentClock(date);
};

/** Qisqa payt: «bugun, 13:42» / «13.01, 19:58» — `kind` bilan; tarjima sahifada. */
export function shortMoment(iso: string | null, today: string): { kind: 'today' | 'date'; date: string; time: string } | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const day = tashkentDate(date);
  return { kind: day === today ? 'today' : 'date', date: `${day.slice(8, 10)}.${day.slice(5, 7)}`, time: tashkentClock(date) };
}

export type RowNote =
  | { key: 'review' | 'booked' | 'new' | 'merged' | 'invalid' | 'rejected' | 'noContact' | 'orderSent' }
  | { key: 'nextCall'; time: string }
  | { key: 'attempts'; count: number }
  | { key: 'justNow'; time: string }
  | { key: 'moment'; kind: 'today' | 'date'; date: string; time: string };

/** «Lid holati» ostidagi izoh (sotuvchi-lidlar jadvali): taklif maydoni bo'lmasa — holatning umumiy ma'nosi yoki bo'sh. */
export function leadNote(lead: SellerLead, today: string, now: number): RowNote | null {
  if (lead.underReview) return { key: 'review' };
  switch (lead.status) {
    case 'NEW':
      return { key: 'new' };
    case 'BOOKED':
      return { key: 'booked' };
    case 'CALLBACK':
      if (lead.nextCallAt) return { key: 'nextCall', time: clockOf(lead.nextCallAt) };
      return lead.attempts ? { key: 'attempts', count: lead.attempts } : null;
    case 'CONFIRMED': {
      const moment = shortMoment(lead.statusAt, today);
      if (!moment || !lead.statusAt) return null;
      // Real vaqt: 2 daqiqa ichida tasdiqlangan — «hozirgina, 14:38».
      if (now - Date.parse(lead.statusAt) < 2 * 60_000) return { key: 'justNow', time: moment.time };
      return { key: 'moment', ...moment };
    }
    case 'MERGED':
      return { key: 'merged' };
    case 'INVALID':
      return { key: 'invalid' };
    case 'REJECTED':
      return { key: 'rejected' };
    case 'NO_CONTACT':
      return lead.attempts ? { key: 'attempts', count: lead.attempts } : { key: 'noContact' };
    default:
      return null;
  }
}

/** «Buyurtma» ostidagi izoh: tasdiqlangan buyurtma — «omborga yuborildi», qolgani — holat payti. */
export function orderNote(lead: SellerLead, today: string): RowNote | null {
  if (!lead.orderStatus) return null;
  if (lead.orderStatus === 'CONFIRMED') return { key: 'orderSent' };
  const moment = shortMoment(lead.orderStatusAt, today);
  return moment ? { key: 'moment', ...moment } : null;
}

export interface MoneyView {
  /** `null` — «—». */
  amount: number | null;
  sign: '' | '+' | '−';
  /** Summa ostidagi yozuv; `null` — yo'q. */
  label: CommissionState | null;
}

/** «Haq» ustuni (TZ 2.5, MOL-2): kutilmoqda — kulrang summa, ushlab turilgan va mavjud — «+», teskari — «−». */
export function moneyView(lead: Pick<SellerLead, 'commission' | 'commissionState' | 'underReview'>): MoneyView {
  const state = lead.underReview ? null : lead.commissionState;
  if (!state) return { amount: null, sign: '', label: null };
  if (state === 'NONE') return { amount: null, sign: '', label: 'NONE' };
  const amount = lead.commission === null ? null : Math.abs(lead.commission);
  if (state === 'PENDING') return { amount, sign: '', label: 'PENDING' };
  return { amount, sign: state === 'REVERSED' ? '−' : '+', label: state };
}

/** Lid raqami qidiruvi: «L-1284», «l1284», «1284» — raqam qismi bo'yicha. */
export function normalizeLeadSearch(value: string): string {
  return value.trim().replace(/^l-?/i, '').replace(/\s+/g, '');
}

type LocalFilters = Pick<SellerLeadsQuery, 'search' | 'order' | 'commission' | 'source' | 'landingOnly'>;

/** Backendda yo'q filtrlar tanlanganmi (qidiruv, buyurtma, pul, manba) — bo'lsa ro'yxat shu yerda saralanadi. */
export const hasLocalFilters = (query: LocalFilters): boolean => Boolean(query.search || query.order || query.commission || query.source);

/**
 * Lid manbasi: backend bersa — o'zi; bermasa va sotuvchida hech qachon lid API kaliti bo'lmagan bo'lsa — sotuvchi
 * sahifasi (boshqa yo'l yo'q); aks holda noma'lum (`null`).
 */
export const sourceOf = (lead: Pick<SellerLead, 'source'>, landingOnly: boolean | undefined) => lead.source ?? (landingOnly ? 'LANDING' : null);

/**
 * Backendda yo'q filtrlarning mahalliy varianti: qidiruv (lid raqami), buyurtma guruhi, pul holati, manba.
 * «Yetkazildi» — buyurtmasi yetkazilgan (Yetkazildi, Pul o'tkazildi, Yopildi, Qaytarish so'raldi) lidlar.
 */
export function matchesLocal(lead: SellerLead, query: LocalFilters): boolean {
  const search = query.search ? normalizeLeadSearch(query.search).toLowerCase() : '';
  // Lid raqami aynan («L-1287», «l1287», «1287»): dizayndagi «L-1287 sizning lidlaringiz orasida yo‘q».
  if (search && (lead.underReview || normalizeLeadSearch(lead.id).toLowerCase() !== search)) return false;
  if (query.order && orderGroup(lead.orderStatus) !== query.order) return false;
  if (query.commission && (lead.underReview ? null : lead.commissionState) !== query.commission) return false;
  if (query.source && sourceOf(lead, query.landingOnly) !== query.source) return false;
  return true;
}

/** Tekshiruvdagi arizalar banneri: soni, sahifalar va oraliq (eng erta — eng kech). */
export function reviewSummary(items: readonly SellerLead[]): ReviewSummary | null {
  const review = items.filter((lead) => lead.underReview);
  if (!review.length) return null;
  const times = review.map((lead) => lead.createdAt).sort();
  return { count: review.length, streamCodes: [...new Set(review.map((lead) => lead.streamCode).filter(Boolean))], from: times[0], to: times[times.length - 1] };
}

/** Real vaqt: oldingi ro'yxatga nisbatan holati o'zgargan yoki yangi kelgan lidlar (yashil fon 5 soniya). */
export function changedLeads(previous: readonly SellerLead[], next: readonly SellerLead[]): SellerLead[] {
  if (!previous.length) return [];
  const before = new Map(previous.map((lead) => [lead.id, lead]));
  // Yangi kelgan — oldingi ro'yxatdagi eng yangisidan keyin kelgan (sahifa yoki filtr almashganda eskilar belgilanmaydi).
  const newest = previous.reduce((max, lead) => (lead.createdAt > max ? lead.createdAt : max), '');
  return next.filter((lead) => {
    const old = before.get(lead.id);
    return old ? old.status !== lead.status || old.orderStatus !== lead.orderStatus || old.commissionState !== lead.commissionState : lead.createdAt > newest;
  });
}
