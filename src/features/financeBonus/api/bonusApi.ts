import axios from 'axios';
import { saveBlob, withReadableErrorBody, fileNameFromDisposition } from '../../../shared/api/download';
import { httpClient } from '../../../shared/api/httpClient';
import { readDtoPage } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import type { LinesResult, MonthKey, OperatorBonusLine, OperatorBonusReport, OperatorBonusRow, ReportResult } from '../model/bonusTypes';

/**
 * Operator bonuslari (FE-44) — taklif endpointlari (docs/api-taklif/fe-44-moliya-bonus-cheklar.md §1–§3). Backend be908a7
 * da yo'q: 404 (yoki rol ruxsati hali berilmagan — 403) bo'lsa `available: false` — sahifa «server hali bermaydi»
 * holatini ko'rsatadi, soxta qator chizilmaydi.
 */

const unavailableStatus = (error: unknown): number | null => {
  if (!axios.isAxiosError(error)) return null;
  const status = error.response?.status ?? null;
  return status === 404 || status === 403 ? status : null;
};

const ROW_KEYS: readonly (keyof OperatorBonusRow)[] = [
  'operatorId', 'operatorName', 'confirmed', 'delivered', 'refused', 'pending', 'saleRate', 'salesBonus',
  'upsellBonusEarned', 'upsellBonusEarnedCount', 'upsellBonusCancelled', 'upsellBonusCancelledCount', 'upsellBonus',
  'upsellBonusCount', 'total',
];

const LINE_KEYS: readonly (keyof OperatorBonusLine)[] = ['id', 'leadId', 'amount', 'earnedAt', 'cancelledAt', 'earnedInPeriod', 'cancelledInPeriod'];

/** `GET /admin/finance/operator-bonuses?month=YYYY-MM` — oylik hisobot (taklif §1). */
export async function getOperatorBonusReport(month: MonthKey, signal?: AbortSignal): Promise<ReportResult> {
  try {
    const { data } = await httpClient.get<unknown>('/admin/finance/operator-bonuses', { params: { month }, signal });
    const report = readDtoPage<OperatorBonusReport>(data, ['month', 'from', 'to', 'closed', 'items'], ROW_KEYS);
    return { available: true, report };
  } catch (error) {
    const status = unavailableStatus(error);
    if (status) return { available: false, status };
    throw error;
  }
}

/** `GET /admin/finance/operator-bonuses/{operatorId}/lines?month=` — operator qatorlari: yozilgan va bekor (taklif §2). */
export async function getOperatorBonusLines(operatorId: string, month: MonthKey, signal?: AbortSignal): Promise<LinesResult> {
  try {
    const { data } = await httpClient.get<unknown>(`/admin/finance/operator-bonuses/${encodeURIComponent(operatorId)}/lines`, { params: { month }, signal });
    const page = readDtoPage<{ items: OperatorBonusLine[] }>(data, ['items'], LINE_KEYS);
    return { available: true, items: page.items };
  } catch (error) {
    const status = unavailableStatus(error);
    if (status) return { available: false, status };
    throw error;
  }
}

export type StatementResult = { saved: true; fileName: string } | { saved: false; status: number };

/**
 * Bonus vedomosti PDF (BE-124, taklif §3): `GET /admin/finance/operator-bonuses/statement?month=` (blob). Server hali
 * bermasa (404/403) — `saved: false`, sahifa «server hali bermaydi» deydi.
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
    const status = unavailableStatus(error);
    if (status) return { saved: false, status };
    throw await withReadableErrorBody(error);
  }
}
