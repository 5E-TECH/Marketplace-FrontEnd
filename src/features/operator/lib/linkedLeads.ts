import type { LeadCard, LeadLinked, LeadStatus } from '../model/operatorTypes';
import { duplicateCandidate } from './leadRules';

/**
 * BE-141 (9-qoida qayta, taklif — docs/api-taklif/fe-108-boglangan-ariza-takror.md): bir mijoz ikki sotuvchi
 * sahifasidan ariza qoldirsa — har biri o'z lidi, ikkalasi bog'lanadi va bitta operatorga birga beriladi. Operator
 * mijozdan qaysi sahifadan buyurtma berganini so'raydi va o'shani tasdiqlaydi, qolgani «Takror» bilan yopiladi.
 * Bu fayl `httpClient` ni import qilmaydi: mock (src/mocks) ham undan foydalanadi.
 */

type CardPart = Pick<LeadCard, 'id' | 'status' | 'createdAt' | 'product' | 'quantity' | 'previousLeads'> & {
  streamCode?: string | null;
  linkedLeads?: LeadLinked[] | null;
};

const OPEN_STATUSES: readonly LeadStatus[] = ['NEW', 'BOOKED', 'CALLBACK'];

/** Ochiq lid: hali natija yo'q (yangi, bronda, qayta qo'ng'iroq). */
export const isOpenLead = (status: LeadStatus) => OPEN_STATUSES.includes(status);

/** Bog'langan arizalar; server bermasa (BE-141 hali yo'q) — bo'sh. Shu lidning o'zi ro'yxatda bo'lsa — chiqariladi. */
export const linkedOf = (card: Pick<CardPart, 'id' | 'linkedLeads'>): LeadLinked[] => (card.linkedLeads ?? []).filter((lead) => lead.id !== card.id);

/** «Mijozning arizalari» qatori: shu lid (`self`) yoki bog'langan ariza. */
export interface ApplicationRow extends LeadLinked {
  self: boolean;
}

/** Shu lid va bog'langan arizalar — vaqt bo'yicha (birinchi ariza tepada). Bog'langan ariza yo'q — bo'sh ro'yxat. */
export function applicationRows(card: CardPart): ApplicationRow[] {
  const linked = linkedOf(card);
  if (!linked.length) return [];
  const self: ApplicationRow = {
    id: card.id,
    createdAt: card.createdAt,
    status: card.status,
    streamCode: card.streamCode ?? null,
    productName: card.product.name,
    quantity: card.quantity,
    salePrice: card.product.salePrice,
    self: true,
  };
  return [self, ...linked.map((lead) => ({ ...lead, self: false }))]
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || Number(b.self) - Number(a.self));
}

/** Mijoz tanlashi kerak: shu lid ochiq va kamida bitta bog'langan ariza ham ochiq. */
export const needsChoice = (card: CardPart) => isOpenLead(card.status) && linkedOf(card).some((lead) => isOpenLead(lead.status));

/** «Oldingi lidlar» — bog'langan arizalarsiz (ular «Mijozning arizalari» da alohida, ikki marta ko'rinmaydi). */
export function previousWithoutLinked(card: Pick<CardPart, 'id' | 'linkedLeads' | 'previousLeads'>): LeadCard['previousLeads'] {
  const linked = new Set(linkedOf(card).map((lead) => lead.id));
  return linked.size ? card.previousLeads.filter((lead) => !linked.has(lead.id)) : card.previousLeads;
}

/** «Takror» nomzodi: qaysi lid asosiy bo'lib qoladi. `linked` — boshqa sahifadan bog'langan ariza (BE-141). */
export interface DuplicateTarget {
  id: string;
  createdAt: string;
  productName: string;
  status: LeadStatus;
  streamCode: string | null;
  linked: boolean;
}

/**
 * «Takror» nomzodlari: avval bog'langan arizalardan mijoz tanlashi mumkinlari — ochiq yoki tasdiqlangan (yopilgan,
 * rad etilgan, o'zi «Takror» bo'lgani emas), keyin shu mahsulotdagi 30 kunlik avvalgi lid (9-qoida, avvalgidek).
 */
export function duplicateTargets(card: CardPart): DuplicateTarget[] {
  const linked = linkedOf(card)
    .filter((lead) => isOpenLead(lead.status) || lead.status === 'CONFIRMED')
    .map((lead) => ({ id: lead.id, createdAt: lead.createdAt, productName: lead.productName, status: lead.status, streamCode: lead.streamCode, linked: true }));
  const previous = duplicateCandidate({ ...card, previousLeads: previousWithoutLinked(card) });
  return previous && !linked.some((lead) => lead.id === previous.id)
    ? [...linked, { id: previous.id, createdAt: previous.createdAt, productName: previous.productName, status: previous.status, streamCode: null, linked: false }]
    : linked;
}

/**
 * «Takror» saqlangach ochiladigan lid: mijoz tanlagan bog'langan ariza bronda bo'lsa (BE-141: ikkalasi bitta
 * operatorda) — operator o'sha kartada buyurtmani tasdiqlaydi. Boshqa holatda — null (karta yopiladi).
 */
export function opensAfterDuplicate(card: Pick<CardPart, 'id' | 'linkedLeads'>, targetId: string | null | undefined): string | null {
  const target = linkedOf(card).find((lead) => lead.id === targetId);
  return target?.status === 'BOOKED' ? target.id : null;
}

/** Tasdiqdan keyin: server «Takror» bilan yopgan bog'langan arizalar (javobdagi `closedAsDuplicate`) — kartada «Dublikat». */
export function withClosedDuplicates<T extends Pick<CardPart, 'id' | 'linkedLeads'>>(card: T, closed: readonly string[] | null | undefined): T {
  if (!closed?.length || !card.linkedLeads?.length) return card;
  const ids = new Set(closed);
  return { ...card, linkedLeads: card.linkedLeads.map((lead) => (ids.has(lead.id) ? { ...lead, status: 'MERGED' as const } : lead)) };
}
