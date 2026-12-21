import axios from 'axios';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { downloadFile, type DownloadedFile } from '../../../shared/api/download';
import { httpClient } from '../../../shared/api/httpClient';
import { withOptionalParams } from '../../../shared/api/optionalParams';
import { readDto } from '../../../shared/api/readDto';
import { asRecord, readItems, readNumber, readText } from '../../../shared/api/responseFields';
import { csvFileName } from '../../../shared/lib/csv';
import { operatorKpiFileName } from '../lib/operatorKpiCsv';
import {
  MISSING,
  type AffiliateBalances,
  type FinanceRow,
  type MetricsGroupBy,
  type MetricsQuery,
  type MetricsRow,
  type Missing,
  type OfferRefusals,
  type OfferRegionRow,
  type PlatformMetrics,
  type StreamMetricsRow,
  type VariantReport,
} from '../model/metricsTypes';

/**
 * Ko'rsatkichlar API si (FE-22). Real: BE-46 `GET /admin/metrics`, BE-39 `GET /admin/reports/s1-s3` (+ `/csv`).
 * Taklif (404 — blok «API kutilmoqda» holatida, sahifa ishlayveradi): nazoratchi ko'rsatkichlari, sotuvchi sahifalari,
 * offer rad sabablari va viloyatlari, sotuvchilar balansi — docs/api-taklif/fe-22-dashboard-hisobotlar.md.
 */

const ROW_KEYS = ['key', 'confirmed', 'delivered', 'refused'] as const;

function parseRow(value: unknown): MetricsRow {
  const record = asRecord(value);
  if (ROW_KEYS.some((key) => !(key in record))) throw new Error('Ko‘rsatkich qatori kutilgan formatda emas');
  return { ...(record as unknown as MetricsRow), key: readText(record, 'key') };
}

function parseFinance(value: unknown): PlatformMetrics['finance'] {
  if (value === null || value === undefined) return null;
  const record = asRecord(value);
  const rows = readItems(record, 'rows');
  if (!rows || !('totals' in record)) throw new Error('Moliya ko‘rsatkichlari kutilgan formatda emas');
  return { rows: rows.map((row) => asRecord(row) as unknown as FinanceRow), totals: asRecord(record.totals) as unknown as FinanceRow };
}

/** BE-46 javobi: `{ from, to, groupBy, leads: { rows, totals }, finance }`. */
export function parsePlatformMetrics(value: unknown, query: MetricsQuery): PlatformMetrics {
  const data = readDto<{ leads: unknown; finance?: unknown; from?: string; to?: string; groupBy?: MetricsGroupBy }>(value, ['leads']);
  const leads = asRecord(data.leads);
  const rows = readItems(leads, 'rows');
  if (!rows || !leads.totals) throw new Error('Ko‘rsatkichlar kutilgan formatda emas');
  return {
    from: data.from ?? query.from,
    to: data.to ?? query.to,
    groupBy: data.groupBy ?? query.groupBy,
    rows: rows.map(parseRow),
    totals: parseRow(leads.totals),
    finance: parseFinance(data.finance),
  };
}

/** Platforma ko'rsatkichlari (BE-46): ADMIN va SUPERADMIN; davr ≤ 366 kun; moliya 8 s dan oshsa — 503 RECONCILIATION_TIMEOUT. */
export async function getPlatformMetrics(query: MetricsQuery, signal?: AbortSignal): Promise<PlatformMetrics> {
  const { data } = await httpClient.get<unknown>('/admin/metrics', { params: query, signal });
  return parsePlatformMetrics(data, query);
}

const isNotFound = (error: unknown) => axios.isAxiosError(error) && error.response?.status === 404;

/** BE-55 `team` (`SupervisorTeamRefDto`): jamoa yo'q — null. */
function parseTeam(value: unknown): PlatformMetrics['team'] {
  if (value === null || value === undefined) return null;
  const team = asRecord(value);
  const id = readText(team, 'id');
  if (!id) return null;
  const supervisorId = readText(team, 'supervisorId');
  const supervisorName = readText(team, 'supervisorName');
  return { id, supervisorId: supervisorId || null, supervisorName: supervisorName || null };
}

/**
 * Nazoratchi ko'rsatkichlari — BE-55 `GET /supervisor/metrics?from&to&groupBy=DAY|OPERATOR` (faqat SUPERVISOR, faqat
 * o'z jamoasi operatorlari; javobda `team` va `operators` ham). 404 (eski backend) — `MISSING`.
 */
export async function getSupervisorMetrics(query: MetricsQuery, signal?: AbortSignal): Promise<PlatformMetrics | Missing> {
  try {
    const { data } = await httpClient.get<unknown>('/supervisor/metrics', { params: query, signal });
    const value = asRecord(unwrapApiData(data));
    return {
      ...parsePlatformMetrics(data, query),
      team: parseTeam(value.team),
      operators: (readItems(value, 'operators') ?? []).map((item) => asRecord(item)).map((item) => ({ id: readText(item, 'id'), name: readText(item, 'name') })).filter((item) => item.id),
    };
  } catch (error) {
    if (isNotFound(error)) return MISSING;
    throw error;
  }
}

/**
 * Operatorlar KPI fayli (BE-79 `GET /admin/metrics/operators/export`, faqat ADMIN/SUPERADMIN): CSV — server tayyorlaydi
 * va auditga yozadi (`operator-kpi.export`); qiymatlar `GET /admin/metrics?groupBy=OPERATOR` bilan bir funksiyadan.
 * Parametrlar faqat `from`, `to` (`format` sukut — csv): ortiqcha parametr — 400 (forbidNonWhitelisted).
 */
export function downloadOperatorKpi(query: { from: string; to: string }): Promise<DownloadedFile> {
  return downloadFile('/admin/metrics/operators/export', operatorKpiFileName(query.from, query.to), { params: { from: query.from, to: query.to } });
}

/** Sotuvchi kesimi taklif filtrlari: mahsulot va holat (dizayn: «[taklif: Mahsulot va Holat filtrlari API da yo‘q]»). */
export const AFFILIATE_OPTIONAL = ['productId', 'affiliateStatus'] as const;

/**
 * Sotuvchilar kesimi: `groupBy=AFFILIATE` + taklif `productId`, `affiliateStatus`. Backend rad etsa (400) — filtrsiz
 * qayta so'rov va `dropped`: sahifa hamma sotuvchini «Filtr API da yo‘q» izohi bilan ko'rsatadi.
 */
export async function getAffiliateMetrics(
  query: Omit<MetricsQuery, 'groupBy'> & { productId?: string; affiliateStatus?: string },
  signal?: AbortSignal,
): Promise<{ metrics: PlatformMetrics; dropped: string[] }> {
  const base: MetricsQuery = { from: query.from, to: query.to, groupBy: 'AFFILIATE' };
  const { data, dropped } = await withOptionalParams(
    async (params) => parsePlatformMetrics((await httpClient.get<unknown>('/admin/metrics', { params, signal })).data, base),
    { ...base, productId: query.productId, affiliateStatus: query.affiliateStatus },
    AFFILIATE_OPTIONAL,
  );
  return { metrics: data, dropped };
}

/** Sotuvchi sahifalari — taklif `GET /admin/metrics/streams?from&to&affiliateId` (BE-28 STREAM kesimi faqat sotuvchining o‘ziga). */
export async function getStreamMetrics(query: { from: string; to: string; affiliateId: string }, signal?: AbortSignal): Promise<StreamMetricsRow[] | Missing> {
  try {
    const { data } = await httpClient.get<unknown>('/admin/metrics/streams', { params: query, signal });
    const rows = readItems(unwrapApiData(data), 'rows', 'items');
    if (!rows) throw new Error('Sahifalar kesimi kutilgan formatda emas');
    return rows.map((row): StreamMetricsRow => ({ ...parseRow(row), code: readText(asRecord(row), 'code', 'key') }));
  } catch (error) {
    if (isNotFound(error)) return MISSING;
    throw error;
  }
}

/** Offer rad sabablari — taklif `GET /admin/reports/offers/{productId}/refusals?from&to`. */
export async function getOfferRefusals(query: { from: string; to: string; productId: string }, signal?: AbortSignal): Promise<OfferRefusals | Missing> {
  try {
    const { data } = await httpClient.get<unknown>(`/admin/reports/offers/${encodeURIComponent(query.productId)}/refusals`, { params: { from: query.from, to: query.to }, signal });
    const record = asRecord(unwrapApiData(data));
    const outcomes = asRecord(record.outcomes);
    return {
      validLeads: readNumber(record, ['validLeads']),
      finished: readNumber(record, ['finished']),
      outcomes: {
        confirmed: readNumber(outcomes, ['confirmed']),
        refused: readNumber(outcomes, ['refused']),
        noContact: readNumber(outcomes, ['noContact']),
        inProgress: readNumber(outcomes, ['inProgress']),
      },
      reasons: (readItems(record, 'reasons') ?? []).map(asRecord).map((row) => ({ reason: readText(row, 'reason'), count: readNumber(row, ['count']) })),
      notTaken: readNumber(record, ['notTaken']),
    };
  } catch (error) {
    if (isNotFound(error)) return MISSING;
    throw error;
  }
}

/** Offer viloyatlar kesimi — taklif `GET /admin/reports/offers/{productId}/regions?from&to` (mijoz manzili bo'yicha). */
export async function getOfferRegions(query: { from: string; to: string; productId: string }, signal?: AbortSignal): Promise<OfferRegionRow[] | Missing> {
  try {
    const { data } = await httpClient.get<unknown>(`/admin/reports/offers/${encodeURIComponent(query.productId)}/regions`, { params: { from: query.from, to: query.to }, signal });
    const rows = readItems(unwrapApiData(data), 'rows', 'items');
    if (!rows) throw new Error('Viloyatlar kesimi kutilgan formatda emas');
    return rows.map(asRecord).map((row) => ({
      regionId: readText(row, 'regionId') || null,
      name: readText(row, 'name'),
      leads: readNumber(row, ['leads']),
      validLeads: readNumber(row, ['validLeads']),
      confirmed: readNumber(row, ['confirmed']),
      delivered: readNumber(row, ['delivered']),
      refused: readNumber(row, ['refused']),
    }));
  } catch (error) {
    if (isNotFound(error)) return MISSING;
    throw error;
  }
}

/** «Sotuvchilarda N so‘m» — taklif `GET /admin/finance/affiliate-balances` (ushlab turilgan va mavjud haq jami). */
export async function getAffiliateBalances(signal?: AbortSignal): Promise<AffiliateBalances | Missing> {
  try {
    const { data } = await httpClient.get<unknown>('/admin/finance/affiliate-balances', { signal });
    const record = asRecord(unwrapApiData(data));
    if (!('held' in record) || !('available' in record)) throw new Error('Balans kutilgan formatda emas');
    return {
      held: readNumber(record, ['held']),
      heldOrders: readNumber(record, ['heldOrders']),
      available: readNumber(record, ['available']),
      requested: readNumber(record, ['requested']),
      requestedCount: readNumber(record, ['requestedCount']),
      transferDay: readText(record, 'transferDay') || null,
      transferReceivedAt: readText(record, 'transferReceivedAt') || null,
      generatedAt: readText(record, 'generatedAt') || null,
    };
  } catch (error) {
    if (isNotFound(error)) return MISSING;
    throw error;
  }
}

/** S1 va S3 sinovi (BE-39): variant va mahsulot kesimi, faqat admin. */
export async function getVariantReport(query: { from: string; to: string; productId?: string }, signal?: AbortSignal): Promise<VariantReport> {
  const { data } = await httpClient.get<unknown>('/admin/reports/s1-s3', { params: query, signal });
  return readDto<VariantReport>(data, ['rows', 'targetAcceptedPerVariant']);
}

/** S1/S3 CSV (UTF-8 BOM, «;») — backend tayyorlaydi; nom serverdan. */
export function downloadVariantCsv(query: { from: string; to: string; productId?: string }): Promise<DownloadedFile> {
  return downloadFile('/admin/reports/s1-s3/csv', csvFileName('s1-s3-sinov', query.from, query.to), { params: query });
}
