import type { AuthUser } from '../../auth/model/authTypes';
import { amountProblem, todaysRequest } from '../../sellerFinance/lib/withdrawalMath';
import type {
  IndependentOperator,
  OperatorApplication,
  OperatorApplicationDetails,
  OperatorEarnings,
  OperatorWithdrawal,
  OperatorWithdrawalBlockReason,
} from '../model/operatorMarketTypes';

/**
 * YaTT operator qoidalari (FE-57; TZ 8-bo'lim «Operatorlar», 2.5 pul yechish): ish joyi faqat tasdiqlangan va amaldagi
 * shartnomani qabul qilgan operatorga ochiq; pul yechish — kuniga 1 ta, kamida 50 000 so'm, ko'pi bilan yechsa
 * bo'ladigani. Server ham tekshiradi — bu yerdagisi ekranni oldindan to'g'ri holatda ko'rsatish uchun.
 */

/** YaTT operator: rol `OPERATOR_LEAD` va `/auth/me` → `operatorKind: 'INDEPENDENT'`. Maydon yo'q — shtatdagi operator. */
export function isIndependentOperator(user: Pick<AuthUser, 'role' | 'operatorKind'> | null | undefined): boolean {
  return user?.role === 'OPERATOR_LEAD' && user.operatorKind === 'INDEPENDENT';
}

/** Darvoza: `open` — ish joyi ochiq; qolgani — karkassiz «Arizam» sahifasi (`OPERATOR_GATE_PATH`). */
export type OperatorGateKind = 'open' | 'pending' | 'rejected' | 'contract';

export function operatorGate(me: Pick<IndependentOperator, 'status' | 'contractCurrent'>): OperatorGateKind {
  if (me.status === 'PENDING') return 'pending';
  if (me.status === 'REJECTED') return 'rejected';
  if (!me.contractCurrent) return 'contract';
  return 'open';
}

export const OPERATOR_GATE_PATH = '/operator/application';
export const OPERATOR_CABINET_PATH = '/operator/cabinet';

// ── Ariza maydonlari ──

export type ApplicationValues = OperatorApplicationDetails;

export const EMPTY_APPLICATION: ApplicationValues = {
  lastName: '',
  firstName: '',
  pinfl: '',
  tin: '',
  certificateNumber: '',
  certificateDate: '',
  bankName: '',
  bankMfo: '',
  bankAccount: '',
};

export const digitsOf = (value: string | undefined, max: number) => (value ?? '').replace(/\D/g, '').slice(0, max);
/** Hisob raqami ko'rinishda 4 tadan guruhlanadi («2020 8000 …»), yuborishda faqat raqamlar. */
export const groupDigits = (value: string | undefined) => digitsOf(value, 20).replace(/(\d{4})(?=\d)/g, '$1 ');

/** Raqamli maydonlar uzunligi (backend `@Matches`): JShShIR 14, STIR 9, MFO 5, hisob 20. */
export const DIGIT_FIELDS = { pinfl: 14, tin: 9, bankMfo: 5, bankAccount: 20 } as const;
export const NAME_MAX = 60;
export const CERTIFICATE_MAX = 30;
export const BANK_NAME_MAX = 120;

export type FieldProblem = 'required' | 'format' | 'future';

/** Bitta maydon xatosi (`today` — Toshkent kuni «YYYY-MM-DD»); `null` — to'g'ri. */
export function fieldProblem(field: keyof ApplicationValues, value: string | undefined, today: string): FieldProblem | null {
  const text = (value ?? '').trim();
  if (!text) return 'required';
  if (field in DIGIT_FIELDS) return digitsOf(text, 99).length === DIGIT_FIELDS[field as keyof typeof DIGIT_FIELDS] ? null : 'format';
  if (field === 'certificateDate') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(Date.parse(`${text}T00:00:00Z`))) return 'format';
    return text > today ? 'future' : null;
  }
  return null;
}

/** Hamma maydon to'g'rimi (forma tugmasi va qoralama tiklash uchun). */
export function applicationComplete(values: ApplicationValues, today: string): boolean {
  return (Object.keys(EMPTY_APPLICATION) as (keyof ApplicationValues)[]).every((field) => fieldProblem(field, values[field], today) === null);
}

/** Yuboriladigan tana: matnlar qirqiladi, raqamli maydonlar faqat raqam. */
export function applicationPayload(values: ApplicationValues): OperatorApplicationDetails {
  return {
    lastName: values.lastName.trim(),
    firstName: values.firstName.trim(),
    pinfl: digitsOf(values.pinfl, DIGIT_FIELDS.pinfl),
    tin: digitsOf(values.tin, DIGIT_FIELDS.tin),
    certificateNumber: values.certificateNumber.trim(),
    certificateDate: values.certificateDate.trim(),
    bankName: values.bankName.trim(),
    bankMfo: digitsOf(values.bankMfo, DIGIT_FIELDS.bankMfo),
    bankAccount: digitsOf(values.bankAccount, DIGIT_FIELDS.bankAccount),
  };
}

/** Rad etilgan arizani tuzatish: serverdagi ma'lumot formaga (hisob guruhlangan). */
export function applicationValues(details: OperatorApplicationDetails): ApplicationValues {
  return { ...details, bankAccount: groupDigits(details.bankAccount) };
}

/** Admin ro'yxatidagi ism: arizadagi «Familiya Ism», bo'lmasa hisob nomi. */
export const applicantName = (item: Pick<OperatorApplication, 'details' | 'name'>) => `${item.details.lastName} ${item.details.firstName}`.trim() || item.name;

/** «···· 3365» — JShShIR va hisob raqami ekranda to'liq ko'rsatilmaydi. */
export const last4 = (value: string) => `···· ${value.slice(-4)}`;

// ── Pul yechish ──

/**
 * Formadagi blok sababi: avval server aytgani (`blockReason`), keyin manfiy balans. `null` — summa kiritsa bo'ladi.
 * Tasdiqlanmagan operator ish joyiga ham, pul yechishga ham kira olmaydi.
 */
export type OperatorWithdrawBlock = OperatorWithdrawalBlockReason | 'NEGATIVE';

export function operatorWithdrawBlock(earnings: Pick<OperatorEarnings, 'available' | 'blockReason' | 'withdrawable' | 'minAmount'>): OperatorWithdrawBlock | null {
  if (earnings.blockReason === 'NOT_APPROVED') return 'NOT_APPROVED';
  if (earnings.blockReason === 'DAILY_LIMIT') return 'DAILY_LIMIT';
  if (earnings.available < 0) return 'NEGATIVE';
  if (earnings.blockReason === 'BELOW_MIN' || earnings.withdrawable < earnings.minAmount) return 'BELOW_MIN';
  return null;
}

/** Tenglik (sotuvchi balansi bilan bir xil ta'rif): yozilgan haq = mavjud + ushlab turilgan + hisobga o'tkazilgan. */
export function earningsBalanced(earnings: Pick<OperatorEarnings, 'accrued' | 'available' | 'hold' | 'paid'>): boolean {
  return earnings.accrued === earnings.available + earnings.hold + earnings.paid;
}

export interface OperatorWithdrawState {
  canSubmit: boolean;
  formOpen: boolean;
  today: OperatorWithdrawal | null;
}

/** Forma holati: blok (tasdiq, kunlik, manfiy, kam), bugungi so'rov va summa xatosi. */
export function operatorWithdrawState(earnings: OperatorEarnings | null | undefined, recent: readonly OperatorWithdrawal[], amount: number | null, now: number): OperatorWithdrawState {
  if (!earnings) return { canSubmit: false, formOpen: false, today: null };
  const today = todaysRequest(recent, now);
  const block = today ? 'DAILY_LIMIT' : operatorWithdrawBlock(earnings);
  const formOpen = block === null;
  return { canSubmit: formOpen && amountProblem(amount, earnings) === null, formOpen, today };
}
