import { httpClient } from '../../../shared/api/httpClient';
import { readDto } from '../../../shared/api/readDto';
import { isRouteMissing } from '../../financeAccounts/api/accountsApi';
import { MISSING, type Served } from '../../financeAccounts/model/accountTypes';
import { getWithdrawals, PAGE_MAX } from '../../financeWithdrawals/api/withdrawalsApi';
import { isOpen } from '../../financeWithdrawals/lib/withdrawalView';
import type { Withdrawal, WithdrawalStatus } from '../../financeWithdrawals/model/withdrawalTypes';
import type { CashFlowRow, FinancePanel, PanelRange, PanelWithdrawals } from '../model/panelTypes';

/**
 * Moliya paneli API (FE-82). Taklif `GET /admin/finance/panel?from&to` (docs/api-taklif/fe-82-moliya-paneli.md) —
 * faqat `from` va `to` yuboriladi (boshqa parametr — 400). Yo'l yo'q (404 «Cannot GET») — `MISSING`: pul oqimining
 * chiqim qismi va yechish muddati «server hali bermaydi» holatida, qolgan bloklar real API lardan.
 */

const FORMAT_ERROR = 'Server javobi kutilgan formatda emas';

export async function getFinancePanel(range: PanelRange, signal?: AbortSignal): Promise<Served<FinancePanel>> {
  try {
    const { data } = await httpClient.get<unknown>('/admin/finance/panel', { params: { from: range.from, to: range.to }, signal });
    const panel = readDto<FinancePanel>(data, ['generatedAt', 'from', 'to', 'cashFlow', 'withdrawals']);
    const rows = (panel.cashFlow as { rows?: unknown } | null)?.rows;
    if (!Array.isArray(rows) || !panel.cashFlow.totals) throw new Error(FORMAT_ERROR);
    readDto<PanelWithdrawals>(panel.withdrawals, ['paidCount', 'paidAmount', 'paidNet', 'medianHours']);
    rows.forEach((row) => readDto<CashFlowRow>(row, ['day', 'inflow', 'outflow', 'net']));
    return panel;
  } catch (error) {
    if (isRouteMissing(error)) return MISSING;
    throw error;
  }
}

const OPEN: readonly WithdrawalStatus[] = ['REQUESTED', 'APPROVED', 'PAYING'];
/** Har holat bo'yicha ko'pi bilan 20 sahifa (2 000 so'rov) — undan ko'p ochiq so'rov pilotda bo'lmaydi. */
const MAX_PAGES = 20;

/**
 * Ochiq pul yechish so'rovlari (REQUESTED, APPROVED, PAYING) — haqiqiy `GET /admin/finance/withdrawals` (BE-32), har
 * holat 100 talik sahifalarda (backend jami bermaydi). «To‘lovga kutilayotgan» va «24 soatdan oshgan» shundan.
 */
export async function getOpenWithdrawals(signal?: AbortSignal): Promise<Withdrawal[]> {
  const items: Withdrawal[] = [];
  for (const status of OPEN) {
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const result = await getWithdrawals({ status, page, limit: PAGE_MAX }, signal);
      items.push(...result.items.filter((item) => item.status === status && isOpen(item)));
      if (page >= result.totalPages || result.items.length < PAGE_MAX) break;
    }
  }
  return items;
}
