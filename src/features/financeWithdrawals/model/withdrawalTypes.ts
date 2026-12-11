import type { components } from '../../../generated/api-types';

/**
 * Pul yechish so'rovlari (FE-20, MOL-5, BE-32): moliya tasdiqlaydi, rad etadi va «To‘landi» deb belgilaydi. Asos —
 * backend DTO lari (`generated/api-types`); ixtiyoriy maydonlar — taklif (docs/api-taklif/fe-20-moliya-yechish.md §2):
 * backendda hali yo'q, kelmasa ism JShShIR ro'yxatidan yoki «Sotuvchi #42», qolgani «—».
 */
type Schemas = components['schemas'];
type ApprovalDto = Schemas['WithdrawalApprovalDto'];

export type WithdrawalStatus = Schemas['WithdrawalDto']['status'];
export const WITHDRAWAL_STATUSES: readonly WithdrawalStatus[] = ['REQUESTED', 'APPROVED', 'PAYING', 'PAID', 'REJECTED', 'FAILED'];

/** Sotuvchining JShShIR maqomi: `NONE` — ariza yubormagan. */
export type SelfEmployedState = 'PENDING' | 'VERIFIED' | 'REJECTED' | 'REVOKED' | 'NONE';
export type CardSystem = 'UZCARD' | 'HUMO';

export interface WithdrawalApproval extends ApprovalDto {
  /** Taklif §2: tasdiqlagan xodim ismi va roli (API faqat ID beradi; FINANCE `/admin/users` ni o'qiy olmaydi). */
  approvedByName?: string | null;
  approvedByRole?: string | null;
}

export interface Withdrawal extends Omit<Schemas['WithdrawalDto'], 'approvals'> {
  approvals: WithdrawalApproval[];
  /** Taklif §2: sotuvchi F.I.Sh. */
  affiliateName?: string | null;
  /** Taklif §2: sotuvchining JShShIR maqomi — tasdiq tugmasi va «Tekshiruv» ro'yxati uchun. */
  selfEmployedStatus?: SelfEmployedState | null;
  /** Taklif §2: sotuvchining hozirgi «mavjud» balansi, so'm. */
  available?: number | null;
  /** Taklif §2: sotuvchining faol kartasi (so'rov hali kartaga yuborilmagan bo'lsa ham) va karta turi. */
  affiliateCardMask?: string | null;
  cardSystem?: CardSystem | null;
  /** Taklif §2: «To‘landi» belgisini qo'ygan xodim ismi. */
  paidByName?: string | null;
  /** Taklif §2: rad etilgan vaqt va kim rad etgani. */
  rejectedAt?: string | null;
  rejectedBy?: string | null;
  rejectedByName?: string | null;
}

/** Taklif maydonlari — `contractAssertions` shu ro'yxat bilan tekshiradi. */
export type WithdrawalProposed = 'affiliateName' | 'selfEmployedStatus' | 'available' | 'affiliateCardMask' | 'cardSystem' | 'paidByName' | 'rejectedAt' | 'rejectedBy' | 'rejectedByName';

export interface WithdrawalPage {
  items: Withdrawal[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  /** Backend qabul qilmagan taklif filtrlari (`search`, `from`, `to`) — ro'yxat shu sahifada brauzerda filtrlandi. */
  dropped: string[];
}

export interface WithdrawalFilters {
  /** Taklif §3: sotuvchi ismi yoki karta raqamining oxiri. */
  search?: string;
  /** Taklif §3: so'rov kuni (Toshkent), `YYYY-MM-DD`, ikkalasi ham kiradi. */
  from?: string;
  to?: string;
}

export interface WithdrawalQuery extends WithdrawalFilters {
  status?: WithdrawalStatus;
  affiliateId?: string;
  page: number;
  limit: number;
}

/** Tab sonlari: «Hammasi» va har holat (`limit=1` so'rovlarining `total` i). */
export type WithdrawalCounts = Record<WithdrawalStatus | 'ALL', number>;

export type PayoutResult = Schemas['PayoutResultDto']['result'];
