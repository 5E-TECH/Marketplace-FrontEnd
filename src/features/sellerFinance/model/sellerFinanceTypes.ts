/**
 * Sotuvchi moliyasi (FE-07; FE-20 moliya tomoni ham shu tiplardan foydalanadi): balans, pul yechish so'rovlari,
 * to'lov kartasi va balans harakatlari. Backend: BE-23 `withdrawal.dto.ts`, BE-32 `payout-card`.
 * Alohida faylda: mock (`src/mocks`) ham ishlatadi, u esa `httpClient` ni import qilmasligi kerak.
 */

/** Nega pul yechib bo'lmaydi (server ustuvorligi: maqom → kunlik → eng kam summa). */
export type WithdrawalBlockReason = 'NOT_SELF_EMPLOYED' | 'DAILY_LIMIT' | 'BELOW_MIN';

/** `GET /affiliate/balance` — `AffiliateBalanceDto`. */
export interface SellerBalance {
  /** Ushlab turilgan haq: Elchi posilka pulini o'tkazguncha (odatda 1–2 kun), so'm. */
  hold: number;
  /** Mavjud (ledger qoldig'i). Qaytarilgan buyurtma haqi teskari yozilsa manfiy bo'ladi. */
  available: number;
  /** Ko'rib chiqilayotgan so'rovlarda band summa (So'raldi, Tasdiqlandi, Yuborilmoqda) — u ham «Mavjud» ichida. */
  reserved: number;
  /** Hozir yechsa bo'ladigani: `max(0, available − reserved)`. */
  withdrawable: number;
  /** Eng kam so'rov, so'm (50 000). */
  minAmount: number;
  /** Soliq foizi (1). */
  taxPercent: number;
  /** Shundan katta so'rovni moliyada ikki kishi tasdiqlaydi (5 000 000). */
  twoApprovalAbove: number;
  /** O'zini o'zi band qilganlik maqomi tasdiqlangan. */
  selfEmployed: boolean;
  blockReason: WithdrawalBlockReason | null;
}

export const WITHDRAWAL_STATUSES = ['REQUESTED', 'APPROVED', 'PAYING', 'PAID', 'REJECTED', 'FAILED'] as const;
export type WithdrawalStatus = (typeof WITHDRAWAL_STATUSES)[number];

/** `MANUAL` — moliya qo'lda o'tkazadi (pilot); `CARD` — provayder orqali kartaga (BE-32). */
export type WithdrawalPayoutMode = 'MANUAL' | 'CARD';

export interface WithdrawalApproval {
  approvedBy: string;
  approvedAt: string;
}

/** `WithdrawalDto`. `cardMask` — `8600 **** **** 1234`; to'liq raqam hech qachon kelmaydi. */
export interface Withdrawal {
  id: string;
  affiliateId: string;
  amount: number;
  taxAmount: number;
  netAmount: number;
  status: WithdrawalStatus;
  requiredApprovals: number;
  approvals: WithdrawalApproval[];
  rejectReason: string | null;
  createdAt: string;
  paidAt: string | null;
  paidBy: string | null;
  payoutMode: WithdrawalPayoutMode | null;
  cardMask: string | null;
  payoutSentAt: string | null;
  failReason: string | null;
  failedAt: string | null;
  autoPayout: boolean;
  payoutConflict: string | null;
}

export interface WithdrawalPage {
  items: Withdrawal[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface WithdrawalQuery {
  page: number;
  limit: number;
  status?: WithdrawalStatus;
}

export type PayoutCardSystem = 'UZCARD' | 'HUMO';

/** `PayoutCardDto` — provayderdan faqat niqob (`8600 **** **** 1234`), tizim va egasi ismi keladi. */
export interface PayoutCard {
  mask: string;
  system: PayoutCardSystem | null;
  holderName: string | null;
  boundAt: string;
}

/** `GET /affiliate/payout-card`. `enabled: false` — pilot: kartani ulash yo'q, moliya qo'lda o'tkazadi. */
export interface PayoutCardInfo {
  enabled: boolean;
  card: PayoutCard | null;
}

export interface PayoutCardSession {
  url: string;
  expiresAt: string;
}

// ── Taklif: balans harakatlari (docs/api-taklif/fe-07-sotuvchi-balans.md §2) ──

/** Yozuv turi: haq, teskari yozuv, pul yechish, tekshiruvda bekor qilingan haq. */
export type BalanceMovementKind = 'FEE' | 'REVERSAL' | 'WITHDRAWAL' | 'FEE_CANCELLED';
/** `HOLD` — ushlab turilgan, `AVAILABLE` — mavjud, `REVERSED` — teskari yozildi, `REVIEW` — tekshiruvda, `CANCELLED` — bekor qilindi, `PAID` — kartaga yechildi. */
export type BalanceMovementState = 'HOLD' | 'AVAILABLE' | 'REVERSED' | 'REVIEW' | 'CANCELLED' | 'PAID';

export interface BalanceMovement {
  id: string;
  kind: BalanceMovementKind;
  state: BalanceMovementState;
  /** Ishorali summa: haq — musbat, teskari yozuv va yechish — manfiy. */
  amount: number;
  /** Yozuv vaqti (yetkazildi, teskari yozildi, to'landi). */
  at: string;
  leadId: string | null;
  streamCode: string | null;
  productName: string | null;
  /** Asosiy haq va ustama (haq yozuvida); ustama bo'lmasa `0`. */
  baseFee: number | null;
  markup: number | null;
  /** Ustama hisobi: sahifa narxi va tasdiqlangan narx (tafsilot oynasi uchun). */
  pagePrice: number | null;
  approvedPrice: number | null;
  /** Elchi pulni o'tkazgan kun (`HOLD` da `null`). */
  releasedAt: string | null;
  /** Teskari yozuvda — asl yozuv summasi va vaqti. */
  originalAmount: number | null;
  originalAt: string | null;
  /** Pul yechish yozuvida — so'rov va karta. */
  withdrawalId: string | null;
  cardMask: string | null;
  taxAmount: number | null;
  netAmount: number | null;
  /** Tekshiruvda yoki bekor qilingan haq sababi. */
  reason: string | null;
}

export interface BalanceMovementPage {
  items: BalanceMovement[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export type MovementStateFilter = 'HOLD' | 'AVAILABLE' | 'REVERSED' | 'REVIEW' | 'CANCELLED';

export interface BalanceMovementQuery {
  page: number;
  limit: number;
  state?: MovementStateFilter;
  streamCode?: string;
  from?: string;
  to?: string;
}
