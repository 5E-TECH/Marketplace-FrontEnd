import type { components } from '../../../generated/api-types';

type Schemas = components['schemas'];

export type FraudRule = Schemas['FraudIncidentDto']['rule'];
export type FraudIncidentStatus = Schemas['FraudIncidentDto']['status'];
export type FraudActionKind = Schemas['FraudActionDto']['action'];
export type FraudDecisionAction = Schemas['FraudDecisionDto']['action'];
export type FraudCreateBody = Schemas['CreateFraudIncidentDto'];

/** «Ochiq» · «Yopilgan» · «Hammasi» — backend `state` (Hammasi — parametrsiz). */
export type FraudState = 'OPEN' | 'CLOSED' | 'ALL';

/** Ekrandagi 5 holat — backend 3 ta `status` va choralardan (dizayn №174). */
export type FraudDisplayStatus = 'AWAITING' | 'REVIEW' | 'FEE_HELD' | 'RESOLVED' | 'DISMISSED';

export const FRAUD_RULES = ['QUALITY', 'SELF_ORDER', 'CUSTOMER_THEFT', 'FAKE_CONFIRM', 'BLACKLIST', 'COURIER_CASH', 'MISLEADING_AD', 'SPAM_IP'] as const satisfies readonly FraudRule[];

/** Qaror (taklif `decision`): yopilgan hodisada «Qaror — faqat o‘qish». Kelmasa — `actions[]` dan. */
export interface FraudDecisionInfo {
  action: FraudActionKind;
  reason: string;
  actorId: string | null;
  actorName?: string | null;
  at: string;
}

/**
 * Taklif maydonlari (docs/api-taklif/fe-21-firibgarlik.md §3): backend hozir faqat id beradi — ism va kod kelmasa
 * frontend o'zi topadi (`GET /admin/users/{id}`, `evidence`, `summary`).
 */
export interface FraudIncidentExtras {
  affiliateName?: string | null;
  streamCode?: string | null;
  productName?: string | null;
  operatorName?: string | null;
  detectedByName?: string | null;
  closedByName?: string | null;
  /** Hodisa lidida faol ushlov bor (`finance.fee_hold` HELD). */
  feeHeld?: boolean;
  decision?: FraudDecisionInfo | null;
  /** Bloklash oynasi: sotuvchining sahifa kodlari («1 ta: m5t8kd») va ushlab turilgan haqlari summasi. */
  affiliateStreams?: string[] | null;
  affiliateHeldAmount?: number | null;
}

export type FraudIncident = Schemas['FraudIncidentDto'] & FraudIncidentExtras;

/** Taklif: kim va kimga — ism, sahifa kodi (tarix jadvali «Kimga», «Kim» ustunlari). */
export interface FraudActionExtras {
  actorName?: string | null;
  affiliateName?: string | null;
  streamCode?: string | null;
  /** Mijoz (qora ro‘yxat): «Gulchehra». */
  targetName?: string | null;
}

export type FraudAction = Schemas['FraudActionDto'] & FraudActionExtras;

export type FraudIncidentDetail = Omit<Schemas['FraudIncidentDetailDto'], 'actions'> & FraudIncidentExtras & { actions: FraudAction[] };

/** Taklif: tab sonlari, 7 kunlik qoida sonlari, oxirgi tekshiruv vaqti. */
export interface FraudPageExtras {
  counts?: { open: number; closed: number; all: number } | null;
  countsByRule?: Partial<Record<FraudRule, number>> | null;
  lastCheckAt?: string | null;
}

export type FraudIncidentPage = Omit<Schemas['FraudIncidentPageDto'], 'items'> & FraudPageExtras & { items: FraudIncident[] };

export type FraudActionPage = Omit<Schemas['FraudActionPageDto'], 'items'> & { items: FraudAction[] };

export interface FraudIncidentQuery {
  state: FraudState;
  rule?: FraudRule;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export interface FraudActionQuery {
  by?: 'SYSTEM' | 'ADMIN';
  incidentId?: string;
  streamId?: string;
  affiliateId?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

// ── Ushlab turilgan haqlar — butunlay taklif (§5): `GET /admin/fraud/fee-holds` ──

export type FeeHoldStatus = 'HELD' | 'RELEASED' | 'CANCELLED';

/** Qaror qaysi yo'l bilan: qo'yib yuborish, bloklash, alohida bekor qilish, «Asossiz». */
export type FeeHoldDecidedVia = 'RELEASE_FEE' | 'BLOCK_AFFILIATE' | 'CANCEL' | 'DISMISS';

export interface FeeHold {
  leadId: string;
  affiliateId: string | null;
  affiliateName?: string | null;
  streamId: string | null;
  streamCode?: string | null;
  productName?: string | null;
  rule: FraudRule | null;
  /** Ushlovni ochgan hodisa — «Hodisani ochish» va qo'yib yuborish (`RELEASE_FEE`) shu orqali. */
  incidentId: string | null;
  status: FeeHoldStatus;
  /** Ushlash sababi (dalil). */
  reason: string;
  heldAt: string;
  heldBy: string | null;
  heldByName?: string | null;
  decidedAt: string | null;
  decidedBy: string | null;
  decidedByName?: string | null;
  decidedVia: FeeHoldDecidedVia | null;
  decisionReason?: string | null;
  /** So'm; buyurtma yetkazilmaguncha `null` — «yozilmagan». */
  amount: number | null;
  delivered: boolean;
}

export interface FeeHoldCounts {
  held: number;
  /** Ushlab turilgan haqlar summasi; hammasi yozilmagan bo'lsa — `null`. */
  heldAmount: number | null;
  releasedWeek: number;
  cancelled: number;
  /** Bekor qilingan haqlar summasi; summasi yozilmaganlar kirmaydi. */
  cancelledAmount: number | null;
  /** Oxirgi bekor qilingan: «Bobur Y. · bloklashda, 12.01». */
  lastCancelled: Pick<FeeHold, 'affiliateId' | 'affiliateName' | 'decidedAt' | 'decidedVia'> | null;
  /** 30 kundan ortiq ushlanganlar. */
  overdue: number;
}

export interface FeeHoldPage {
  items: FeeHold[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts?: FeeHoldCounts | null;
}

export interface FeeHoldQuery {
  status?: FeeHoldStatus;
  rule?: FraudRule;
  from?: string;
  to?: string;
  search?: string;
  page?: number;
  limit?: number;
}

/** Qaror shakllari: QUALITY dalili (`fraud.service` `checkQuality`). */
export interface QualityEvidence {
  from: string | null;
  to: string | null;
  leads: number;
  valid: number;
  invalid: number;
  duplicate: number;
  confirmed: number;
  rejected: number;
  noContact: number;
  callback: number;
  validRate: number;
  confirmRate: number;
  thresholds: { minLeads: number; validPercent: number; confirmPercent: number };
}

/** SPAM_IP dalili; `firstAt`, `lastAt`, `devices`, `queued`, `confirmed` — taklif. */
export interface SpamEvidence {
  ip: string | null;
  windowMinutes: number;
  leadsInWindow: number;
  lastLeadId: string | null;
  firstAt: string | null;
  lastAt: string | null;
  devices: number | null;
  queued: number | null;
  confirmed: number | null;
}
