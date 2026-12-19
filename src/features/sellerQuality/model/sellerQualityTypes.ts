import type { FraudRule } from '../../adminFraud/model/fraudTypes';

/**
 * Sotuvchi «Sifat va choralar» (FE-46) — taklif endpointlari (docs/api-taklif/fe-46-sifat-choralar.md). Backendda
 * hozir yo'q: `GET` 404 bo'lsa ekran soxta qator ko'rsatmaydi (`available: false`).
 */

/** Sotuvchiga ko'rinadigan chora (§1). `REMOVE_CREATIVE` — taklif turi (TZ 7 «kreativni o'chirish»). */
export type SellerMeasureAction = 'WARN' | 'STOP_STREAM' | 'HOLD_FEE' | 'RELEASE_FEE' | 'BLOCK_AFFILIATE' | 'REMOVE_CREATIVE';

/** «Amalda» · «Bajarildi» (keyingi qadam bilan almashgan) · «Tugadi». */
export type SellerMeasureStatus = 'ACTIVE' | 'DONE' | 'ENDED';

/** Jazo zinasi: 0 — chora yo'q, 1 — ogohlantirish (yoki sahifa to'xtatildi), 2 — haq ushlab turilgan, 3 — blok. */
export type SellerStage = 0 | 1 | 2 | 3;

export interface SellerMeasure {
  id: string;
  incidentId: string | null;
  action: SellerMeasureAction;
  rule: FraudRule | null;
  streamId: string | null;
  streamCode: string | null;
  productName: string | null;
  leadId: string | null;
  creativeName: string | null;
  /** Admin qarori matni o'zgarishsiz (FE-21 «Sabab va dalil»). */
  reason: string;
  /** Faqat sonlar va vaqt (QUALITY: leads, valid, confirmed, validRate, confirmRate, from, to). */
  evidence: Record<string, unknown>;
  status: SellerMeasureStatus;
  by: 'SYSTEM' | 'ADMIN';
  createdAt: string;
  endedAt: string | null;
}

export interface SellerMeasuresPage {
  items: SellerMeasure[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  stage?: SellerStage;
}

export type SellerFeeHoldStatus = 'HELD' | 'RELEASED' | 'CANCELLED';

export interface SellerFeeHold {
  leadId: string;
  streamCode: string | null;
  productName: string | null;
  rule: FraudRule | null;
  status: SellerFeeHoldStatus;
  /** So'm; buyurtma yetkazilmaguncha `null` («hali yozilmagan»). */
  amount: number | null;
  delivered: boolean;
  heldAt: string;
  decidedAt: string | null;
  decidedVia: 'RELEASE_FEE' | 'BLOCK_AFFILIATE' | 'DISMISS' | 'CANCEL' | null;
}

export interface SellerFeeHolds {
  items: SellerFeeHold[];
  heldAmount: number;
  heldCount: number;
  maxDays: number;
}

export interface QualityThresholds {
  minLeads: number;
  validPercent: number;
  confirmPercent: number;
  windowDays: number;
  feeHoldMaxDays: number;
}

/** Bitta sahifa sifati (§3): tizim tekshiruvidagi sanash. */
export interface SellerQualityRow {
  streamId: string;
  code: string;
  productName: string;
  status: 'ACTIVE' | 'STOPPED';
  createdAt: string;
  /** O'lchov boshi: oxirgi 7 kun yoki oxirgi qarordan keyin. */
  from: string;
  since: 'WINDOW' | 'DECISION';
  leads: number;
  valid: number;
  confirmed: number;
  delivered: number;
  refused: number;
}

export interface SellerQuality {
  lastCheckAt: string | null;
  nextCheckAt: string | null;
  thresholds: QualityThresholds;
  items: SellerQualityRow[];
}

/** Taklif endpointi javobi yoki «server hali bermaydi» (404). */
export type Maybe<T> = { available: true; data: T } | { available: false };
