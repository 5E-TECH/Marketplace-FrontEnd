/**
 * Qora ro‘yxat (FE-45, №175 admin-qora-royxat chizilmagan) — backend BE-64 (`lead-blacklist.dto.ts`,
 * `admin-blacklist.controller.ts`): oxirgi chiqarishdan keyin ≥ 2 marta rad etgan raqamlar (avtomatik; qo'lda qo'shish,
 * IP va qurilma yo'q). Chiqarish — `POST /admin/fraud/blacklist/{leadId}/release` (sabab bilan, auditda).
 */

/** `BlacklistEntryDto`: bitta raqam — oxirgi rad etilgan lidi bo'yicha. */
export interface BlacklistEntry {
  /** Oxirgi rad etilgan lid — chiqarish shu ID bilan. */
  leadId: string;
  /** Har doim niqoblangan (`****4567`). */
  phoneMasked: string;
  customerName: string;
  /** Hisobdagi rad etishlar (oxirgi chiqarishdan keyingi). */
  rejections: number;
  rejectedLeadIds: string[];
  lastRejectedAt: string | null;
}

/** `BlacklistPageDto`. */
export interface BlacklistPage {
  items: BlacklistEntry[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** `BlacklistQueryDto`: faqat `page`, `limit` (≤ 100) va aniq `phone` (`+998XXXXXXXXX`); boshqa maydon — 400. */
export interface BlacklistQuery {
  phone?: string;
  page: number;
  limit: number;
}

/** `ReleaseBlacklistDto`: sabab 3–500 belgi. */
export interface BlacklistReleaseBody {
  reason: string;
}

/** `BlacklistReleaseDto` — chiqarish yozuvi. */
export interface BlacklistRelease {
  id: string;
  leadId: string;
  phoneMasked: string;
  rejections: number;
  releasedLeadIds: string[];
  reason: string;
  releasedAt: string;
}

/** Sabab chegaralari — backend `@MinLength(3)` / `@MaxLength(500)`. */
export const RELEASE_REASON = { min: 3, max: 500 } as const;
