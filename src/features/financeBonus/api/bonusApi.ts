import axios from 'axios';
import { saveBlob, withReadableErrorBody, fileNameFromDisposition } from '../../../shared/api/download';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto, readDtoPage } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import type { LinesResult, MonthKey, OperatorBonusLine, OperatorBonusReport, OperatorBonusRow, ReportResult } from '../model/bonusTypes';

/**
 * Operator bonuslari (FE-44). Backend b0e9ab7 (BE-51): oylik hisobot `GET /admin/finance/operator-bonuses?month=` va
 * uning CSV si `…/csv?month=` — faqat FINANCE va SUPERADMIN (boshqa rol — 403, «ruxsat yo'q»). Query da faqat `month`:
 * gateway `forbidNonWhitelisted` — ortiqcha parametr 400. Bonus qatorlari ro'yxati (§2) va vedomost PDF (§3) hali
 * yo'q — taklif (docs/api-taklif/fe-44-moliya-bonus-cheklar.md); 404 bo'lsa `available: false` / `saved: false`,
 * sahifa «server hali bermaydi» deydi, soxta qator chizilmaydi.
 */

/** Faqat 404 — «endpoint hali yo'q». 403 — ruxsat yo'q (xato holati), u «hali bermaydi» emas. */
const missingStatus = (error: unknown): number | null => {
  if (!axios.isAxiosError(error)) return null;
  return error.response?.status === 404 ? 404 : null;
};

const ROW_KEYS: readonly (keyof OperatorBonusRow)[] = [
  'operatorId', 'operatorName', 'sales', 'salesBonusEarned', 'upsells', 'upsellBonusEarned', 'cancelledCount', 'cancelled',
  'cancelledReturned', 'cancelledFraud', 'salesBonus', 'upsellBonus', 'total',
];

const REPORT_KEYS: readonly (keyof OperatorBonusReport)[] = [
  'month', 'from', 'to', 'closed', 'generatedAt', 'saleBonusSetting', 'upsellBonusSetting', 'items', 'totals',
];

const LINE_KEYS: readonly (keyof OperatorBonusLine)[] = ['id', 'kind', 'leadId', 'amount', 'earnedAt', 'cancelledAt', 'earnedInPeriod', 'cancelledInPeriod'];

/** `GET /admin/finance/operator-bonuses?month=YYYY-MM` — oylik hisobot (`OperatorBonusReportDto`). */
export async function getOperatorBonusReport(month: MonthKey, signal?: AbortSignal): Promise<ReportResult> {
  try {
    const { data } = await httpClient.get<unknown>('/admin/finance/operator-bonuses', { params: { month }, signal });
    const report = readDtoPage<OperatorBonusReport>(data, REPORT_KEYS, ROW_KEYS);
    readDto<OperatorBonusRow>(report.totals, ROW_KEYS);
    return { available: true, report };
  } catch (error) {
    const status = missingStatus(error);
    if (status) return { available: false, status };
    throw error;
  }
}

export interface CsvFile {
  fileName: string;
}

/**
 * `GET /admin/finance/operator-bonuses/csv?month=` — server CSV si (UTF-8 BOM, «;», oxirida «Jami» qatori; JSON
 * hisobot bilan bir xil). Yuklab olish backend auditiga yoziladi (`finance.operator-bonus.export`); audit yozilmasa
 * — 503 va backend matni.
 */
export async function downloadOperatorBonusCsv(month: MonthKey): Promise<CsvFile> {
  try {
    const response = await httpClient.get<Blob>('/admin/finance/operator-bonuses/csv', {
      params: { month },
      responseType: 'blob',
      timeout: REQUEST_TIMEOUT.file,
    });
    if (!(response.data instanceof Blob) || response.data.size === 0) throw new Error('Fayl bo‘sh qaytdi');
    const fileName = fileNameFromDisposition(response.headers['content-disposition'], `operator-bonus_${month}.csv`);
    saveBlob(response.data, fileName);
    return { fileName };
  } catch (error) {
    throw await withReadableErrorBody(error);
  }
}

/** Taklif §2: `GET /admin/finance/operator-bonuses/{operatorId}/lines?month=` — operatorning bonuslari (yozilgan va bekor). */
export async function getOperatorBonusLines(operatorId: string, month: MonthKey, signal?: AbortSignal): Promise<LinesResult> {
  try {
    const { data } = await httpClient.get<unknown>(`/admin/finance/operator-bonuses/${encodeURIComponent(operatorId)}/lines`, { params: { month }, signal });
    const page = readDtoPage<{ items: OperatorBonusLine[] }>(data, ['items'], LINE_KEYS);
    return { available: true, items: page.items };
  } catch (error) {
    const status = missingStatus(error);
    if (status) return { available: false, status };
    throw error;
  }
}

export type StatementResult = { saved: true; fileName: string } | { saved: false; status: number };

/**
 * Bonus vedomosti PDF (BE-124, taklif §3): `GET /admin/finance/operator-bonuses/statement?month=` (blob). Server hali
 * bermasa (404) — `saved: false`, sahifa «hali tayyor emas» deydi.
 */
export async function downloadBonusStatement(month: MonthKey): Promise<StatementResult> {
  try {
    const response = await httpClient.get<Blob>('/admin/finance/operator-bonuses/statement', {
      params: { month },
      responseType: 'blob',
      timeout: REQUEST_TIMEOUT.file,
    });
    if (!(response.data instanceof Blob) || response.data.size === 0) throw new Error('Fayl bo‘sh qaytdi');
    const fileName = fileNameFromDisposition(response.headers['content-disposition'], `operator-bonus_${month}.pdf`);
    saveBlob(response.data, fileName);
    return { saved: true, fileName };
  } catch (error) {
    const status = missingStatus(error);
    if (status) return { saved: false, status };
    throw await withReadableErrorBody(error);
  }
}
