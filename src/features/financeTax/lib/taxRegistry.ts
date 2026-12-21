import type { Withdrawal } from '../../financeWithdrawals/model/withdrawalTypes';
import type { SellerEntry } from '../../selfEmployedReview/model/selfEmployedTypes';
import { buildCsv, csvFileName, formatCsvDate, type CsvColumn } from '../../../shared/lib/csv';
import type { MonthKey, StatementPeriod, TaxRegistry, TaxRegistryRow, TaxRegistryTotals } from '../model/taxTypes';

/**
 * 1% soliq reestri qoidalari (FE-43, MOL-8). Hamma summa — serverdagi so'rov qiymatlari (`amount`, `taxAmount`,
 * `netAmount`); frontend faqat qo'shadi, foizni o'zi hisoblamaydi (backend 1% ni yuqoriga yaxlitlaydi —
 * `withdrawalTax = ceil(amount / 100)`). Oy — `paidAt` ning Toshkent oyi: ledgerdagi TAX yozuvi «To‘landi» bilan bitta
 * tranzaksiyada yoziladi, shuning uchun reestr jami = shu oydagi TAX yozuvlari yig'indisi.
 */

const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const YEAR = /^\d{4}$/;

/** Vaqt (ms yoki ISO) → Toshkent oyi `YYYY-MM`. */
export function monthOf(value: number | string): MonthKey {
  const time = typeof value === 'string' ? Date.parse(value) : value;
  return new Date(time + TASHKENT_OFFSET_MS).toISOString().slice(0, 7);
}

/** `shiftMonth('2027-01', -1)` → «2026-12». */
export function shiftMonth(month: MonthKey, delta: number): MonthKey {
  const [year, index] = month.split('-').map(Number);
  return new Date(Date.UTC(year, index - 1 + delta, 1)).toISOString().slice(0, 7);
}

/** Oy tanlovi: joriy oydan orqaga `count` ta (yangisi birinchi). */
export function monthOptions(current: MonthKey, count = 12): MonthKey[] {
  return Array.from({ length: count }, (_, index) => shiftMonth(current, -index));
}

export const isMonthKey = (value: string | null | undefined): value is MonthKey => Boolean(value && MONTH.test(value));
export const isYearKey = (value: string | null | undefined): value is string => Boolean(value && YEAR.test(value));

/** Oy chegaralari: `2026-12` → 2026-12-01 … 2026-12-31 (Toshkent kuni). */
export function monthRange(month: MonthKey): { from: string; to: string } {
  const [year, index] = month.split('-').map(Number);
  const last = new Date(Date.UTC(year, index, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
}

/** Davr (oy yoki yil) chegaralari. */
export function periodRange(period: StatementPeriod): { from: string; to: string } {
  return isYearKey(period) ? { from: `${period}-01-01`, to: `${period}-12-31` } : monthRange(period);
}

/** To'lov shu davrga tushadimi: `PAID` va `paidAt` ning Toshkent oyi (yoki yili). */
/** Moliya (`/admin/finance/withdrawals`) va sotuvchi (`/affiliate/withdrawals`) so'rovlarida bir xil maydonlar. */
export interface PaidLike {
  id: string | number;
  status: string;
  paidAt?: string | null;
  amount: number;
  taxAmount: number;
  netAmount: number;
}

export function paidIn(item: Pick<PaidLike, 'status' | 'paidAt'>, period: StatementPeriod): boolean {
  if (item.status !== 'PAID' || !item.paidAt) return false;
  const month = monthOf(item.paidAt);
  return isYearKey(period) ? month.startsWith(`${period}-`) : month === period;
}

/** JShShIR niqobi: «···· 4018»; ariza yo'q — `null`. */
export function maskPinfl(last4: string | null | undefined): string | null {
  return last4 ? `···· ${last4}` : null;
}

/** CSV dagi niqob — Excel'da formula bo'lib ketmaydigan «****4018» (hujjat-statistika-csv dagi telefon kabi). */
export function csvPinfl(last4: string | null | undefined): string {
  return last4 ? `****${last4}` : '';
}

export function registryTotals(rows: readonly TaxRegistryRow[]): TaxRegistryTotals {
  return rows.reduce<TaxRegistryTotals>(
    (total, row) => ({
      sellers: total.sellers + 1,
      payouts: total.payouts + row.payouts,
      gross: total.gross + row.gross,
      tax: total.tax + row.tax,
      net: total.net + row.net,
    }),
    { sellers: 0, payouts: 0, gross: 0, tax: 0, net: 0 },
  );
}

const byName = (a: TaxRegistryRow, b: TaxRegistryRow) => {
  if (a.fullName && b.fullName) return a.fullName.localeCompare(b.fullName, 'uz') || a.affiliateId.localeCompare(b.affiliateId);
  if (a.fullName || b.fullName) return a.fullName ? -1 : 1;
  return a.affiliateId.localeCompare(b.affiliateId, 'en', { numeric: true });
};

/**
 * Oylik reestr: shu oyda to'langan so'rovlar sotuvchi bo'yicha yig'iladi (bir xil so'rov ikki marta kelsa — bir marta).
 * JShShIR va ism — sotuvchining amaldagi arizasidan (`directory`); ariza yo'q — JShShIR bo'sh, ism `null`.
 * Tartib: F.I.Sh. bo'yicha (alifbo), ismsizlar oxirida — ID bo'yicha.
 */
export function buildTaxRegistry(items: readonly Withdrawal[], directory: ReadonlyMap<string, SellerEntry> | null, month: MonthKey): TaxRegistry {
  const seen = new Set<string>();
  const rows = new Map<string, TaxRegistryRow>();
  for (const item of items) {
    const id = String(item.id);
    if (seen.has(id) || !paidIn(item, month) || !item.paidAt) continue;
    seen.add(id);
    const affiliateId = String(item.affiliateId);
    const row = rows.get(affiliateId);
    if (row) {
      row.payouts += 1;
      row.gross += item.amount;
      row.tax += item.taxAmount;
      row.net += item.netAmount;
      if (item.paidAt < row.firstPaidAt) row.firstPaidAt = item.paidAt;
      if (item.paidAt > row.lastPaidAt) row.lastPaidAt = item.paidAt;
      row.withdrawalIds.push(id);
      continue;
    }
    const entry = directory?.get(affiliateId) ?? null;
    rows.set(affiliateId, {
      affiliateId,
      fullName: entry?.fullName ?? item.affiliateName ?? null,
      applicationId: entry?.applicationId ?? null,
      pinflLast4: entry?.pinflLast4 ?? null,
      selfEmployedStatus: entry?.status ?? null,
      applicationAfterPayout: false,
      payouts: 1,
      gross: item.amount,
      tax: item.taxAmount,
      net: item.netAmount,
      firstPaidAt: item.paidAt,
      lastPaidAt: item.paidAt,
      withdrawalIds: [id],
    });
  }
  const list = [...rows.values()].map((row) => {
    const submittedAt = directory?.get(row.affiliateId)?.submittedAt;
    return { ...row, applicationAfterPayout: Boolean(submittedAt && Date.parse(submittedAt) > Date.parse(row.firstPaidAt)) };
  });
  list.sort(byName);
  return { month, ...monthRange(month), rows: list, totals: registryTotals(list) };
}

export interface RegistryCsvLabels {
  index: string;
  seller: string;
  sellerId: string;
  pinfl: string;
  payouts: string;
  gross: string;
  tax: string;
  net: string;
  firstPaid: string;
  lastPaid: string;
  total: string;
  /** Fayl nomi boshi: «soliq-reestri». */
  filePrefix: string;
  /** Ismsiz sotuvchi: «Sotuvchi #42». */
  unknown: (id: string) => string;
}

type CsvRow = { row: TaxRegistryRow; index: number } | { totals: TaxRegistryTotals };

const tashkentDayOf = (iso: string) => formatCsvDate(new Date(Date.parse(iso) + TASHKENT_OFFSET_MS).toISOString().slice(0, 10));

/**
 * Reestr CSV (FE-02 yordamchisi `buildCsv`): UTF-8 BOM, «;», CRLF, summalar butun so'm. Oxirgi qator — «Jami»
 * (ekrandagi jami bilan bir xil: ushlangan 1% lar yig'indisi). JShShIR niqoblangan (****4018) — to'liq raqam faqat
 * «Ko‘rsatish» orqali (audit). Fayl nomi: `soliq-reestri_01.12-31.12.2026.csv`.
 */
export function taxRegistryCsv(registry: TaxRegistry, labels: RegistryCsvLabels): { content: string; fileName: string } {
  const pick = <T>(value: CsvRow, row: (item: { row: TaxRegistryRow; index: number }) => T, totals: (item: TaxRegistryTotals) => T) =>
    ('totals' in value ? totals(value.totals) : row(value));
  const columns: CsvColumn<CsvRow>[] = [
    { header: labels.index, value: (value) => pick<string | number>(value, ({ index }) => index, () => labels.total) },
    { header: labels.seller, value: (value) => pick(value, ({ row }) => row.fullName ?? labels.unknown(row.affiliateId), (totals) => String(totals.sellers)) },
    { header: labels.sellerId, value: (value) => pick(value, ({ row }) => row.affiliateId, () => '') },
    { header: labels.pinfl, value: (value) => pick(value, ({ row }) => csvPinfl(row.pinflLast4), () => '') },
    { header: labels.payouts, value: (value) => pick(value, ({ row }) => row.payouts, (totals) => totals.payouts) },
    { header: labels.gross, value: (value) => pick(value, ({ row }) => row.gross, (totals) => totals.gross) },
    { header: labels.tax, value: (value) => pick(value, ({ row }) => row.tax, (totals) => totals.tax) },
    { header: labels.net, value: (value) => pick(value, ({ row }) => row.net, (totals) => totals.net) },
    { header: labels.firstPaid, value: (value) => pick(value, ({ row }) => tashkentDayOf(row.firstPaidAt), () => '') },
    { header: labels.lastPaid, value: (value) => pick(value, ({ row }) => tashkentDayOf(row.lastPaidAt), () => '') },
  ];
  const rows: CsvRow[] = [...registry.rows.map((row, index) => ({ row, index: index + 1 })), { totals: registry.totals }];
  return { content: buildCsv(columns, rows), fileName: csvFileName(labels.filePrefix, registry.from, registry.to) };
}

/** Server fayli nomi (sukut — server `Content-Disposition` bermasa): `soliq-reestri_01.12-31.12.2026.xlsx`. */
export function registryFileName(prefix: string, month: MonthKey, extension: 'csv' | 'xlsx'): string {
  const { from, to } = monthRange(month);
  return csvFileName(prefix, from, to).replace(/\.csv$/, `.${extension}`);
}

/** Sotuvchi davri jami (o'z to'langan so'rovlari): to'langan, ushlangan 1%, kartaga, soni; `null` — hamma vaqt. */
export function periodTotals(items: readonly PaidLike[], period: StatementPeriod | null) {
  const seen = new Set<string>();
  const result = { payouts: 0, gross: 0, tax: 0, net: 0 };
  for (const item of items) {
    const id = String(item.id);
    if (seen.has(id) || item.status !== 'PAID' || !item.paidAt || (period !== null && !paidIn(item, period))) continue;
    seen.add(id);
    result.payouts += 1;
    result.gross += item.amount;
    result.tax += item.taxAmount;
    result.net += item.netAmount;
  }
  return result;
}

/** Sotuvchi davr tanlovi: oylar — joriydan orqaga 12 ta; yillar — joriy va o'tgan. */
export function statementPeriods(current: MonthKey): { months: MonthKey[]; years: string[] } {
  const year = Number(current.slice(0, 4));
  return { months: monthOptions(current, 12), years: [String(year), String(year - 1)] };
}
