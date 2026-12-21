import axios from 'axios';
import type { components } from '../../../generated/api-types';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { httpClient } from '../../../shared/api/httpClient';
import { withOptionalParams } from '../../../shared/api/optionalParams';
import { readDto } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { shortPersonName } from '../../../shared/lib/personName';
import { getAccountsPage, getStaff, getUserAccount } from '../../staff/api/staffApi';
import { holdCounts, holdsFromActions } from '../lib/fraudLogic';
import type { BlacklistPage, BlacklistQuery, BlacklistRelease, BlacklistReleaseBody } from '../model/blacklistTypes';
import type {
  FeeHold,
  FeeHoldPage,
  FeeHoldQuery,
  FraudActionPage,
  FraudActionQuery,
  FraudCreateBody,
  FraudDecisionAction,
  FraudIncidentDetail,
  FraudIncidentPage,
  FraudIncidentQuery,
} from '../model/fraudTypes';

type Schemas = components['schemas'];
export type PlatformMetrics = Schemas['PlatformMetricsDto'];
export type MetricsRow = Schemas['PlatformLeadMetricsRowDto'] & { worked?: number | null };

/** Hodisalar (BE-35): `state` — Ochiq / Yopilgan; «Hammasi» — parametrsiz. Davr — Toshkent sanalari. */
export async function getFraudIncidents(query: FraudIncidentQuery, signal?: AbortSignal): Promise<FraudIncidentPage> {
  const params = {
    page: query.page ?? 1,
    limit: query.limit ?? 50,
    state: query.state === 'ALL' ? undefined : query.state,
    rule: query.rule,
    from: query.from,
    to: query.to,
  };
  const { data } = await httpClient.get<unknown>('/admin/fraud/incidents', { params, signal });
  return readDto<FraudIncidentPage>(data, ['items', 'total', 'open']);
}

export async function getFraudIncident(id: string, signal?: AbortSignal): Promise<FraudIncidentDetail> {
  const { data } = await httpClient.get<unknown>(`/admin/fraud/incidents/${encodeURIComponent(id)}`, { signal });
  return readDto<FraudIncidentDetail>(data, ['id', 'rule', 'status', 'evidence', 'actions']);
}

/** Qaror: 409 FRAUD_INCIDENT_CLOSED, 400 FRAUD_ACTION_NOT_APPLICABLE, BLOCK da 502 (akkaunt bloklanmadi). */
export async function decideFraudIncident({ id, action, reason }: { id: string; action: FraudDecisionAction; reason: string }): Promise<FraudIncidentDetail> {
  const { data } = await httpClient.post<unknown>(`/admin/fraud/incidents/${encodeURIComponent(id)}/decision`, { action, reason: reason.trim() }, { timeout: REQUEST_TIMEOUT.action });
  return readDto<FraudIncidentDetail>(data, ['id', 'status', 'actions']);
}

/** Qo'lda hodisa ochish: shu qoida va obyekt bo'yicha ochiq hodisa bo'lsa — 409 «… (#12)». */
export async function createFraudIncident(body: FraudCreateBody): Promise<FraudIncidentDetail> {
  const { data } = await httpClient.post<unknown>('/admin/fraud/incidents', { ...body, reason: body.reason.trim() }, { timeout: REQUEST_TIMEOUT.action });
  return readDto<FraudIncidentDetail>(data, ['id', 'rule', 'status']);
}

/** Choralar tarixi (eng yangisi birinchi). */
export async function getFraudActions(query: FraudActionQuery, signal?: AbortSignal): Promise<FraudActionPage> {
  const { data } = await httpClient.get<unknown>('/admin/fraud/actions', { params: { page: 1, limit: 50, ...query }, signal });
  return readDto<FraudActionPage>(data, ['items', 'total']);
}

// ── Nomlar: backend faqat id beradi (taklif — ism maydonlari) ──

/** Foydalanuvchi qisqa ismi («Diyor S.»); topilmasa — `null` (ekranda «—»). */
export async function getPersonName(id: string, signal?: AbortSignal): Promise<string | null> {
  try {
    const account = await getUserAccount(id, signal);
    return account.name ? shortPersonName(account.name) : null;
  } catch (error) {
    if (axios.isAxiosError(error) && error.response && error.response.status < 500) return null;
    throw error;
  }
}

/** Lid mahsuloti («Elektr choynak») — `GET /admin/leads/{id}`. */
export async function getLeadProductName(id: string, signal?: AbortSignal): Promise<string | null> {
  try {
    const { data } = await httpClient.get<unknown>(`/admin/leads/${encodeURIComponent(id)}`, { signal });
    const lead = unwrapApiData(data) as { product?: { name?: unknown } | null; productName?: unknown } | null;
    const name = lead?.product?.name ?? lead?.productName;
    return typeof name === 'string' && name ? name : null;
  } catch (error) {
    if (axios.isAxiosError(error) && error.response && error.response.status < 500) return null;
    throw error;
  }
}

export interface PersonOption {
  id: string;
  name: string;
}

/** «Hodisa ochish» — sotuvchilar yoki operatorlar ro'yxati. */
export async function getPeople(kind: 'AFFILIATE' | 'OPERATOR', signal?: AbortSignal): Promise<PersonOption[]> {
  const accounts = kind === 'OPERATOR'
    ? await getStaff({ roles: ['OPERATOR_LEAD'] }, signal)
    : (await getAccountsPage({ role: 'AFFILIATE', page: 1, limit: 100 }, signal)).items;
  return accounts.map((account) => ({ id: account.id, name: shortPersonName(account.name || account.code) }));
}

/** Platforma ko'rsatkichlari (BE-28 `GET /admin/metrics`): taqqoslash, sotuvchi va operator 7 kunda. */
export async function getMetrics(params: { from: string; to: string; groupBy: 'DAY' | 'AFFILIATE' | 'OPERATOR' }, signal?: AbortSignal): Promise<PlatformMetrics> {
  const { data } = await httpClient.get<unknown>('/admin/metrics', { params, signal });
  return readDto<PlatformMetrics>(data, ['leads']);
}

// ── Ushlab turilgan haqlar — taklif (docs/api-taklif/fe-21-firibgarlik.md §5) ──

const isMissing = (error: unknown) => axios.isAxiosError(error) && error.response?.status === 404;

/** Taklif endpointi yo'q (404) — `actions` dan yig'iladi; javob `fromActions: true` bilan. */
export type FeeHoldResult = FeeHoldPage & { fromActions: boolean };

const ACTIONS_PAGES = 3;

async function holdsFromHistory(signal?: AbortSignal): Promise<FeeHold[]> {
  const items = [];
  for (let page = 1; page <= ACTIONS_PAGES; page += 1) {
    const { data } = await httpClient.get<unknown>('/admin/fraud/actions', { params: { page, limit: 100 }, signal });
    const result = readDto<FraudActionPage>(data, ['items', 'total']);
    items.push(...result.items);
    if (page >= result.totalPages || !result.items.length) break;
  }
  return holdsFromActions(items);
}

function filterHolds(items: readonly FeeHold[], query: FeeHoldQuery): FeeHold[] {
  const search = query.search?.trim().toLowerCase().replace(/^l-/, '');
  return items.filter((item) => (!query.status || item.status === query.status)
    && (!query.rule || item.rule === query.rule)
    && (!query.from || item.heldAt.slice(0, 10) >= query.from)
    && (!query.to || item.heldAt.slice(0, 10) <= query.to)
    && (!search || item.leadId.toLowerCase().includes(search) || (item.affiliateName ?? '').toLowerCase().includes(search)));
}

export async function getFeeHolds(query: FeeHoldQuery, signal?: AbortSignal): Promise<FeeHoldResult> {
  try {
    const { data } = await withOptionalParams(
      async (params) => readDto<FeeHoldPage>((await httpClient.get<unknown>('/admin/fraud/fee-holds', { params, signal })).data, ['items', 'total']),
      { page: query.page ?? 1, limit: query.limit ?? 50, status: query.status, rule: query.rule, from: query.from, to: query.to, search: query.search?.trim() || undefined },
      ['search'],
    );
    return { ...data, fromActions: false };
  } catch (error) {
    if (!isMissing(error)) throw error;
    const all = await holdsFromHistory(signal);
    const items = filterHolds(all, query);
    return { items, total: items.length, page: 1, limit: items.length, totalPages: 1, counts: holdCounts(all), fromActions: true };
  }
}

export async function getFeeHold(leadId: string, signal?: AbortSignal): Promise<FeeHold & { fromActions: boolean }> {
  try {
    const { data } = await httpClient.get<unknown>(`/admin/fraud/fee-holds/${encodeURIComponent(leadId)}`, { signal });
    return { ...readDto<FeeHold>(data, ['leadId', 'status', 'heldAt']), fromActions: false };
  } catch (error) {
    if (!isMissing(error)) throw error;
    const hold = (await holdsFromHistory(signal)).find((item) => item.leadId === leadId);
    if (!hold) throw error;
    return { ...hold, fromActions: true };
  }
}

/** Haqni alohida bekor qilish — taklif (hozir faqat sotuvchini bloklash bilan bekor bo'ladi). */
export async function cancelFeeHold({ leadId, reason }: { leadId: string; reason: string }): Promise<FeeHold> {
  const { data } = await httpClient.post<unknown>(`/admin/fraud/fee-holds/${encodeURIComponent(leadId)}/cancel`, { reason: reason.trim() }, { timeout: REQUEST_TIMEOUT.action });
  return readDto<FeeHold>(data, ['leadId', 'status']);
}

// ── Qora ro'yxat — BE-64 (`admin-blacklist.controller.ts`) ──

/**
 * `GET /admin/fraud/blacklist`: oxirgi chiqarishdan keyin ≥ 2 marta rad etgan raqamlar, oxirgi rad etilgani oldin.
 * Faqat `page`, `limit` va aniq `phone` yuboriladi (boshqa parametr — 400).
 */
export async function getBlacklist(query: BlacklistQuery, signal?: AbortSignal): Promise<BlacklistPage> {
  const params: BlacklistQuery = { page: query.page, limit: query.limit, ...(query.phone ? { phone: query.phone } : {}) };
  const { data } = await httpClient.get<unknown>('/admin/fraud/blacklist', { params, signal });
  return readDto<BlacklistPage>(data, ['items', 'total']);
}

/**
 * Chiqarish: sabab 3–500 belgi, auditda `lead.blacklist.release`. 404 — lid yo'q, 409 — raqam qora ro'yxatda emas.
 * Shu raqamdan keyingi lid «Qora ro‘yxat» belgisisiz keladi.
 */
export async function releaseBlacklist({ leadId, reason }: { leadId: string; reason: string }): Promise<BlacklistRelease> {
  const body: BlacklistReleaseBody = { reason: reason.trim() };
  const { data } = await httpClient.post<unknown>(`/admin/fraud/blacklist/${encodeURIComponent(leadId)}/release`, body, { timeout: REQUEST_TIMEOUT.action });
  return readDto<BlacklistRelease>(data, ['id', 'leadId', 'releasedAt']);
}
