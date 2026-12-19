/**
 * Qora ro‘yxat (FE-45, №175 admin-qora-royxat) — taklif API shakllari (docs/api-taklif/fe-45-taqiqlangan.md §3).
 * Backendda hozir faqat avtomatik belgi bor (2 marta rad etgan raqam → `BLACKLIST` chorasi, LID-4); ro'yxat,
 * qo'lda qo'shish va chiqarish endpointi yo'q. 404 bo'lsa ro'yxat choralar tarixidan yig'iladi (`fromActions`).
 */

export const BLACKLIST_TYPES = ['PHONE', 'IP', 'DEVICE'] as const;
export type BlacklistType = (typeof BLACKLIST_TYPES)[number];

/** `AUTO` — tizim (2 marta rad etgan raqam), `MANUAL` — admin qo'shgan. */
export type BlacklistSource = 'AUTO' | 'MANUAL';
export type BlacklistStatus = 'ACTIVE' | 'EXPIRED';

export interface BlacklistEvidence {
  /** Necha marta rad etgan (avtomatik). */
  rejections?: number | null;
  /** Rad etilgan lidlar. */
  leadIds?: string[] | null;
}

export interface BlacklistEntry {
  id: string;
  type: BlacklistType;
  /** Telefon — har doim niqoblangan (`****4567`); IP va qurilma — to'liq. */
  value: string;
  source: BlacklistSource;
  reason: string;
  evidence: BlacklistEvidence;
  createdAt: string;
  /** `null` — muddatsiz. */
  expiresAt: string | null;
  status: BlacklistStatus;
  addedBy: string | null;
  addedByName: string | null;
  /** Mijoz ismi (oxirgi lid bo'yicha). */
  customerName?: string | null;
}

export interface BlacklistCounts {
  all: number;
  PHONE: number;
  IP: number;
  DEVICE: number;
  expired: number;
}

export interface BlacklistPage {
  items: BlacklistEntry[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts?: BlacklistCounts | null;
}

/** Ro'yxat javobi: `fromActions` — taklif endpointi yo'q, choralar tarixidan yig'ilgan (faqat o'qish). */
export type BlacklistResult = BlacklistPage & { fromActions: boolean };

export interface BlacklistQuery {
  type?: BlacklistType;
  source?: BlacklistSource;
  status?: BlacklistStatus;
  /** Telefonning oxirgi raqamlari yoki IP qismi. */
  search?: string;
  page: number;
  limit: number;
}

export interface BlacklistCreateBody {
  type: BlacklistType;
  /** Telefon: `+998XXXXXXXXX`; IP: IPv4 yoki IPv6; qurilma: identifikator. */
  value: string;
  reason: string;
  /** `null` — muddatsiz. */
  expiresAt: string | null;
}

/** Qo'shish oynasidagi muddat tanlovi (kunlarda; `null` — muddatsiz). */
export const BLACKLIST_TERMS = [null, 30, 90, 180] as const;
export type BlacklistTerm = (typeof BLACKLIST_TERMS)[number];
