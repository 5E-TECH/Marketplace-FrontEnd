import type { components } from '../../../generated/api-types';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto, readDtoList } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import type {
  LeadCall,
  LeadCard,
  LeadPrice,
  LeadProductInfo,
  LeadResultAccepted,
  LeadResultInput,
  LeadUpsell,
  OperatorAttemptsPage,
  OperatorLeadListItem,
  OperatorQueueSummary,
  OperatorStateInfo,
  SoftphoneConfig,
  WhereDeliver,
} from '../model/operatorTypes';
import { parseRemoteWork } from '../lib/remoteWork';

/** Operator navbati API (BE-13, BE-25 shartnomasi). Tiplar — generatsiya qilingan DTO'lar. */
type Schemas = components['schemas'];
export type OperatorState = Schemas['OperatorStateDto']['state'];
export type { OperatorStateInfo };
export type OperatorLead = OperatorLeadListItem;
export type OperatorStats = Schemas['OperatorStatsDto'];

const LEAD_CARD_KEYS = ['id', 'status', 'customerName', 'product', 'address', 'attempts', 'history', 'previousLeads'] as const;

/**
 * Joriy holat. Taklif (BE-13): `GET /operator/state` — sahifa yangilanganda holat
 * «Oflayn» dan boshlanmasin va bronlar soni serverdan kelsin.
 */
export async function getOperatorState(signal?: AbortSignal): Promise<OperatorStateInfo> {
  const { data } = await httpClient.get<unknown>('/operator/state', { signal });
  return withRemoteWork(readDto<OperatorStateInfo>(data, ['state', 'activeBookings', 'maxBookings']));
}

export async function updateOperatorState(state: OperatorState): Promise<OperatorStateInfo> {
  const { data } = await httpClient.put<unknown>('/operator/state', { state }, { timeout: REQUEST_TIMEOUT.action });
  return withRemoteWork(readDto<OperatorStateInfo>(data, ['state', 'activeBookings', 'maxBookings']));
}

/** Taklif (FE-50 §1) `remoteWork`: kelgan bo'lsa tekshirib o'qiladi; kelmasa maydon yo'q (hozirgi backend). */
function withRemoteWork(dto: OperatorStateInfo): OperatorStateInfo {
  return 'remoteWork' in dto ? { ...dto, remoteWork: parseRemoteWork(dto.remoteWork) } : dto;
}

/** Mening bronlarim va rejalashtirilgan qo'ng'iroqlarim. */
export async function getOperatorLeads(signal?: AbortSignal): Promise<OperatorLead[]> {
  const { data } = await httpClient.get<unknown>('/operator/leads', { signal });
  return readDtoList<OperatorLead>(data, ['id', 'status', 'customerName', 'productName']);
}

/** «Keyingi lid» (F2): navbat boshidagi lid 10 daqiqaga shu operatorga bron qilinadi. */
export async function takeNextLead(): Promise<LeadCard> {
  const { data } = await httpClient.post<unknown>('/operator/leads/next', undefined, { timeout: REQUEST_TIMEOUT.action });
  return readDto<LeadCard>(data, [...LEAD_CARD_KEYS]);
}

export async function getLeadCard(id: string, signal?: AbortSignal): Promise<LeadCard> {
  const { data } = await httpClient.get<unknown>(`/operator/leads/${encodeURIComponent(id)}`, { signal });
  return readDto<LeadCard>(data, [...LEAD_CARD_KEYS]);
}

export async function submitLeadResult(id: string, input: LeadResultInput): Promise<LeadResultAccepted> {
  const { data } = await httpClient.post<unknown>(`/operator/leads/${encodeURIComponent(id)}/result`, input, { timeout: REQUEST_TIMEOUT.action });
  return readDto<LeadResultAccepted>(data, ['leadId', 'status', 'nextAttemptAt']);
}

export type LeadAddressInput = Schemas['UpdateLeadAddressDto'];

/**
 * Manzilni tasdiqlash yoki tuzatish (BE-38, OPR-4): saqlash — tasdiq; tuzatilgan maydonning eski va yangi
 * qiymati lid tarixiga yoziladi. Javob — yangilangan lid kartasi.
 */
export async function confirmLeadAddress(id: string, address: LeadAddressInput): Promise<LeadCard> {
  const { data } = await httpClient.patch<unknown>(`/operator/leads/${encodeURIComponent(id)}/address`, address, { timeout: REQUEST_TIMEOUT.action });
  return readDto<LeadCard>(data, [...LEAD_CARD_KEYS]);
}

/**
 * Miqdor va yetkazish turi bo'yicha summa — ekran o'zi hisoblamaydi (BE-09: yetkazish jami og'irlikka qarab).
 * Backend narxni hisoblay olmasa `null` qaytaradi — mijozga summa aytilmaydi.
 */
export async function quoteLeadPrice(id: string, quantity: number, whereDeliver: WhereDeliver, signal?: AbortSignal): Promise<LeadPrice | null> {
  const body: Schemas['LeadPriceQuoteDto'] = { quantity, whereDeliver };
  const { data } = await httpClient.post<unknown>(`/operator/leads/${encodeURIComponent(id)}/quote`, body, { timeout: REQUEST_TIMEOUT.action, signal });
  const payload = unwrapApiData(data);
  return payload === null || payload === undefined || payload === '' ? null : readDto<LeadPrice>(payload, ['subtotal', 'deliveryFee', 'totalAmount']);
}

// ── FE-29: ko'p tovarli buyurtma va qo'shimcha taklif (BE-34, BE-45) ──

const UPSELL_KEYS = ['pair', 'window', 'lines', 'declinedAt'] as const;

/**
 * Qo'shimcha taklif (BE-45): admin belgilagan juftlik (narx, qoldiq, og'irlik, taklif qilib bo'lmasa sababi),
 * 12-qoida oynasi (yoqilgan bo'lsa), qo'shilgan qatorlar va shu bronda «Mijoz olmadi».
 */
export async function getLeadUpsell(id: string, signal?: AbortSignal): Promise<LeadUpsell> {
  const { data } = await httpClient.get<unknown>(`/operator/leads/${encodeURIComponent(id)}/upsell`, { signal });
  return readDto<LeadUpsell>(data, [...UPSELL_KEYS]);
}

/**
 * Lidga qo'shimcha tovar (BE-45): narx yuborilmaydi — server tasdiqlangan narxni oladi. Javob — yangilangan karta:
 * `items` va `price` (butun posilka). Xatolar: 400 qoldiq yetmaydi / narx tasdiqlanmagan / 12-qoida oynasidan tashqari,
 * 409 lidda bor, 503 katalog yoki ombor javob bermadi.
 */
export async function addLeadItem(id: string, input: Schemas['AddLeadItemDto']): Promise<LeadCard> {
  const { data } = await httpClient.post<unknown>(`/operator/leads/${encodeURIComponent(id)}/items`, input, { timeout: REQUEST_TIMEOUT.action });
  return readDto<LeadCard>(data, [...LEAD_CARD_KEYS]);
}

/** Qo'shimcha qatorni olib tashlash (faqat `upsell` qator). Javob — yangilangan karta. */
export async function removeLeadItem(id: string, itemId: string): Promise<LeadCard> {
  const { data } = await httpClient.delete<unknown>(`/operator/leads/${encodeURIComponent(id)}/items/${encodeURIComponent(itemId)}`, { timeout: REQUEST_TIMEOUT.action });
  return readDto<LeadCard>(data, [...LEAD_CARD_KEYS]);
}

/** «Mijoz olmadi» — lid tarixiga yoziladi; javob — yangilangan taklif (`declinedAt`). */
export async function declineLeadUpsell(id: string): Promise<LeadUpsell> {
  const { data } = await httpClient.post<unknown>(`/operator/leads/${encodeURIComponent(id)}/upsell/decline`, undefined, { timeout: REQUEST_TIMEOUT.action });
  return readDto<LeadUpsell>(data, [...UPSELL_KEYS]);
}

/**
 * Taklif (fe-29 §1): qo'shimcha tovar qo'shilsa posilka qancha bo'ladi — lid o'zgarmaydi. `leadQuantity` va
 * `whereDeliver` — formadagi joriy qiymatlar (hali saqlanmagan). Bo'sh — hisoblab bo'lmadi.
 */
export interface LeadItemQuoteInput {
  productId: string;
  quantity: number;
  leadQuantity: number;
  whereDeliver: WhereDeliver;
}

export async function quoteLeadItem(id: string, input: LeadItemQuoteInput, signal?: AbortSignal): Promise<LeadPrice | null> {
  const { data } = await httpClient.post<unknown>(`/operator/leads/${encodeURIComponent(id)}/items/quote`, input, { timeout: REQUEST_TIMEOUT.action, signal });
  const payload = unwrapApiData(data);
  return payload === null || payload === undefined || payload === '' ? null : readDto<LeadPrice>(payload, ['subtotal', 'deliveryFee', 'totalAmount']);
}

/**
 * Taklif (fe-29 §2): ko'p tovarli lidda birinchidan boshqa qator sonini o'zgartirish (saytdagi savat qatori yoki
 * qo'shimcha tovar). Javob — yangilangan karta (`items`, `price`).
 */
export async function updateLeadItem(id: string, itemId: string, quantity: number): Promise<LeadCard> {
  const { data } = await httpClient.patch<unknown>(`/operator/leads/${encodeURIComponent(id)}/items/${encodeURIComponent(itemId)}`, { quantity }, { timeout: REQUEST_TIMEOUT.action });
  return readDto<LeadCard>(data, [...LEAD_CARD_KEYS]);
}

/** Taklif (BE-13): «Bugungi urinishlarim · oxirgi 10 tasi». */
export async function getOperatorAttempts(from: string, to: string, limit: number, signal?: AbortSignal): Promise<OperatorAttemptsPage> {
  const { data } = await httpClient.get<unknown>('/operator/attempts', { params: { from, to, limit }, signal });
  return readDto<OperatorAttemptsPage>(data, ['items', 'total']);
}

/** «Navbatda: 14 ta lid — 6 qayta qo'ng'iroq, 8 yangi lid». */
export async function getQueueSummary(signal?: AbortSignal): Promise<OperatorQueueSummary> {
  const { data } = await httpClient.get<unknown>('/operator/queue-summary', { signal });
  return readDto<OperatorQueueSummary>(data, ['newLeads', 'dueCallbacks', 'booked']);
}

/** Taklif (BE-13 / OPT-2): «Mahsulot ma'lumoti» paneli. */
export async function getLeadProduct(id: string, signal?: AbortSignal): Promise<LeadProductInfo> {
  const { data } = await httpClient.get<unknown>(`/operator/leads/${encodeURIComponent(id)}/product`, { signal });
  return readDto<LeadProductInfo>(data, ['id', 'name', 'available', 'salePrice', 'deliveryFee']);
}

export async function getOperatorStats(from: string, to: string, signal?: AbortSignal): Promise<OperatorStats> {
  const { data } = await httpClient.get<unknown>('/operator/stats', { params: { from, to }, signal });
  return readDto<OperatorStats>(data, ['attempts', 'confirmed']);
}

const CALL_KEYS = ['id', 'leadId', 'status', 'requestedAt', 'recording'] as const;

/**
 * «Qo'ng'iroq qilish» (BE-15, OPR-6): tizim avval operator telefonini, keyin mijozni chaqiradi — raqam javobda yo'q.
 * Provayder 3 soniyada javob bermasa ham 201: bosqich `getLeadCall` bilan so'raladi (TEL-2).
 * Xatolar: 503 TELEPHONY_NOT_CONFIGURED, 502 TELEPHONY_FAILED, 409 OPERATOR_PHONE_MISSING / CALL_ACTIVE / CALL_REQUEST_EXPIRED.
 */
export async function startLeadCall(leadId: string): Promise<LeadCall> {
  const { data } = await httpClient.post<unknown>(`/operator/leads/${encodeURIComponent(leadId)}/call`, undefined, { timeout: REQUEST_TIMEOUT.action });
  return readDto<LeadCall>(data, [...CALL_KEYS]);
}

/** Bosqich va server aniqlagan natija (`suggestedOutcome`: javob bermadi, band, o'chiq — TEL-4). Faqat o'z qo'ng'irog'i. */
export async function getLeadCall(callId: string, signal?: AbortSignal): Promise<LeadCall> {
  const { data } = await httpClient.get<unknown>(`/operator/calls/${encodeURIComponent(callId)}`, { signal });
  return readDto<LeadCall>(data, [...CALL_KEYS]);
}

/** «Tugatish»: tugagan qo'ng'iroqda ham xato emas — joriy holat qaytadi. */
export async function hangupLeadCall(callId: string): Promise<LeadCall> {
  const { data } = await httpClient.post<unknown>(`/operator/calls/${encodeURIComponent(callId)}/hangup`, undefined, { timeout: REQUEST_TIMEOUT.action });
  return readDto<LeadCall>(data, [...CALL_KEYS]);
}

/**
 * Taklif (EQ-02): brauzer softfoni sozlamasi — docs/api-taklif/fe-10-operator-softfon.md. 404 — operatorga softfon
 * berilmagan (mobil raqam yoki faqat stol telefoni).
 */
export async function getSoftphoneConfig(signal?: AbortSignal): Promise<SoftphoneConfig> {
  const { data } = await httpClient.get<unknown>('/operator/softphone', { signal });
  return readDto<SoftphoneConfig>(data, ['wssUrl', 'sipUri', 'authUser', 'authPassword', 'iceServers', 'expiresAt']);
}
