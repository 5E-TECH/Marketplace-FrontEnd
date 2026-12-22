/**
 * Lid taqsimoti (FE-56; TZ 5-bo'lim 16-qoida, 00-manba «Lid operatorga uch usulda beriladi»): sotuvchi har sahifa uchun
 * lid kimga tushishini tanlaydi — umumiy navbat (sukut), tanlangan bozor operatorlari yoki o'z operatori; nazoratchi
 * rejimlarni kuzatadi va operator guruhlarini yuritadi. Backendda hali yo'q (BE-82, BE-80) — taklif:
 * docs/api-taklif/fe-56-lid-taqsimoti.md. Alohida faylda: mock (`src/mocks`) ham ishlatadi, u `httpClient` ni import qilmaydi.
 */

export const DISTRIBUTION_MODES = ['ALL', 'SELECTED', 'OWN'] as const;
/** `ALL` — umumiy navbat (sukut), `SELECTED` — tanlangan bozor operatorlari, `OWN` — sotuvchining o'z operatori. */
export type DistributionMode = (typeof DISTRIBUTION_MODES)[number];

/** Bitta sahifaga ko'pi bilan nechta tanlangan operator (taklif §3, ochiq savol). */
export const SELECTED_MAX = 10;
/** Sotuvchining o'z operatorlari soni chegarasi (taklif §4). */
export const OWN_OPERATOR_MAX = 5;
export const GROUP_NAME_MIN = 2;
export const GROUP_NAME_MAX = 60;
export const GROUP_NOTE_MAX = 200;
export const GROUP_MEMBERS_MAX = 50;

/**
 * Operator lid ola oladimi: faol; bozordan chiqqan (shartnoma bekor), shartnomaning yangi versiyasini qabul qilmagan,
 * arizasi hali tasdiqlanmagan (o'z operatori), bloklangan.
 */
export const OPERATOR_AVAILABILITIES = ['ACTIVE', 'LEFT_MARKET', 'CONTRACT_OUTDATED', 'NOT_APPROVED', 'BLOCKED'] as const;
export type OperatorAvailability = (typeof OPERATOR_AVAILABILITIES)[number];

export type OperatorLanguage = 'uz' | 'ru';

/** Katalog kartasi (`GET /affiliate/operators`): faqat bozordagi faol operator. Telefon va shaxsiy ma'lumot yo'q. */
export interface MarketOperator {
  id: string;
  /** «Sardor Aliyev». */
  name: string;
  /** Sifat baholari o'rtachasi, 0–100 (oxirgi 30 kun); baho yo'q — `null`. */
  rating: number | null;
  /** Tasdiqlangan / ishlangan lidlar, % (oxirgi 30 kun); lid kam — `null`. */
  confirmRate: number | null;
  /** Oxirgi 30 kundagi qo'ng'iroqlar. */
  calls30d: number;
  languages: OperatorLanguage[];
  /** Hozir liniyada. */
  online: boolean;
  /** Bozorga qo'shilgan sana (ariza tasdiqlangan). */
  marketSince: string;
}

export interface MarketOperatorPage {
  items: MarketOperator[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export type MarketOperatorSort = 'RATING' | 'CONFIRM_RATE' | 'CALLS';

/** Sahifaga biriktirilgan operator: holati bilan (TC2 — bozordan chiqqan bo'lsa ogohlantirish). */
export interface DistributionOperator {
  id: string;
  name: string;
  rating: number | null;
  confirmRate: number | null;
  availability: OperatorAvailability;
}

/** `GET|PUT /affiliate/streams/{id}/distribution`. */
export interface StreamDistribution {
  streamId: string;
  mode: DistributionMode;
  operators: DistributionOperator[];
  /** Tanlangan operatorlar shu daqiqada olmasa lid umumiy navbatga o'tadi (ega qarori); belgilanmagan — `null`. */
  fallbackMinutes: number | null;
  updatedAt: string | null;
}

export interface StreamDistributionInput {
  mode: DistributionMode;
  operatorIds: string[];
}

/** `AffiliateStreamDto.distribution` (taklif §1) — «Mening sahifalarim» va «Lid taqsimoti» ro'yxatida. Yo'q — umumiy navbat. */
export interface StreamDistributionSummary {
  mode: DistributionMode;
  operatorCount: number;
  /** Operatorlar ismi (qisqa ro'yxat uchun). */
  operatorNames: string[];
  /** Lid ololmaydigan (bozordan chiqqan, bloklangan…) operatorlar soni. */
  unavailable: number;
}

/** `GET /affiliate/own-operators` — sotuvchining o'z operatorlari. Telefon — faqat oxirgi 4 raqam. */
export interface OwnOperator {
  id: string;
  name: string;
  phoneLast4: string;
  availability: OperatorAvailability;
  rating: number | null;
  confirmRate: number | null;
  addedAt: string;
  /** «O‘z operatorim» rejimida shu operatorga biriktirilgan sahifalar. */
  streams: number;
}

// ── Nazoratchi (taklif §6–§7) ──

export type OperatorKind = 'STAFF' | 'INDEPENDENT';

export interface DistributionModeStats {
  mode: DistributionMode;
  /** Shu rejimdagi sahifalar. */
  pages: number;
  /** Hozir navbatda kutayotgan lidlar. */
  waitingLeads: number;
  /** Shu rejimga biriktirilgan operatorlar (umumiy navbatda — `null`: hamma operator). */
  operators: number | null;
}

export interface SupervisorDistributionOperator {
  id: string;
  name: string;
  kind: OperatorKind;
  availability: OperatorAvailability;
  online: boolean;
}

/** Cheklangan (tanlangan yoki o'z operatori) sahifa. Mijoz ma'lumoti yo'q. */
export interface SupervisorDistributionPage {
  streamId: string;
  code: string;
  productName: string;
  sellerName: string;
  mode: Exclude<DistributionMode, 'ALL'>;
  operators: SupervisorDistributionOperator[];
  waitingLeads: number;
  oldestWaitingAt: string | null;
  updatedAt: string;
}

export interface SupervisorDistribution {
  fallbackMinutes: number | null;
  modes: DistributionModeStats[];
  items: SupervisorDistributionPage[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface OperatorGroup {
  id: string;
  name: string;
  note: string | null;
  operators: SupervisorDistributionOperator[];
  createdAt: string;
  createdBy: string;
}

export interface OperatorGroupInput {
  name: string;
  note: string | null;
  operatorIds: string[];
}
