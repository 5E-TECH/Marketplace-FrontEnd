import { downloadFile } from '../../../shared/api/download';
import { getWithdrawals, PAGE_MAX } from '../../financeWithdrawals/api/withdrawalsApi';
import type { Withdrawal } from '../../financeWithdrawals/model/withdrawalTypes';
import { getSellerDirectory } from '../../selfEmployedReview/api/selfEmployedApi';
import { httpStatus } from '../../wholesalerCabinet/lib/httpStatus';
import type { FileResult, MonthKey, StatementPeriod } from '../model/taxTypes';

/**
 * Soliq hisobotlari (FE-43). Real backend: to'langan so'rovlar `GET /admin/finance/withdrawals?status=PAID&page&limit`
 * (ADMIN, FINANCE, SUPERADMIN; `limit ≤ 100`, boshqa parametr — 400) va JShShIR arizalari
 * `GET /admin/finance/self-employed` (har sotuvchining oxirgi arizasi). Backendda oy filtri yo'q — hamma to'langan
 * so'rovlar 100 talab o'qiladi va oy brauzerda ajratiladi (`buildTaxRegistry`). Taklif (BE-63,
 * docs/api-taklif/fe-43-soliq-hisobotlari.md): XLSX fayli §2 va sotuvchi daromad ma'lumotnomasi §3 — server 404
 * bersa `saved: false`, sahifa «server hali bermaydi» holatini ko'rsatadi (soxta fayl yo'q).
 */

/** Brauzerda yig'iladigan to'langan so'rovlar chegarasi: 100 sahifa × 100 (10 000 ta). */
export const PAID_MAX_PAGES = 100;

/** To'langan so'rovlar juda ko'p — reestrni brauzerda yig'ib bo'lmaydi (server reestri kerak, taklif §1). */
export class TooManyPayoutsError extends Error {
  constructor(readonly total: number) {
    super(`To‘langan so‘rovlar ${total} ta — brauzerda yig‘ilmaydi`);
    this.name = 'TooManyPayoutsError';
  }
}

async function readAllPaid(signal?: AbortSignal): Promise<{ items: Withdrawal[]; total: number; changed: boolean }> {
  const first = await getWithdrawals({ status: 'PAID', page: 1, limit: PAGE_MAX }, signal);
  const pages = Math.ceil(first.total / PAGE_MAX);
  if (pages > PAID_MAX_PAGES) throw new TooManyPayoutsError(first.total);
  const byId = new Map(first.items.map((item) => [String(item.id), item]));
  let changed = false;
  // 4 tadan parallel — sahifalar `createdAt` kamayishi bo'yicha (backend tartibi).
  for (let start = 2; start <= pages; start += 4) {
    const batch = await Promise.all(
      Array.from({ length: Math.min(4, pages - start + 1) }, (_, index) => getWithdrawals({ status: 'PAID', page: start + index, limit: PAGE_MAX }, signal)),
    );
    for (const result of batch) {
      if (result.total !== first.total) changed = true;
      for (const item of result.items) byId.set(String(item.id), item);
    }
  }
  return { items: [...byId.values()], total: first.total, changed: changed || byId.size !== first.total };
}

/**
 * Hamma to'langan so'rovlar. O'qish paytida yangi «To‘landi» qo'shilsa sahifalar siljiydi (qator takrorlanadi yoki
 * tushib qoladi) — `total` o'zgargan bo'lsa bir marta qayta o'qiladi; takror qatorlar ID bo'yicha bitta.
 */
export async function getAllPaidWithdrawals(signal?: AbortSignal): Promise<Withdrawal[]> {
  const read = await readAllPaid(signal);
  if (!read.changed) return read.items;
  return (await readAllPaid(signal)).items;
}

/** Sotuvchi ma'lumotnomasi (ism, JShShIR oxirgi 4 raqami, ariza) — hamma sahifalar. */
export const getFullSellerDirectory = (signal?: AbortSignal) => getSellerDirectory(signal, Number.POSITIVE_INFINITY);

async function serverFile(request: () => Promise<{ fileName: string }>): Promise<FileResult> {
  try {
    const { fileName } = await request();
    return { saved: true, fileName };
  } catch (error) {
    if (httpStatus(error) === 404) return { saved: false, status: 404 };
    throw error;
  }
}

/** Taklif §2: `GET /admin/finance/tax/registry/export?month&format=xlsx` — server fayli (to'liq JShShIR, audit). */
export function downloadTaxRegistryXlsx(month: MonthKey, fallbackName: string): Promise<FileResult> {
  return serverFile(() => downloadFile('/admin/finance/tax/registry/export', fallbackName, { params: { month, format: 'xlsx' } }));
}

/** Taklif §3: `GET /affiliate/tax/income-statement?period=YYYY-MM|YYYY` — sotuvchi daromad va soliq ma'lumotnomasi (PDF). */
export function downloadIncomeStatement(period: StatementPeriod, fallbackName: string): Promise<FileResult> {
  return serverFile(() => downloadFile('/affiliate/tax/income-statement', fallbackName, { params: { period } }));
}
