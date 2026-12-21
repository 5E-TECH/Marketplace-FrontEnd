import type { LegalDocument } from '../../sellerAuth/model/legalDocument';

/**
 * Ofertalar va shartnomalar (FE-49, superadmin-ofertalar). Backend (BE-06, BE-25, be908a7):
 * - `GET /legal/documents/{type}` — joriy versiya (kirishsiz), `GET /legal/documents/{type}/pdf` — joriy versiya PDF i;
 * - `PUT /admin/legal/documents/{type}` — faqat SUPERADMIN, tana `PublishLegalDocumentDto`, 409 — versiya bor;
 * - audit `legal.document.publish` (`entityId = <type>@<version>`, `meta: { effectiveAt, ip }`).
 * Versiyalar ro'yxati va qabul jurnali — taklif (`docs/api-taklif/fe-49-ofertalar.md`), 404 bo'lsa sahifa halol holatda.
 */
export type LegalType = LegalDocument['type'];

/** Backend `LegalDocumentType` tartibida (sahifadagi «Hujjatlar» ro'yxati ham shu tartibda). */
export const LEGAL_TYPES: readonly LegalType[] = ['affiliate-offer', 'personal-data-consent', 'wholesaler-contract'];

/** Sotuvchi kirishda qayta qabul qiladi (backend `pendingAgreements` — faqat shu ikki tur). */
export const SELLER_TYPES: readonly LegalType[] = ['affiliate-offer', 'personal-data-consent'];

export type LegalSummaryItem = LegalDocument['summary'][number];
export type LegalSection = LegalDocument['sections'][number];

/** `PUT /admin/legal/documents/{type}` tanasi — `PublishLegalDocumentDto` (ortiqcha maydon 400 «should not exist»). */
export interface PublishLegalInput {
  version: string;
  /** Berilmasa — darhol (e'lon paytidan). Kelajakdagi vaqt — shu paytgacha joriy versiya o'zgarmaydi. */
  effectiveAt?: string | null;
  summary: LegalSummaryItem[];
  sections: LegalSection[];
}

/** Audit yozuvi `legal.document.publish` — kim, qachon, qaysi versiya, kuchga kirish vaqti. */
export interface LegalPublishEntry {
  id: string;
  type: LegalType;
  version: string;
  publishedAt: string;
  actorId: string | null;
  actorName: string | null;
  /** `meta.effectiveAt`: null — darhol (e'lon vaqti). */
  effectiveAt: string | null;
  /** `meta.fromVersion` — taklif: e'lon paytidagi joriy versiya. Backend hozir yozmaydi. */
  fromVersion: string | null;
}

/** Taklif `GET /admin/legal/documents/{type}/versions` qatori. */
export interface LegalVersionInfo {
  version: string;
  effectiveAt: string | null;
  createdAt: string;
  createdBy: { id: string; name: string } | null;
  acceptedCount: number;
  summary: LegalSummaryItem[];
  sections: LegalSection[];
}

export type VersionStatus = 'CURRENT' | 'SCHEDULED' | 'OUTDATED' | 'NO_TEXT';

/** «Versiyalar» jadvali qatori: joriy hujjat, audit yoki versiyalar ro'yxatidan yig'iladi. */
export interface VersionRow {
  version: string;
  status: VersionStatus;
  /** E'lon vaqti; boshlang'ich (seed) versiyada noma'lum — null. */
  publishedAt: string | null;
  publishedBy: string | null;
  /** Amalda: shu vaqtdan (kuchga kirgan yoki kiradigan). */
  from: string | null;
  /** Amalda: shu vaqtgacha (keyingi versiya kuchga kirgan payt); joriy va rejalashtirilganda null. */
  to: string | null;
  /** Oldingi versiya (audit `meta.fromVersion` yoki ro'yxatdagi oldingi qator); noma'lum — null. */
  previous: string | null;
  /** Qabul qilganlar soni — faqat versiyalar ro'yxati (taklif) bo'lsa. */
  acceptedCount: number | null;
  /** Matni sahifada bormi (joriy versiya yoki versiyalar ro'yxati) — solishtirish va PDF uchun. */
  text: { summary: LegalSummaryItem[]; sections: LegalSection[] } | null;
}

export type AcceptanceStatus = 'CURRENT' | 'REACCEPT' | 'BLOCKED';
export type AcceptanceSource = 'REGISTRATION' | 'CABINET';

/** Taklif `GET /admin/legal/documents/{type}/acceptances` qatori: foydalanuvchining shu turdagi so'nggi qabuli. */
export interface LegalAcceptance {
  userId: string;
  name: string;
  role: 'AFFILIATE' | 'WHOLESALER';
  version: string;
  acceptedAt: string;
  source: AcceptanceSource;
  status: AcceptanceStatus;
  previous: { version: string; acceptedAt: string } | null;
}

export interface LegalAcceptanceCounts {
  all: number;
  current: number;
  reaccept: number;
  blocked: number;
}

export interface LegalAcceptancePage {
  items: LegalAcceptance[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts: LegalAcceptanceCounts;
  /** Joriy versiyani oxirgi qabul qilgan. */
  last: { name: string; acceptedAt: string } | null;
}

export interface LegalAcceptanceQuery {
  status?: AcceptanceStatus;
  q?: string;
  page: number;
  limit: number;
}
