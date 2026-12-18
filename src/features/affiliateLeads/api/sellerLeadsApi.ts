import axios from 'axios';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { httpClient } from '../../../shared/api/httpClient';
import { asRecord, readItems, readText, type UnknownRecord } from '../../../shared/api/responseFields';
import { addDays } from '../../../shared/lib/tashkentTime';
import { fetchAllAffiliateLeads, getAffiliateLeads, type AffiliateLead } from '../../affiliate/api/affiliateApi';
import { maskPhone } from '../../affiliate/lib/leadsCsv';
import { hasLocalFilters, matchesLocal } from '../lib/leadView';
import {
  COMMISSION_STATES,
  LEAD_SOURCES,
  LEAD_STATUSES,
  type CommissionState,
  type LeadEvent,
  type LeadSource,
  type LeadStatus,
  type SellerLead,
  type SellerLeadDetail,
  type SellerLeadsPage,
  type SellerLeadsQuery,
  type StreamFacts,
} from '../model/sellerLeadsTypes';

/**
 * Sotuvchi lidlari (BE-28 `GET /affiliate/leads`). Backend faqat `from`, `to`, `page`, `limit` (≤ 100), `streamId`
 * va `status` (lid holati) ni qabul qiladi; boshqa parametr — 400 («property … should not exist»), shuning uchun
 * yuborilmaydi. Qidiruv, buyurtma, pul va manba filtrlari — davrdagi hamma lid olinib, shu yerda saralanadi
 * (taklif: shu filtrlar serverda — docs/api-taklif/fe-33-sotuvchi-lidlar.md §1). Sotuvchi ID si so'rovda yo'q —
 * backend uni tokendan oladi.
 */

const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value : null);
const date = (value: unknown): string | null => (typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null);
const number = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)) ? Number(value) : null);

/**
 * Backend qatori (va bo'lsa taklif maydonlari). Raqam har doim `maskPhone` dan o'tadi: server qanday shaklda
 * bersa ham ekranda va faylda faqat `****4567` (to'liq raqam frontendda hech qayerda yo'q). Noma'lum holat
 * kodi sahifani buzmaydi.
 */
export function parseSellerLead(value: unknown): SellerLead {
  const row = asRecord(value);
  const id = readText(row, 'id');
  const createdAt = date(row.createdAt);
  if (!id || !createdAt) throw new Error('Lid ma’lumoti noto‘g‘ri formatda');
  const rawStatus = readText(row, 'status').toUpperCase();
  const status: LeadStatus = (LEAD_STATUSES as readonly string[]).includes(rawStatus) ? rawStatus as LeadStatus : 'NEW';
  const rawState = readText(row, 'commissionState').toUpperCase();
  const phoneLast4 = maskPhone(readText(row, 'phoneLast4'));
  const source = readText(row, 'source').toUpperCase();
  return {
    id,
    createdAt,
    streamCode: readText(row, 'streamCode'),
    subs: [text(row.sub1), text(row.sub2), text(row.sub3), text(row.sub4), text(row.sub5)],
    phoneLast4,
    status,
    orderStatus: text(row.orderStatus),
    commission: number(row.commission),
    commissionState: (COMMISSION_STATES as readonly string[]).includes(rawState) ? rawState as CommissionState : null,
    // Backend tekshiruvdagi arizaga raqam o'rniga faqat «****» beradi (LID-5); taklif — `underReview: true`.
    underReview: row.underReview === true || (phoneLast4 !== '' && !/\d/.test(phoneLast4)),
    source: (LEAD_SOURCES as readonly string[]).includes(source) ? source as LeadSource : null,
    statusAt: date(row.statusAt),
    nextCallAt: date(row.nextCallAt),
    attempts: number(row.attempts),
    orderStatusAt: date(row.orderStatusAt),
  };
}

/** Backend filtrlari: davr, sahifa va lid holati. */
const serverParams = (query: SellerLeadsQuery) => ({ from: query.from, to: query.to, streamId: query.streamId, status: query.status });

export async function getSellerLeads(query: SellerLeadsQuery, signal?: AbortSignal): Promise<SellerLeadsPage> {
  if (!hasLocalFilters(query)) {
    const page = await getAffiliateLeads({ ...serverParams(query), page: query.page, limit: query.limit }, signal);
    const raw = readItems(page, 'items');
    if (!raw) throw new Error('Lidlar ro‘yxati noto‘g‘ri formatda');
    const items = raw.map(parseSellerLead);
    const read = (record: UnknownRecord, key: string, fallback: number) => number(record[key]) ?? fallback;
    const record = asRecord(page);
    const limit = read(record, 'limit', query.limit);
    const total = read(record, 'total', items.length);
    return {
      items,
      total,
      page: read(record, 'page', query.page),
      limit,
      totalPages: read(record, 'totalPages', Math.ceil(total / Math.max(limit, 1))),
      local: false,
      truncated: false,
    };
  }
  // Mahalliy saralash: davrdagi hamma lid (sahifa va lid holati serverda), qolgan filtr — shu yerda.
  const all = await fetchAllAffiliateLeads(serverParams(query), signal);
  const items = all.items.map(parseSellerLead).filter((lead) => matchesLocal(lead, query));
  const start = (query.page - 1) * query.limit;
  return {
    items: items.slice(start, start + query.limit),
    total: items.length,
    page: query.page,
    limit: query.limit,
    totalPages: Math.ceil(items.length / query.limit),
    local: true,
    truncated: all.truncated,
  };
}

/**
 * CSV (hujjat-statistika-csv, 2-fayl «Lidlar»): ekrandagi davr va filtrlar bo'yicha hamma lid — backend qatorlari
 * aynan (FE-06 `buildLeadsCsv` ga), mahalliy filtrlar qo'llangan holda. Eng ko'pi 5 000 ta (`truncated`).
 */
export async function fetchSellerLeadsForCsv(query: SellerLeadsQuery, signal?: AbortSignal): Promise<{ items: AffiliateLead[]; truncated: boolean }> {
  const all = await fetchAllAffiliateLeads(serverParams(query), signal);
  const items = hasLocalFilters(query) ? all.items.filter((row) => matchesLocal(parseSellerLead(row), query)) : all.items;
  return { items, truncated: all.truncated };
}

function parseEvent(value: unknown): LeadEvent | null {
  const row = asRecord(value);
  const type = readText(row, 'type').toUpperCase();
  const at = date(row.at);
  if (!type || !at) return null;
  const postback = row.postback && typeof row.postback === 'object' ? asRecord(row.postback) : null;
  return {
    type,
    at,
    postback: postback ? {
      event: readText(postback, 'event'),
      httpStatus: number(postback.httpStatus),
      attempt: number(postback.attempt),
      maxAttempts: number(postback.maxAttempts),
      ok: postback.ok === true || ((number(postback.httpStatus) ?? 0) >= 200 && (number(postback.httpStatus) ?? 0) < 300),
    } : null,
  };
}

/** Taklif endpointi yo'q (404) — tafsilot ro'yxat qatoridan: lid yo'li holatlardan (mahsulot va narx — sahifadan, `withStreamFacts`). */
export const detailFromRow = (lead: SellerLead): SellerLeadDetail => ({
  lead,
  productName: null,
  salePrice: null,
  deliveryFee: null,
  balance: null,
  events: [],
  fromRow: true,
});

/** Telefon sahifasi to'g'ridan ochilganda (keshda qator yo'q): oxirgi 90 kun lidlari orasidan, topilishi bilan to'xtaydi. */
export async function findSellerLead(id: string, today: string, signal?: AbortSignal): Promise<SellerLead | null> {
  const params = { from: addDays(today, -89), to: today };
  for (let page = 1; page <= 50; page += 1) {
    const result = await getAffiliateLeads({ ...params, page, limit: 100 }, signal);
    const found = result.items.find((row) => String(row.id) === id);
    if (found) return parseSellerLead(found);
    if (page >= result.totalPages) return null;
  }
  return null;
}

/**
 * Lid tafsiloti — taklif `GET /affiliate/leads/{id}` (§3): qator maydonlari + mahsulot, narx, hodisalar (vaqt va
 * postback). Backendda hali yo'q — 404 bo'lsa tafsilot ro'yxat qatoridan yig'iladi (qator keshda bo'lmasa —
 * oxirgi 90 kun ichidan qidiriladi); topilmasa — xato holati.
 */
export async function getSellerLeadDetail(id: string, row: SellerLead | null, today: string, signal?: AbortSignal): Promise<SellerLeadDetail> {
  try {
    const { data } = await httpClient.get<unknown>(`/affiliate/leads/${encodeURIComponent(id)}`, { signal });
    const value = asRecord(unwrapApiData(data));
    const lead = parseSellerLead(value);
    const events = (readItems(value, 'events') ?? []).map(parseEvent).filter((event): event is LeadEvent => event !== null);
    return {
      lead,
      productName: text(value.productName),
      salePrice: number(value.salePrice),
      deliveryFee: number(value.deliveryFee),
      balance: number(value.balance),
      events: events.sort((a, b) => a.at.localeCompare(b.at)),
      fromRow: false,
    };
  } catch (error) {
    if (!axios.isAxiosError(error) || error.response?.status !== 404) throw error;
    const lead = row ?? await findSellerLead(id, today, signal);
    if (!lead) throw error;
    return detailFromRow(lead);
  }
}

/**
 * Mahsulot nomi va mijozga ko'rinadigan narx tafsilotda bo'lmasa — lid kelgan sotuvchi sahifasidan
 * (`GET /affiliate/streams`: `productName`, `salePrice`). Yetkazish narxi sahifada yo'q — ko'rsatilmaydi.
 */
export function withStreamFacts(detail: SellerLeadDetail, facts: StreamFacts | null): SellerLeadDetail {
  if (!facts) return detail;
  return { ...detail, productName: detail.productName ?? facts.productName, salePrice: detail.salePrice ?? facts.salePrice };
}
