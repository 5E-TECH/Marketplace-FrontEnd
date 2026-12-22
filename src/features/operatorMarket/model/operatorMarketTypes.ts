/**
 * YaTT operator bozori (FE-57; TZ 1-bo'lim 7-qaror, 8-bo'lim «Operatorlar»): uydan ishlaydigan yakka tartibdagi tadbirkor
 * (YaTT) operator ro'yxatdan o'tadi, admin arizasini tasdiqlaydi yoki rad etadi, operator haqi balansga yoziladi va
 * pulni YaTT hisob raqamiga yechadi. Backendda hali yo'q — taklif: docs/api-taklif/fe-57-yatt-operator.md.
 * Alohida faylda: mock (`src/mocks`) ham ishlatadi, u esa `httpClient` ni import qilmasligi kerak.
 */
import type { WithdrawalApproval, WithdrawalStatus } from '../../sellerFinance/model/sellerFinanceTypes';

/** `GET /auth/me` → `operatorKind` (taklif §1): shtatdagi operator (`STAFF`, sukut) yoki YaTT operator. */
export type OperatorKind = 'STAFF' | 'INDEPENDENT';

/** Huquqiy hujjat turi (`GET /legal/documents/operator-contract`, taklif §2): YaTT operator xizmat shartnomasi. */
export const OPERATOR_CONTRACT_TYPE = 'operator-contract';

export const OPERATOR_APPLICATION_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
/** Ariza: tekshiruvda → faol (tasdiqlandi) yoki rad etildi (tuzatib qayta yuboriladi → yana tekshiruvda). */
export type OperatorApplicationStatus = (typeof OPERATOR_APPLICATION_STATUSES)[number];

export const OPERATOR_REJECT_REASONS = ['PINFL_MISMATCH', 'CERTIFICATE_INVALID', 'ACTIVITY_MISMATCH', 'BANK_DETAILS_INVALID', 'OTHER'] as const;
export type OperatorRejectReason = (typeof OPERATOR_REJECT_REASONS)[number];

/** Arizadagi ma'lumot: F.I.Sh., JShShIR (14), STIR (9), YaTT guvohnomasi, bank rekvizitlari (MFO 5, hisob 20). */
export interface OperatorApplicationDetails {
  lastName: string;
  firstName: string;
  pinfl: string;
  tin: string;
  certificateNumber: string;
  /** «YYYY-MM-DD». */
  certificateDate: string;
  bankName: string;
  bankMfo: string;
  bankAccount: string;
}

/** `GET /operator/independent/me` (taklif §3) — o'z arizasi va shartnoma holati. */
export interface IndependentOperator {
  id: string;
  name: string;
  phone: string;
  status: OperatorApplicationStatus;
  details: OperatorApplicationDetails;
  submittedAt: string;
  decidedAt: string | null;
  rejectReason: OperatorRejectReason | null;
  rejectComment: string | null;
  /** Qabul qilingan shartnoma versiyasi va vaqti. */
  contractVersion: string | null;
  contractAcceptedAt: string | null;
  /** Qabul qilingan versiya amaldagisi bilan bir xil; `false` — yangi versiya chiqdi, ish joyi qabul qilguncha yopiq. */
  contractCurrent: boolean;
}

/** `POST /auth/register/operator` (taklif §2). */
export interface OperatorRegistrationInput extends OperatorApplicationDetails {
  registrationToken: string;
  contractVersion: string;
  consentVersion: string;
}

// ── Admin: «Operator bozori» (taklif §6) ──

/** Navbat va jadval qatori (`GET /admin/operator-applications`). */
export interface OperatorApplication {
  id: string;
  userId: string;
  name: string;
  phone: string;
  status: OperatorApplicationStatus;
  details: OperatorApplicationDetails;
  submittedAt: string;
  /** Rad etilgandan keyin qayta yuborilgan marta. */
  resubmissions: number;
  decidedAt: string | null;
  decidedBy: string | null;
  rejectReason: OperatorRejectReason | null;
  rejectComment: string | null;
  contractVersion: string | null;
}

export interface OperatorApplicationPage {
  items: OperatorApplication[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts: Record<OperatorApplicationStatus, number>;
}

export interface OperatorApplicationQuery {
  status: OperatorApplicationStatus;
  page: number;
  limit: number;
}

// ── Operator haqi va pul yechish (taklif §7–§9) ──

/** Nega pul yechib bo'lmaydi (server ustuvorligi: tasdiq → kunlik → eng kam summa). */
export type OperatorWithdrawalBlockReason = 'NOT_APPROVED' | 'DAILY_LIMIT' | 'BELOW_MIN';

/** To'lov rekvizitlari — ariza bank hisobi (hisob raqami faqat oxirgi 4 raqam). */
export interface OperatorPayoutAccount {
  bankName: string;
  bankMfo: string;
  accountLast4: string;
}

/** `GET /operator/earnings` — balans (sotuvchi balansi bilan bir xil ta'riflar) va haq ko'rsatkichlari. */
export interface OperatorEarnings {
  /** Ushlab turilgan haq: buyurtma yetkazilib, Elchi pulni o'tkazguncha. */
  hold: number;
  /** Mavjud (ledger qoldig'i); qaytgan buyurtma haqi teskari yozilsa manfiy bo'lishi mumkin. */
  available: number;
  /** Ko'rib chiqilayotgan so'rovlarda band summa — «Mavjud» ichida. */
  reserved: number;
  /** Hozir yechsa bo'ladigani: `max(0, available − reserved)`. */
  withdrawable: number;
  minAmount: number;
  /** Platforma ushlab qoladigan soliq foizi (YaTT o'zi to'laydi — 0). */
  taxPercent: number;
  twoApprovalAbove: number;
  blockReason: OperatorWithdrawalBlockReason | null;
  /** Hamma vaqt yozilgan haq (teskari yozuvlar ayirilgan) va hisobga o'tkazilgan (to'langan so'rovlar). */
  accrued: number;
  paid: number;
  /** Haq yozilgan (yetkazilgan) buyurtmalar soni. */
  soldOrders: number;
  /** Bitta yetkazilgan buyurtma uchun haq (so'm). */
  feePerSale: number;
  payout: OperatorPayoutAccount | null;
}

export type OperatorMovementKind = 'FEE' | 'REVERSAL' | 'WITHDRAWAL';
export type OperatorMovementState = 'HOLD' | 'AVAILABLE' | 'REVERSED' | 'PAID';

/** `GET /operator/earnings/movements` — haq yozuvlari, teskari yozuvlar va yechishlar. */
export interface OperatorMovement {
  id: string;
  kind: OperatorMovementKind;
  state: OperatorMovementState;
  /** Ishorali summa: haq — musbat, teskari yozuv va yechish — manfiy. */
  amount: number;
  at: string;
  orderNumber: string | null;
  productName: string | null;
  withdrawalId: string | null;
}

export interface OperatorMovementPage {
  items: OperatorMovement[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** `GET/POST /operator/withdrawals` — sotuvchi so'rovi bilan bir xil holatlar (moliya navbati bitta). */
export interface OperatorWithdrawal {
  id: string;
  amount: number;
  taxAmount: number;
  netAmount: number;
  status: WithdrawalStatus;
  requiredApprovals: number;
  approvals: WithdrawalApproval[];
  rejectReason: string | null;
  failReason: string | null;
  createdAt: string;
  paidAt: string | null;
  accountLast4: string | null;
}

export interface OperatorWithdrawalPage {
  items: OperatorWithdrawal[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
