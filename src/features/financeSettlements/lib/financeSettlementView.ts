import { payoutOf } from '../../wholesalerCabinet/lib/settlementView';
import type { FinanceDispute, FinanceSettlement, SettlementSettings, SettlementSettingsValues, SettlementStatus } from '../model/financeSettlementTypes';

/**
 * Moliya hisob-kitobi qoidalari (FE-51). Summa — optovik kabinetidagi `payoutOf` (backend `PAYOUT`): bank fayliga
 * muzlatilgan summa, bo'lmasa tovarlar jami − qarz ushlanishi (mezon 1 — bitta formula).
 */

/** Moliya sahifalari (FE-51): ro'yxat va akt. */
export const SETTLEMENTS_PATH = '/finance/wholesaler-settlements';
export const actPath = (id: string) => `${SETTLEMENTS_PATH}/${encodeURIComponent(id)}`;

export const SETTLEMENT_STATUSES: readonly SettlementStatus[] = ['READY', 'EXPORTED', 'PAID', 'NETTED', 'VOID'];

/** Backend `SettlementCommentDto`: 3–2000 belgi (trim). */
export const COMMENT_MIN = 3;
export const COMMENT_MAX = 2000;
/** Sozlama o'zgarishi izohi (BE-27 `UpdateSettlementSettingsDto.comment`): majburiy, trim dan keyin 3–500 belgi. */
export const SETTINGS_COMMENT_MAX = 500;
export const settingsCommentValid = (comment: string) => {
  const length = comment.trim().length;
  return length >= COMMENT_MIN && length <= SETTINGS_COMMENT_MAX;
};

/** «To'landi» faqat bank faylidan keyin (backend: EXPORTED dan boshqasi — 409 INVALID_STATE). */
export const canMarkPaid = (settlement: Pick<FinanceSettlement, 'status'>) => settlement.status === 'EXPORTED';

/** Jami o'tkaziladigan summa (har akt — `payoutOf`). */
export const payoutSum = (items: readonly Pick<FinanceSettlement, 'exportedTotal' | 'totalAmount' | 'debtDeducted' | 'storageAmount' | 'earlyPaymentAmount'>[]) =>
  items.reduce((sum, item) => sum + payoutOf(item), 0);

export const openDisputeOf = (disputes: readonly FinanceDispute[] | undefined, settlementId: string) =>
  disputes?.find((item) => item.settlementId === settlementId && item.status === 'OPEN') ?? null;

export const lastDisputeOf = (disputes: readonly FinanceDispute[] | undefined, settlementId: string) =>
  disputes?.filter((item) => item.settlementId === settlementId).at(-1) ?? null;

export interface PeriodChoice {
  periodStart: string;
  periodEnd: string;
}

/** Davrlar (yangisi birinchi, takrorsiz) — filtr va bank fayli oynasi uchun. */
export function periodChoices(items: readonly Pick<FinanceSettlement, 'periodStart' | 'periodEnd'>[]): PeriodChoice[] {
  const seen = new Map<string, PeriodChoice>();
  for (const item of items) if (!seen.has(item.periodEnd)) seen.set(item.periodEnd, { periodStart: item.periodStart, periodEnd: item.periodEnd });
  return [...seen.values()].sort((a, b) => b.periodEnd.localeCompare(a.periodEnd));
}

/**
 * Bank fayli rejasi (davr bo'yicha): «Tayyor» aktlar fayl olinganda muzlatiladi (qaytgan tovar chiqadi, qarz ushlanadi
 * — summa o'zgarishi, akt «Qarzga ushlandi» yoki «Tovarlar qaytdi» bo'lishi mumkin), «Bank faylida» gilar o'z summasi
 * bilan qayta chiqadi. Aniq qatorlar soni — fayldan (`parseBankFile`).
 */
export function bankFilePlan(items: readonly FinanceSettlement[], periodEnd: string) {
  const inPeriod = items.filter((item) => item.periodEnd === periodEnd);
  const ready = inPeriod.filter((item) => item.status === 'READY');
  const exported = inPeriod.filter((item) => item.status === 'EXPORTED');
  return { ready, exported, readySum: payoutSum(ready), exportedSum: payoutSum(exported) };
}

/** Bank fayli katagi (backend `bankCell`): «;» yoki qo'shtirnoq bo'lsa — qo'shtirnoq ichida, `""` — bitta `"`. */
export function splitCsvLine(line: string, separator = ';'): string[] {
  const cells: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quoted) {
      if (char === '"' && line[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell === '') quoted = true;
    else if (char === separator) {
      cells.push(cell);
      cell = '';
    } else cell += char;
  }
  cells.push(cell);
  return cells;
}

/** Backend bank fayli ustunlari: 2-ustun — hujjat (akt) raqami, 14-ustun — summa. */
const NUMBER_COLUMN = 1;
const AMOUNT_COLUMN = 13;

/**
 * Bank to'lov topshiriqnomasi fayli (backend CSV: UTF-8 BOM, «;», birinchi qator — sarlavha, har akt — bitta qator).
 * Qatorlar soni, jami summa va akt raqamlari — TC3: fayl qatorlari soni to'lanadigan aktlar soniga teng.
 */
export function parseBankFile(csv: string): { rows: number; total: number; numbers: string[] } {
  const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.trim() !== '');
  const body = lines.slice(1).map((line) => splitCsvLine(line));
  return {
    rows: body.length,
    total: body.reduce((sum, cells) => sum + (Number(cells[AMOUNT_COLUMN]) || 0), 0),
    numbers: body.map((cells) => cells[NUMBER_COLUMN] ?? ''),
  };
}

/**
 * Server xabari foydalanuvchiga: backend bank fayli xabaridagi ichki hujjat belgisi (`…, EQ-05)`) olib tashlanadi —
 * «(Moliya → Sozlamalar)» qoladi.
 */
export const cleanServerMessage = (text: string) => text.replace(/,?\s*\bEQ-\d+\b/g, '').replace(/\(\s*\)/g, '').trim();

/** To'lovchi (platforma) rekvizitlari — backend `bankFile` tartibida; birortasi bo'lmasa fayl chiqmaydi (409). */
export const PAYER_FIELDS = ['payerName', 'payerTin', 'payerAccount', 'payerBankName', 'payerMfo', 'paymentPurposeCode'] as const;
export type PayerField = (typeof PAYER_FIELDS)[number];

export const payerMissing = (settings: SettlementSettings | undefined | null): PayerField[] =>
  settings ? PAYER_FIELDS.filter((field) => !settings[field]) : [];

/** Sozlama formasi (superadmin) — matn maydonlari. */
export type SettingsForm = Record<'returnWindowDays' | PayerField, string>;
export type SettingsErrorCode = 'days' | 'name' | 'tin' | 'account' | 'mfo' | 'purpose';

export function settingsForm(settings: SettlementSettings | undefined | null): SettingsForm {
  return {
    returnWindowDays: settings?.returnWindowDays === null || settings?.returnWindowDays === undefined ? '' : String(settings.returnWindowDays),
    payerName: settings?.payerName ?? '',
    payerTin: settings?.payerTin ?? '',
    payerAccount: settings?.payerAccount ?? '',
    payerBankName: settings?.payerBankName ?? '',
    payerMfo: settings?.payerMfo ?? '',
    paymentPurposeCode: settings?.paymentPurposeCode ?? '',
  };
}

const PATTERNS: Partial<Record<keyof SettingsForm, [RegExp, SettingsErrorCode]>> = {
  payerTin: [/^\d{9}$/, 'tin'],
  payerAccount: [/^\d{20}$/, 'account'],
  payerMfo: [/^\d{5}$/, 'mfo'],
  paymentPurposeCode: [/^\d{5}$/, 'purpose'],
};

/**
 * Backend `UpdateSettlementSettingsDto` qoidalari: kun 0–365 butun; nom va bank nomi 2–200; STIR 9, hisob raqami 20,
 * MFO 5, to'lov maqsadi kodi 5 raqam. Bo'sh maydon yuborilmaydi (o'zgarmaydi) — o'chirib bo'lmaydi.
 */
export function settingsErrors(form: SettingsForm): Partial<Record<keyof SettingsForm, SettingsErrorCode>> {
  const errors: Partial<Record<keyof SettingsForm, SettingsErrorCode>> = {};
  const days = form.returnWindowDays.trim();
  if (days && (!/^\d+$/.test(days) || Number(days) > 365)) errors.returnWindowDays = 'days';
  for (const field of ['payerName', 'payerBankName'] as const) {
    const value = form[field].trim();
    if (value && (value.length < 2 || value.length > 200)) errors[field] = 'name';
  }
  for (const [field, rule] of Object.entries(PATTERNS) as [keyof SettingsForm, [RegExp, SettingsErrorCode]][]) {
    const value = form[field].trim();
    if (value && !rule[0].test(value)) errors[field] = rule[1];
  }
  return errors;
}

/** Faqat o'zgargan va to'ldirilgan maydonlar (`PUT` — berilmagani o'zgarmaydi). */
export function settingsPatch(form: SettingsForm, current: SettlementSettings | undefined | null): SettlementSettingsValues {
  const before = settingsForm(current);
  const patch: SettlementSettingsValues = {};
  const days = form.returnWindowDays.trim();
  if (days && days !== before.returnWindowDays) patch.returnWindowDays = Number(days);
  for (const field of PAYER_FIELDS) {
    const value = form[field].trim();
    if (value && value !== before[field]) patch[field] = value;
  }
  return patch;
}

/**
 * Keyingi avtomatik hisob-kitob: dushanba 09:00 Toshkent (UTC+5, yozgi vaqt yo'q). Dushanba 09:00 gacha — shu kun.
 */
export function nextRunAt(now: number): number {
  const local = new Date(now + 5 * 3_600_000);
  const day = local.getUTCDay();
  const base = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 9) - 5 * 3_600_000;
  if (day === 1 && now < base) return base;
  const ahead = ((8 - day) % 7) || 7;
  return base + ahead * 86_400_000;
}
