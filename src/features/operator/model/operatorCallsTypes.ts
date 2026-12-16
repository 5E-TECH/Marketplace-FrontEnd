import type { CallRecord, CallResult } from '../../supervisor/model/supervisorTypes';
import type { LeadRejectReason } from './operatorTypes';

/**
 * «Mening qo‘ng‘iroqlarim» (operator-qongiroqlarim, №105): BE-15 `GET /operator/calls` — faqat o'z qo'ng'iroqlari
 * (TEL-7). Tablar: «Hammasi», «Suhbat bo‘lgan», «Javobsiz» (`recording=NONE` — suhbat bo'lmagan).
 */
export const OPERATOR_CALL_TABS = ['all', 'talked', 'missed'] as const;
export type OperatorCallTab = (typeof OPERATOR_CALL_TABS)[number];

export interface OperatorCallsQuery {
  tab: OperatorCallTab;
  /** Toshkent kunlari, YYYY-MM-DD (ikkala uchi ham kiradi). */
  from: string;
  to: string;
  /** Taklif: natija guruhi, mahsulot va qidiruv (lid raqami yoki mijoz ismi). */
  result?: CallResult;
  productId?: string;
  search?: string;
  page: number;
  limit: number;
}

/**
 * Qator: qo'ng'iroq (BE-15 `LeadCallDto` + FE-11 taklif maydonlari) va urinish tafsiloti. Taklif maydonlari
 * kelmasa — shu davrdagi `GET /operator/attempts` dan (urinish `call.id` si bo'yicha) to'ldiriladi.
 */
export type OperatorCallRow = CallRecord & {
  productId?: string | null;
  rejectReason?: LeadRejectReason | null;
  nextAttemptAt?: string | null;
  comment?: string | null;
};

/** Taklif (`facets.products`): «Mahsulot» filtri variantlari — shu davrda qo'ng'iroq qilingan mahsulotlar. */
export interface OperatorCallProduct {
  id: string;
  name: string;
}

export interface OperatorCallsPage {
  items: OperatorCallRow[];
  total: number;
  page: number;
  limit: number;
  /** Yozuvsiz qo'ng'iroqlar (TEL-3, hisobotda xato). */
  missingRecordings: number;
  products: OperatorCallProduct[] | null;
  /** Taklif parametrlari backendda yo'q — filtr qo'llanmadi (ro'yxat bo'sh, izoh chiqadi). */
  dropped: string[];
  /**
   * «Suhbat bo‘lgan» taklif parametrisiz: shu davrning oxirgi 100 ta qo'ng'irog'idan ajratildi — davrda bundan ko'p
   * bo'lsa ro'yxat to'liq emas.
   */
  truncated: boolean;
}
