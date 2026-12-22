import type { components } from '../../../generated/api-types';

/**
 * Lid taqsimoti (FE-56; TZ 5-bo'lim 16-qoida): sotuvchi har sahifa uchun lidga kim qo'ng'iroq qilishini tanlaydi —
 * umumiy navbat (sukut), tanlangan operatorlar yoki o'z operatori. Backend BE-82 (`/affiliate/streams/{id}/distribution`,
 * `/affiliate/distribution-operators`) — tiplar generatsiya qilingan DTO lardan. Nazoratchi ko'rinishi va operator
 * guruhlari backendda hali yo'q — taklif: docs/api-taklif/fe-56-lid-taqsimoti.md. Alohida faylda: mock (`src/mocks`) ham
 * ishlatadi, u `httpClient` ni import qilmaydi.
 */

type Schemas = components['schemas'];

export const DISTRIBUTION_MODES = ['ALL', 'SELECTED', 'OWN'] as const satisfies readonly Schemas['StreamDistributionDto']['mode'][];
/** `ALL` — umumiy navbat (sukut), `SELECTED` — tanlangan operatorlar, `OWN` — sotuvchining o'z operatorlari. */
export type DistributionMode = Schemas['StreamDistributionDto']['mode'];

/** SELECTED: bitta sahifaga ko'pi bilan shuncha operator (backend `STREAM_SELECTED_OPERATORS_MAX`). */
export const SELECTED_MAX = 20;

/** Tanlanadigan operator (`GET /affiliate/distribution-operators`): faqat ID, ism va «o'z operatoringiz» belgisi. */
export type DistributionOperator = Schemas['DistributionOperatorDto'];

/** `GET|PUT /affiliate/streams/{id}/distribution`: rejim, SELECTED operatorlari, umumiy navbat muddati, OWN yoqilganmi. */
export type StreamDistribution = Schemas['StreamDistributionDto'];

/** `PUT /affiliate/streams/{id}/distribution`: `operatorIds` faqat SELECTED da (ALL va OWN da berilmaydi). */
export type StreamDistributionInput = Schemas['UpdateStreamDistributionDto'];

/** Operator lid ola oladimi: faol (bloklanmagan, o'chirilmagan) — tanlash ro'yxatida bor. */
export type OperatorAvailability = 'ACTIVE' | 'INACTIVE';

// ── Nazoratchi (taklif §6–§7, backendda hali yo'q) ──

export const GROUP_NAME_MIN = 2;
export const GROUP_NAME_MAX = 60;
export const GROUP_NOTE_MAX = 200;
export const GROUP_MEMBERS_MAX = 50;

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
