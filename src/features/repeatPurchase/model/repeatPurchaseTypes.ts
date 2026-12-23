import type { components } from '../../../generated/api-types';

type Schemas = components['schemas'];

/**
 * Takroriy xarid (FE-83; TZ 6.11 SAYT-4, SAYT-5). Real backend DTO lari to'g'ridan-to'g'ri (kontrakt bilan bir xil):
 * BE-110 sotuvchi statistikasi (`RepeatShareStatsDto`), BE-108 mijoz roziligi (`AdminMarketingConsentDto`). Qolgani —
 * BE-109 kampaniyalari va BE-110 yozuvlar ro'yxati taklifi (docs/api-taklif/fe-83-takroriy-xarid.md): backendda hali
 * yo'q, real serverda 404 «Cannot GET …».
 */
export type RepeatShareStats = Schemas['RepeatShareStatsDto'];
export type MarketingConsent = Schemas['AdminMarketingConsentDto'];
export type MarketingConsentEvent = Schemas['MarketingConsentEventDto'];
export type MarketingConsentSource = MarketingConsentEvent['source'];
export type MarketingConsentRevokeInput = Schemas['AdminMarketingConsentRevokeDto'];

/** Taklif endpointi: server bermasa (404 «Cannot GET») — `available: false`, sahifa soxta raqam chizmaydi. */
export type Maybe<T> = { available: true; data: T } | { available: false };

/** `GET /affiliate/stats/repeat-share?from&to` — Toshkent kuni, ikkalasi ham kiradi; bo'sh — butun davr. */
export interface RepeatSharePeriod {
  from?: string;
  to?: string;
}

// ── Taklif §3: sotuvchi ulush yozuvlari ──

export const REPEAT_SHARE_STATES = ['HOLD', 'AVAILABLE', 'REVERSED'] as const;
export type RepeatShareState = (typeof REPEAT_SHARE_STATES)[number];

export interface RepeatShareRecord {
  orderId: string;
  orderNumber: string;
  productName: string;
  deliveredAt: string;
  sharePercent: number;
  amount: number;
  state: RepeatShareState;
  campaignId: string | null;
}

export interface RepeatShareRecordsPage {
  items: RepeatShareRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface RepeatShareRecordsQuery extends RepeatSharePeriod {
  page: number;
  limit: number;
}

// ── Taklif §1: sozlama ──

export const REPEAT_CHANNELS = ['SMS', 'TELEGRAM'] as const;
export type RepeatChannel = (typeof REPEAT_CHANNELS)[number];

export interface RepeatCampaignSettings {
  /** 0 — o'chiq (takroriy narx va ulush yo'q). */
  sharePercent: number;
  offerTtlHours: number;
  sendWindow: { from: string; to: string };
  channels: Record<RepeatChannel, boolean>;
  updatedAt: string | null;
  updatedBy: { id: string; name: string } | null;
}

// ── Taklif §2: kampaniyalar ──

export const CAMPAIGN_STATUSES = ['SCHEDULED', 'SENDING', 'SENT', 'CANCELLED', 'FAILED'] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

export const SEGMENT_SOURCES = ['SAME_PRODUCT', 'CATEGORY'] as const;
export type SegmentSource = (typeof SEGMENT_SOURCES)[number];

export interface RepeatCampaignSegment {
  source: SegmentSource;
  categoryId?: string;
  deliveredFrom?: string;
  deliveredTo?: string;
  idleDays?: number;
}

export interface RepeatCampaignInput {
  productId: string;
  segment: RepeatCampaignSegment;
  channels: RepeatChannel[];
  offerTtlHours: number;
  sendAt?: string | null;
}

export interface RepeatCampaignCreateInput extends RepeatCampaignInput {
  name: string;
  previewToken: string;
}

export interface RepeatOffer {
  regularPrice: number;
  offerPrice: number;
  sharePercent: number;
  share: number;
}

export interface RepeatCampaignPreview {
  candidates: number;
  recipients: number;
  excluded: { noConsent: number; revoked: number; noChannel: number };
  byChannel: Record<RepeatChannel, number>;
  offer: RepeatOffer | null;
  smsText: string;
  sendAt: string;
  previewToken: string;
}

export interface RepeatCampaignResults {
  candidates: number;
  recipients: number;
  excludedNoConsent: number;
  sent: number;
  failed: number;
  unsubscribed: number;
  opened: number;
  ordered: number;
  confirmed: number;
  delivered: number;
  revenue: number;
  shareTotal: number;
}

export interface RepeatCampaign {
  id: string;
  name: string;
  status: CampaignStatus;
  product: { id: string; name: string };
  segment: RepeatCampaignSegment;
  channels: RepeatChannel[];
  offerTtlHours: number;
  offer: RepeatOffer;
  sendAt: string;
  createdAt: string;
  createdBy: { id: string; name: string } | null;
  startedAt: string | null;
  finishedAt: string | null;
  cancelledAt: string | null;
  lastError: string | null;
  results: RepeatCampaignResults;
}

export interface RepeatCampaignsPage {
  items: RepeatCampaign[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts: Record<CampaignStatus, number>;
}

export interface RepeatCampaignsQuery {
  status?: CampaignStatus;
  page: number;
  limit: number;
}

/** Kampaniya oynasidagi forma (matn ko'rinishida; bo'sh — shart yo'q). */
export interface CampaignForm {
  name: string;
  productId: string;
  source: SegmentSource;
  categoryId: string;
  deliveredFrom: string;
  deliveredTo: string;
  idleDays: string;
  channels: RepeatChannel[];
  offerTtlHours: string;
  /** `now` — hozir (oynadan tashqarida server keyingi 09:00 ga suradi), `later` — sana va vaqt. */
  when: 'now' | 'later';
  sendDay: string;
  sendTime: string;
}
