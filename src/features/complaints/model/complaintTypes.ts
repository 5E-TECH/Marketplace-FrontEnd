import type { components } from '../../../generated/api-types';

type Schemas = components['schemas'];

/**
 * Mijoz shikoyatlari (FE-47; backend BE-67 `/admin/complaints`): operator lid kartasidan yozadi, admin ro'yxatda ko'rib
 * chiqadi va izoh bilan yopadi, chora — firibgarlik markazi orqali. Mijoz raqami har javobda niqoblangan (`****4567`).
 * Backend hozir bermaydigan narsalar — docs/api-taklif/fe-47-shikoyatlar.md.
 */
export type Complaint = Schemas['ComplaintDto'];
export type ComplaintPage = Schemas['ComplaintPageDto'];
export type ComplaintStatus = Complaint['status'];
export type ComplaintSource = Complaint['source'];
export type ComplaintMeasure = Complaint['measures'][number];
export type CreateComplaintBody = Schemas['CreateComplaintDto'];
export type CloseComplaintBody = Schemas['CloseComplaintDto'];

export const COMPLAINT_STATUSES = ['NEW', 'IN_REVIEW', 'CLOSED'] as const satisfies readonly ComplaintStatus[];
export const COMPLAINT_MEASURES = ['REMOVE_CREATIVE', 'MISLEADING_AD', 'BLOCK_AFFILIATE'] as const satisfies readonly ComplaintMeasure[];

/** Ro'yxat tablari: uch holat va «Hammasi» (backend — `status` parametrsiz). */
export type ComplaintTab = ComplaintStatus | 'ALL';
export const COMPLAINT_TABS: readonly ComplaintTab[] = ['NEW', 'IN_REVIEW', 'CLOSED', 'ALL'];

/** `GET /admin/complaints` filtrlari (backend `ComplaintQueryDto`): limit ≤ 100, sana — Toshkent kuni YYYY-MM-DD. */
export interface ComplaintQuery {
  status?: ComplaintStatus;
  affiliateId?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

/** Backend chegaralari (`COMPLAINT_LIMITS`): shikoyat matni 2000, yopish izohi 1000 belgi. */
export const COMPLAINT_LIMITS = { text: 2000, comment: 1000 } as const;

/**
 * Oynadagi «Nima haqida» (operator-shikoyat): backendda alohida maydon yo'q — tanlangan sabab shikoyat matnining birinchi
 * qatoriga yoziladi (taklif: `reason` maydoni).
 */
export const COMPLAINT_REASONS = ['FAKE_DISCOUNT', 'CURE_PROMISE', 'PRICE_DELIVERY', 'PREVIOUS_ORDER', 'OTHER'] as const;
export type ComplaintReason = (typeof COMPLAINT_REASONS)[number];

/** «Reklamani qayerda ko'rgan» (ixtiyoriy) — matnning ikkinchi qatori. */
export const AD_CHANNELS = ['INSTAGRAM', 'TELEGRAM', 'FACEBOOK', 'TIKTOK', 'YOUTUBE', 'OTHER'] as const;
export type AdChannel = (typeof AD_CHANNELS)[number];

/** Admin yozganda manba (backend: admin — `source`, sukut SUPERVISOR; operator va nazoratchi tanlamaydi). */
export const ADMIN_SOURCES = ['SUPERVISOR', 'SITE_FORM'] as const satisfies readonly ComplaintSource[];

/** Shikoyat oynasi qoralamasi. */
export interface ComplaintDraft {
  reason: ComplaintReason | null;
  channel: AdChannel | '';
  words: string;
  /** Faqat admin oynasida. */
  source?: (typeof ADMIN_SOURCES)[number];
  /** Faqat admin oynasida: lid mahsulotining kreativi (ixtiyoriy). */
  creativeId?: string;
}

/** Yopish oynasi qoralamasi: chora(lar) YOKI ongli «Chorasiz yopish» — birortasi tanlanmasa yopilmaydi. */
export interface CloseDraft {
  measures: ComplaintMeasure[];
  noMeasure: boolean;
  comment: string;
}
