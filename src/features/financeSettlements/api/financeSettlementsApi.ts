import { fetchFile, saveBlob, type FetchedFile } from '../../../shared/api/download';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { parseBankFile } from '../lib/financeSettlementView';
import type {
  BankFileResult,
  FinanceAct,
  FinanceDispute,
  FinanceSettlement,
  SettlementListParams,
  SettlementPage,
  SettlementRunResult,
  SettlementSettings,
  SettlementSettingsInput,
} from '../model/financeSettlementTypes';

/**
 * Moliya: optovik aktlari (FE-51). BE-33 `admin-settlements.controller.ts` (ro'yxat, PDF, bank fayli, «To'landi»,
 * qo'lda ishga tushirish, sozlamalar) va BE-46 `admin-act-responses.controller.ts` (e'tirozlar, akt, javob).
 * Ko'rish — ADMIN, FINANCE, SUPERADMIN; amallar — FINANCE va SUPERADMIN; sozlamani o'zgartirish — faqat SUPERADMIN.
 */

/** Backend `limit` chegarasi (`@Max(100)`). */
export const SETTLEMENT_PAGE_MAX = 100;

const PAGE_KEYS = ['items', 'total', 'page', 'limit', 'totalPages'] as const;
const ACT_KEYS = ['settlement', 'acceptedAt', 'disputes'] as const;
const DISPUTE_KEYS = ['id', 'settlementId', 'status', 'comment'] as const;

export async function getFinanceSettlements(params: SettlementListParams, signal?: AbortSignal): Promise<SettlementPage> {
  const { data } = await httpClient.get<unknown>('/admin/finance/settlements', {
    params: { page: params.page, limit: params.limit, status: params.status, periodEnd: params.periodEnd, wholesalerId: params.wholesalerId },
    signal,
  });
  return readDto<SettlementPage>(data, PAGE_KEYS);
}

/** Akt, optovik qabuli va e'tirozlar (moliya uchun — egasi tekshirilmaydi, `answeredBy`, `paidBy` bilan). */
export async function getFinanceAct(id: string, signal?: AbortSignal): Promise<FinanceAct> {
  const { data } = await httpClient.get<unknown>(`/admin/finance/act-responses/acts/${encodeURIComponent(id)}`, { signal });
  return readDto<FinanceAct>(data, ACT_KEYS);
}

/** Optovik e'tirozlari: ochiqlari birinchi, eskisi oldin (backend tartibi). */
export async function getFinanceDisputes(params: { status?: 'OPEN' | 'ANSWERED'; settlementId?: string; page?: number; limit?: number }, signal?: AbortSignal): Promise<{ items: FinanceDispute[]; total: number }> {
  const { data } = await httpClient.get<unknown>('/admin/finance/act-responses/disputes', {
    params: { status: params.status, settlementId: params.settlementId, page: params.page ?? 1, limit: params.limit ?? SETTLEMENT_PAGE_MAX },
    signal,
  });
  return readDto<{ items: FinanceDispute[]; total: number }>(data, ['items', 'total']);
}

/** E'tirozga javob (3–2000 belgi) — optovik aktida ko'rinadi; ikkinchi javob — 409. Faqat FINANCE va SUPERADMIN. */
export async function answerFinanceDispute({ id, comment }: { id: string; comment: string }): Promise<FinanceDispute> {
  const { data } = await httpClient.post<unknown>(`/admin/finance/act-responses/disputes/${encodeURIComponent(id)}/answer`, { comment }, { timeout: REQUEST_TIMEOUT.action });
  return readDto<FinanceDispute>(data, DISPUTE_KEYS);
}

/**
 * «To'landi»: faqat bank fayliga chiqqan (EXPORTED) akt; ledgerga fayldagi summa. Takror — o'sha natija. Backend shundan
 * keyin optovikka «Pul o'tkazildi» xabarini yuboradi (bitta — `dedupeKey`).
 */
export async function markSettlementPaid(id: string): Promise<FinanceSettlement> {
  const { data } = await httpClient.post<unknown>(`/admin/finance/settlements/${encodeURIComponent(id)}/paid`, {}, { timeout: REQUEST_TIMEOUT.action });
  return readDto<FinanceSettlement>(data, ['id', 'status']);
}

/** Hisob-kitobni qo'lda ishga tushirish (cron — dushanba 09:00). Takror xavfsiz. */
export async function runSettlements(): Promise<SettlementRunResult> {
  const { data } = await httpClient.post<unknown>('/admin/finance/settlements/run', {}, { timeout: REQUEST_TIMEOUT.action });
  return readDto<SettlementRunResult>(data, ['periodEnd', 'skipped', 'settlements', 'items']);
}

export async function getSettlementSettings(signal?: AbortSignal): Promise<SettlementSettings> {
  const { data } = await httpClient.get<unknown>('/admin/finance/settlements/settings', { signal });
  return readDto<SettlementSettings>(data, ['returnWindowDays']);
}

/** Faqat SUPERADMIN: berilgan maydonlar tarixga yoziladi, berilmagani o'zgarmaydi. */
export async function updateSettlementSettings(input: SettlementSettingsInput): Promise<SettlementSettings> {
  const { data } = await httpClient.put<unknown>('/admin/finance/settlements/settings', input, { timeout: REQUEST_TIMEOUT.action });
  return readDto<SettlementSettings>(data, ['returnWindowDays']);
}

/** Akt-sverka PDF (backend: `akt-sverka_<raqam>_<davr oxiri>.pdf`). */
export function fetchFinanceActPdf(settlement: Pick<FinanceSettlement, 'id' | 'number' | 'periodEnd'>): Promise<FetchedFile> {
  return fetchFile(`/admin/finance/settlements/${encodeURIComponent(settlement.id)}/act.pdf`, `akt-sverka_${settlement.number}_${settlement.periodEnd}.pdf`);
}

/**
 * Bank to'lov topshiriqnomasi fayli (davr oxiri — yakshanba): davrning tayyor aktlari muzlatiladi, faylda — muzlatilgan
 * summalar. Fayl brauzerga saqlanadi; qatorlar soni va summasi fayl matnidan sanaladi (TC3). 404 — to'lanadigan akt
 * yo'q, 409 — to'lovchi yoki optovik rekviziti to'liq emas (server matni).
 */
export async function downloadBankFile(periodEnd: string): Promise<BankFileResult> {
  const file = await fetchFile('/admin/finance/settlements/bank-file', `bank-topshiriqnoma_${periodEnd}.csv`, { params: { periodEnd } });
  const parsed = parseBankFile(await file.blob.text());
  saveBlob(file.blob, file.fileName);
  return { fileName: file.fileName, ...parsed };
}
