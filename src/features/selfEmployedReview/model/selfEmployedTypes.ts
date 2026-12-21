import type { components } from '../../../generated/api-types';

/**
 * JShShIR tekshiruvi (FE-20, T01:471, admin-jshshir): sotuvchi o'zini o'zi band qilganlik maqomini yuboradi, moliya
 * tekshirib tasdiqlaydi yoki rad etadi. Asos — `admin/finance/self-employed` DTO lari; ixtiyoriy maydonlar — taklif
 * (docs/api-taklif/fe-20-moliya-yechish.md §6).
 */
type Schemas = components['schemas'];
type ApplicationDto = Schemas['SelfEmployedApplicationDto'];
type DetailDto = Schemas['SelfEmployedDetailDto'];

export type SelfEmployedStatus = Schemas['SelfEmployedApplicationDto']['status'];
export type ReviewStatus = Exclude<SelfEmployedStatus, 'SUPERSEDED'>;
export type RejectReason = Schemas['RejectSelfEmployedDto']['reason'];
export type ApplicationReason = NonNullable<Schemas['SelfEmployedApplicationDto']['reason']>;

/** Rad etish sabablari (moliya tanlaydi). `NAME_CHANGED` ni faqat tizim qo'yadi. */
export const REJECT_REASONS: readonly RejectReason[] = ['PINFL_NOT_FOUND', 'STATUS_INACTIVE', 'ACTIVITY_MISMATCH', 'DOCUMENT_UNREADABLE', 'NAME_MISMATCH'];

export interface SelfEmployedApplication extends ApplicationDto {
  /** Taklif §6: tekshirgan xodim ismi (API `checkedBy` — ID). */
  checkedByName?: string | null;
  /** Taklif §6: sotuvchining «mavjud» puli — navbat qatorida «mavjud 130 000 so‘m to‘lov kutmoqda». */
  available?: number | null;
}

export interface SelfEmployedDetail extends DetailDto {
  checkedByName?: string | null;
  /** Taklif §6: hujjat yuklangan vaqt. */
  documentUploadedAt?: string | null;
}

export type SelfEmployedApplicationProposed = 'checkedByName' | 'available';
export type SelfEmployedDetailProposed = 'checkedByName' | 'documentUploadedAt';

export interface SelfEmployedCounts {
  PENDING: number;
  VERIFIED: number;
  REJECTED: number;
  REVOKED: number;
  /** Taklif §6: JShShIR kiritmagan sotuvchilar soni. */
  NOT_SUBMITTED?: number | null;
}

export interface SelfEmployedPage {
  items: SelfEmployedApplication[];
  total: number;
  page: number;
  limit: number;
  counts: SelfEmployedCounts;
}

export interface SelfEmployedQuery {
  status?: ReviewStatus;
  page: number;
  limit: number;
}

/** Sotuvchi ma'lumotnomasi: affiliateId → ism va oxirgi ariza (pul yechish ekrani uchun). */
export interface SellerEntry {
  applicationId: string;
  fullName: string;
  status: SelfEmployedStatus;
  /** JShShIR oxirgi 4 raqami (soliq reestri — FE-43). */
  pinflLast4?: string | null;
  /** Ariza yuborilgan vaqt: to'lovdan keyin yuborilgan bo'lsa — reestrda JShShIR tekshiriladi (FE-43). */
  submittedAt?: string;
}
