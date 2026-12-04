import type { LegalDocument } from '../../sellerAuth/api/sellerAuthApi';
import { asRecord } from '../../../shared/api/responseFields';
import type { WholesalerProfile } from './cabinetTypes';
import type { BankChangeView, ChangeRequestStatus, RequisitesChangeView } from './profileTypes';

const STATUSES: readonly ChangeRequestStatus[] = ['PENDING', 'APPROVED', 'REJECTED'];
const text = (value: unknown) => (typeof value === 'string' ? value : '');
const textOrNull = (value: unknown) => (typeof value === 'string' && value.trim() ? value : null);
const statusOf = (value: unknown): ChangeRequestStatus => (STATUSES as readonly unknown[]).includes(value) ? (value as ChangeRequestStatus) : 'PENDING';

/**
 * Bank so'rovi: kabinet shakli (`fileName`, `status`, `note`) va admin shakli (fe-25 §8: `file {fileName}`, holatsiz —
 * ochiq so'rov) — ikkalasi ham. Tasdiqlangan so'rov ko'rsatilmaydi (yangi hisob rekvizitda turadi).
 */
export function readBankChange(value: unknown): BankChangeView | null {
  if (!value || typeof value !== 'object') return null;
  const record = asRecord(value);
  const id = text(record.id);
  const account = text(record.bankAccount);
  if (!id || !account) return null;
  const status = statusOf(record.status);
  if (status === 'APPROVED') return null;
  return {
    id,
    bankName: text(record.bankName),
    bankMfo: text(record.bankMfo),
    bankAccount: account,
    fileName: textOrNull(record.fileName) ?? textOrNull(asRecord(record.file).fileName),
    requestedAt: text(record.requestedAt),
    status,
    note: textOrNull(record.note),
  };
}

/** Rekvizit so'rovi (taklif): kelmasa yoki tasdiqlangan bo'lsa — `null`. */
export function readRequisitesChange(value: unknown): RequisitesChangeView | null {
  if (!value || typeof value !== 'object') return null;
  const record = asRecord(value);
  const id = text(record.id);
  if (!id) return null;
  const status = statusOf(record.status);
  if (status === 'APPROVED') return null;
  return {
    id,
    name: text(record.name),
    directorName: text(record.directorName),
    address: textOrNull(record.address),
    fileName: textOrNull(record.fileName) ?? textOrNull(asRecord(record.file).fileName),
    requestedAt: text(record.requestedAt),
    status,
    note: textOrNull(record.note),
  };
}

/** «···· 9001» — hisob raqamining oxirgi 4 raqami (so'rov banneri va oynada). */
export function maskAccount(account: string | null | undefined): string {
  const digits = (account ?? '').replace(/\D/g, '');
  return digits.length >= 4 ? `···· ${digits.slice(-4)}` : '—';
}

/** «2020 8000 4051 2873 9001» — 20 raqamli hisob to'rttadan. */
export function groupAccount(account: string | null | undefined): string {
  const digits = (account ?? '').replace(/\D/g, '');
  if (!digits) return '—';
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

/**
 * Yangi shartnoma versiyasi e'lon qilinganmi: optovik elektron imzolagan (`contractVersion`) va matni chiqqan joriy
 * versiya boshqa. Qog'oz shartnomada (versiya yo'q) — imzo sahifasi kabinet darvozasida so'raladi.
 */
export function needsNewContract(profile: Pick<WholesalerProfile, 'contractVersion'>, published: LegalDocument | undefined): boolean {
  if (!profile.contractVersion || !published || !published.sections.length) return false;
  return published.version !== profile.contractVersion;
}

/** Hujjat havolasi (BE-30 TC4, 10 daqiqa): yo'q, tayyor yoki muddati o'tgan. */
export type LinkState = 'none' | 'ready' | 'expired';

export function linkState(link: { expiresAt: string } | undefined, now: number): LinkState {
  if (!link) return 'none';
  const expires = Date.parse(link.expiresAt);
  return Number.isFinite(expires) && expires > now ? 'ready' : 'expired';
}

export interface BankForm {
  bankName: string;
  bankMfo: string;
  bankAccount: string;
}

export type BankFormErrors = Partial<Record<keyof BankForm, 'required' | 'mfo' | 'account' | 'same'>>;

/** Bank formasi: nom majburiy, MFO — 5 raqam, hisob — 20 raqam va hozirgisidan farqli (OPT-1 qoidalari bilan bir xil). */
export function validateBankForm(form: BankForm, currentAccount: string | null): BankFormErrors {
  const errors: BankFormErrors = {};
  if (!form.bankName.trim()) errors.bankName = 'required';
  if (!/^\d{5}$/.test(form.bankMfo)) errors.bankMfo = form.bankMfo ? 'mfo' : 'required';
  if (!/^\d{20}$/.test(form.bankAccount)) errors.bankAccount = form.bankAccount ? 'account' : 'required';
  else if (currentAccount && form.bankAccount === currentAccount.replace(/\D/g, '')) errors.bankAccount = 'same';
  return errors;
}

export interface RequisitesForm {
  name: string;
  directorName: string;
  address: string;
}

export type RequisitesFormErrors = Partial<Record<'name' | 'directorName' | 'form', 'required' | 'unchanged'>>;

/** Rekvizit so'rovi: nom va rahbar majburiy; hech narsa o'zgarmagan bo'lsa yuborilmaydi. */
export function validateRequisitesForm(form: RequisitesForm, current: { name: string; directorName?: string | null; address: string | null }, hasDocument: boolean): RequisitesFormErrors {
  const errors: RequisitesFormErrors = {};
  if (!form.name.trim()) errors.name = 'required';
  if (!form.directorName.trim()) errors.directorName = 'required';
  if (errors.name || errors.directorName) return errors;
  const same = form.name.trim() === current.name.trim()
    && form.directorName.trim() === (current.directorName ?? '').trim()
    && form.address.trim() === (current.address ?? '').trim();
  if (same && !hasDocument) errors.form = 'unchanged';
  return errors;
}

/** SMS kodi: 6 raqam (komponentlar-E §19, kirish kodi bilan bir xil). */
export const isSmsCode = (code: string) => /^\d{6}$/.test(code);

/** «04:31» — kodning qolgan vaqti (manfiy bo'lmaydi). */
export function countdown(expiresAt: string, now: number): string {
  const left = Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 1000));
  if (!Number.isFinite(left)) return '00:00';
  return `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
}

/** «MChJ» — tashkiliy shakl nomidan («Yuridik shaxs (MChJ)», admin-optovik-karta bilan bir xil qoida). */
export function legalForm(name: string): string | null {
  return /(^|\s)(MChJ|AJ|OAJ|XK|QK|DUK)(\s|$)/.exec(name)?.[2] ?? null;
}

/** Tarjimadagi qiymat o'rni (`t(key, { phone: VALUE_MARK })`) — qiymatni alohida (qalin) chizish uchun. */
export const VALUE_MARK = '\u0001';

/** «Kod {phone} raqamiga yuborildi.» → ['Kod ', ' raqamiga yuborildi.']. */
export function aroundValue(text: string): [string, string] {
  const [before = '', after = ''] = text.split(VALUE_MARK);
  return [before, after];
}

/** Telefon maydoni: faqat 9 raqamli mahalliy qism (+998 alohida). */
export type PhoneProblem = 'incomplete' | 'operator' | 'same';

export function checkNewPhone(local: string, current: string, isMobile: (local: string) => boolean): PhoneProblem | null {
  if (!/^\d{9}$/.test(local)) return 'incomplete';
  if (!isMobile(local)) return 'operator';
  if (current.replace(/\D/g, '').endsWith(local)) return 'same';
  return null;
}
