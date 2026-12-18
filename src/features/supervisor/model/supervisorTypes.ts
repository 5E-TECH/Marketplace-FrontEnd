import type { components } from '../../../generated/api-types';
import type { LeadOutcome, LeadStatus } from '../../operator/model/operatorTypes';
import type { ActivityKind, WorkState } from '../../staff/model/operatorTypes';

type Schemas = components['schemas'];

/**
 * Nazoratchi paneli (FE-11): Navbat, Operatorlar «Hozir», Qo'ng'iroq yozuvlari.
 * Backend: `GET /operator/queue-summary`, `GET /supervisor/red-list`, `GET /admin/leads`, `GET /calls`,
 * `POST /calls/{id}/recording-link`. Taklif maydon va endpointlar — docs/api-taklif/fe-11-nazoratchi.md.
 */

/** TC1/TC2: yangi lid va operator holati panelda 5 soniya ichida ko'rinadi (SSE yo'q — polling). */
export const SUPERVISOR_LIVE_MS = 5_000;
/** 5-qoida: bron 10 daqiqa — shu vaqtda natija kiritilmasa lid navbatga qaytadi. */
export const BOOKING_MINUTES = 10;
/** 4-qoida: rejalashtirilgan qo'ng'iroq vaqtidan 15 daqiqa o'tsa lid navbatga qaytadi. */
export const CALLBACK_GRACE_MINUTES = 15;
/** 8-qoida: rejalashtirilgan qo'ng'iroqdan 5 daqiqa oldin operatorga eslatma. */
export const REMINDER_MINUTES = 5;
/** Qizil ro'yxat: yangi lid 10 daqiqadan ortiq kutsa. */
export const RED_WAIT_MINUTES = 10;

export type { ActivityKind, WorkState };

/** `queue-summary` operatori: holat, bronlar, rejalashtirilgan qo'ng'iroqlar va telefoniya bosqichi. */
export interface QueueOperator {
  operatorId: string;
  name: string;
  state: WorkState;
  /** Taklif (fe-15 §13): holat qachondan — «13:15 dan», «tanaffus 22 daq»; backend bermasa — null. */
  since: string | null;
  activeBookings: number;
  maxBookings: number;
  scheduledCalls: number;
  activity: { kind: ActivityKind; leadId: string | null; since: string | null } | null;
}

/**
 * Qizil ro'yxat qatori (BE-35). Taklif maydonlari (FE-21, docs/api-taklif/fe-21-qizil-royxat.md): operator ismi
 * («14:21 · Feruza Y., tanaffusda»), viloyat va ariza vaqti («Ariza 13:58 · Toshkent viloyati»). Kelmasa — ism
 * `queue-summary` dan, viloyat yozilmaydi, ariza vaqti — `since`.
 */
export type RedListItem = Schemas['RedListItemDto'] & {
  operatorName?: string | null;
  regionName?: string | null;
  createdAt?: string | null;
};
export type RedList = Omit<Schemas['RedListDto'], 'items'> & { items: RedListItem[] };

/** FE-21: qizil ro'yxat «har daqiqada yangilanadi» — oxirgi muvaffaqiyatli so'rovdan 60 s o'tsa «Yangilanmayapti». */
export const RED_LIST_STALE_MS = 60_000;

/**
 * «Bugun boshqa operatorga o'tkazilgan» (BE-35 `GET /supervisor/transfers`). Backend faqat id beradi; ismlar —
 * taklif maydonlari, kelmasa `queue-summary` dagi operator ismi yoki «U-…» kodi.
 */
export type LeadTransfer = Schemas['LeadTransferDto'] & {
  fromOperatorName?: string | null;
  toOperatorName?: string | null;
  actorName?: string | null;
};

/** Lidning oxirgi urinishi (taklif): «Band · Umida S. · 13:36». */
export interface QueueLeadAttempt {
  outcome: LeadOutcome;
  operatorId: string | null;
  operatorName: string;
  at: string;
}

/**
 * Navbatdagi, bronda va rejalashtirilgan lid. Asos — `GET /admin/leads` qatori (BE-42/BE-25); `lastAttempt` va
 * `bookedUntil` — taklif (`GET /supervisor/queue`). Backend bermasa: bron muddati `statusAt` + 10 daqiqa, oxirgi
 * urinish — «—».
 */
export interface QueueLead {
  id: string;
  createdAt: string;
  status: LeadStatus;
  customerName: string;
  regionName: string | null;
  productId: string | null;
  productName: string;
  attemptsCount: number;
  operatorId: string | null;
  operatorName: string | null;
  /** Qayta qo'ng'iroq vaqti: operator qo'ygan yoki avtomatik qayta urinish. */
  callbackAt: string | null;
  /** Umumiy navbatdagi o'rni (7-qoida); navbatda emas — null. */
  queuePosition: number | null;
  /** Holat o'zgargan vaqt: bronda — bron olingan vaqt. */
  statusAt: string | null;
  lastAttempt?: QueueLeadAttempt | null;
  bookedUntil?: string | null;
}

/** Navbat sahifasi tablari: navbatda, bronda, bugun rejalashtirilgan. */
export const QUEUE_TABS = ['queue', 'booked', 'scheduled'] as const;
export type QueueTab = (typeof QUEUE_TABS)[number];

export interface QueueLeadsResult {
  items: QueueLead[];
  /** Taklif `GET /supervisor/queue` yo'q — ro'yxat `/admin/leads` dan yig'ildi (oxirgi urinish ma'lumotisiz). */
  fallback: boolean;
}

// ── Qo'ng'iroq yozuvlari ────────────────────────────────────────────────────────

export type CallRecordingState = Schemas['LeadCallDto']['recording'];
export type CallEndReason = NonNullable<Schemas['LeadCallDto']['endReason']>;

/** Suhbat yozuvi oldidagi ogohlantirish oralig'i, soniya: «Ogohlantirish bor · 00:00–00:03». */
export interface CallNotice {
  from: number;
  to: number;
}

/** Nizo turi (taklif, nazoratchi-yozuvlar «Nizoli deb belgilash»). */
export const DISPUTE_KINDS = ['CUSTOMER_COMPLAINT', 'FRAUD_CHECK', 'WRONG_INFO', 'CONDUCT', 'OTHER'] as const;
export type DisputeKind = (typeof DISPUTE_KINDS)[number];

/** Nizoli deb belgilangan yozuv (taklif): 1 yil saqlanadi. */
export interface CallDispute {
  at: string;
  by: string;
  reason: string;
  kind?: DisputeKind | null;
}

/**
 * Qo'ng'iroq (BE-41 `LeadCallDto`). Taklif maydonlari (backend bermasa ekran ularsiz): mahsulot, natija, urinish
 * raqami, kim tugatdi, saqlash muddati, ogohlantirish, nizoli.
 */
export type CallRecord = Schemas['LeadCallDto'] & {
  productName?: string | null;
  /** Shu urinishda kiritilgan natija; hali kiritilmagan — null. */
  outcome?: LeadOutcome | null;
  attemptNumber?: number | null;
  endedBy?: 'OPERATOR' | 'CUSTOMER' | 'SYSTEM' | null;
  keptUntil?: string | null;
  /** BE-52 kartasidagi nom (`retain_until`) — backend shu nom bilan bersa ham o'qiladi. */
  retainUntil?: string | null;
  notice?: CallNotice | null;
  dispute?: CallDispute | null;
};

export const CALL_TABS = ['all', 'missing', 'disputed'] as const;
export type CallTab = (typeof CALL_TABS)[number];

/** Natija filtri: lid holati bo'yicha guruh (yozuvlar ro'yxatidagi belgi). */
export const CALL_RESULTS = ['CONFIRMED', 'CALLBACK', 'REJECTED', 'INVALID'] as const;
export type CallResult = (typeof CALL_RESULTS)[number];

export interface CallsQuery {
  tab: CallTab;
  operatorId?: string;
  /** Toshkent kunlari, YYYY-MM-DD. */
  from?: string;
  to?: string;
  /** Lid raqami (backend `leadId`) — qidiruvga «L-1276» yoki «1276» yozilsa. */
  leadId?: string;
  /** Taklif: natija va qidiruv (mijoz ismi). */
  result?: CallResult;
  search?: string;
  page: number;
  limit: number;
}

export interface CallsPage {
  items: CallRecord[];
  total: number;
  page: number;
  limit: number;
  missingRecordings: number;
  /** Taklif: nizoli yozuvlar soni («Nizoli 0»); backend bermasa — null. */
  disputed?: number | null;
  /** Taklif parametrlari backendda yo'q — filtr qo'llanmadi. */
  dropped: string[];
}

export type { LeadOutcome, LeadStatus };
