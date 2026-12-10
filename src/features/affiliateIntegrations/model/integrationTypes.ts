import type { components } from '../../../generated/api-types';

type Schemas = components['schemas'];

/**
 * «Postback va API» (FE-28; SOT-3, SOT-5, SOT-6): postback va Meta CAPI jurnali (BE-14, BE-31), lid API kalitlari (BE-43).
 * Asosiy maydonlar — backend DTO; `[taklif]` belgili maydonlar docs/api-taklif/fe-28-postback-api.md da, kelmasa
 * ekran ularsiz ishlaydi.
 */
export type JournalKind = 'postback' | 'capi';

/** Postback hodisasi (BE-14) + «Sinov» [taklif §1]. */
export type PostbackEvent = Schemas['AffiliatePostbackDto']['event'] | 'test';
export type CapiEvent = Schemas['AffiliateCapiDeliveryDto']['event'];
export type JournalEvent = PostbackEvent | CapiEvent;

/** Backend holati (`PENDING | SENT | FAILED`). */
export type DeliveryStatus = Schemas['AffiliatePostbackDto']['status'];
/**
 * Ekrandagi holat: «O‘tkazib yuborildi» — backend so'rovni yubormay yopgan qator (FAILED, urinish 0: hodisa paytida
 * sahifada postback manzili yo'q edi yoki sir ochilmadi). Alohida backend holati emas — shu ikki maydondan.
 */
export type DeliveryView = DeliveryStatus | 'SKIPPED';

/** Jurnal qatori: postback (BE-14) va Meta CAPI (BE-31) bitta shaklda — jadval ikkalasini bir xil chizadi. */
export interface JournalRow {
  kind: JournalKind;
  id: string;
  leadId: string | null;
  streamCode: string;
  event: JournalEvent;
  status: DeliveryStatus;
  attempts: number;
  responseCode: number | null;
  deliveredAt: string | null;
  nextAttemptAt: string | null;
  createdAt: string;
  /** Faqat CAPI: Meta xatosi («190: token yaroqsiz»). */
  lastError: string | null;
  /** Faqat CAPI Purchase: summa, so'm. */
  value: number | null;
}

/** Holatlar bo'yicha sonlar [taklif §5]: kelmasa sanoq qatori chiqmaydi. */
export interface JournalSummary {
  SENT: number;
  FAILED: number;
  PENDING: number;
}

export type JournalPeriod = 'today' | '7d' | '30d' | 'all';

export interface JournalQuery {
  kind: JournalKind;
  page: number;
  limit: number;
  streamId?: string;
  /** Taklif filtrlari (§5): backend bilmasa so'rov ularsiz qaytariladi. */
  event?: JournalEvent;
  status?: DeliveryView;
  period: JournalPeriod;
  /** Lid raqami («L-1284» → «1284»). */
  leadId?: string;
}

export interface JournalPage {
  items: JournalRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary: JournalSummary | null;
  /** Backend qo'llamagan taklif parametrlari (`withOptionalParams`). */
  dropped: string[];
}

/** Bitta urinish [taklif §2]. */
export interface DeliveryAttempt {
  number: number;
  at: string;
  responseCode: number | null;
  error: string | null;
}

/** Qator tafsiloti [taklif §2]: urinishlar, yuborilgan so'rov va treker (Meta) javobi. */
export interface DeliveryDetail {
  attempts: DeliveryAttempt[];
  request: { method: string; url: string; headers: Record<string, string>; body: string | null } | null;
  response: { status: number | null; body: string | null } | null;
}

/** «Sinov postback» natijasi [taklif §1]: jurnal qatori + so'rov manzili va treker javobi. */
export interface PostbackTestResult extends JournalRow {
  url: string | null;
  responseBody: string | null;
}

/** Lid API kaliti (BE-43). `name`, `last4`, cheklov sanog'i — [taklif §6]. */
export type ApiKey = Schemas['AffiliateApiKeyDto'] & {
  name?: string | null;
  last4?: string | null;
  /** Bugun 429 bilan rad etilgan so'rovlar soni va oxirgisi vaqti. */
  throttledToday?: number | null;
  lastThrottledAt?: string | null;
};

export type CreatedApiKey = ApiKey & { key: string };

/** Sahifa sozlamasi (BE-11 `AffiliateStreamDto`) + sir va token saqlangan sana [taklif §7]. */
export type IntegrationStream = Schemas['AffiliateStreamDto'] & {
  postbackSecretSetAt?: string | null;
  capiTokenSetAt?: string | null;
};
