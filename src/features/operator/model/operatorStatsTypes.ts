import type { OperatorStats } from '../api/operatorApi';

/**
 * «Statistikam» (operator-statistikam, №106; OPR-7). Backendda bor: BE-25/BE-45 `GET /operator/stats?from&to`
 * (urinishlar, tasdiq, foizlar, median, upsell, bonus). Taklif (docs/api-taklif/sahifa-qongiroqlar.md §2–3) —
 * kelmasa ekran ularsiz: lidlar, yaroqli lidlar, yetkazilgan / rad etilgan buyurtmalar, bekor qilingan bonuslar.
 */
export type OperatorStatsView = OperatorStats & {
  /** Davrda ishlangan lidlar (urinish bo'lgan). */
  leads?: number | null;
  /** Tasdiq foizi maxraji: ishlangan yaroqli lidlar (backend `worked`). */
  validLeads?: number | null;
  /** Shu davrda tasdiqlanganlardan: mijoz oldi / olmadi (sotilish foizi asosi). */
  delivered?: number | null;
  refused?: number | null;
  /** «Batafsil»: bekor qilingan (qaytarib olingan) bonuslar. */
  upsellBonusCancellations?: OperatorBonusCancellation[] | null;
  /**
   * Sotuv bonusi (14-qoida: buyurtmani tasdiqlagan operatorga) — «Bonus» katagi. Backendda hali yo'q (taklif,
   * docs/api-taklif/sahifa-qongiroqlar.md §3); kelmaguncha katakda «—». Upsell bonusi (`upsellBonus`) — Upsell katagida.
   */
  salesBonus?: number | null;
};

export interface OperatorBonusCancellation {
  orderId: string;
  confirmedAt: string | null;
  cancelledAt: string;
  /** `RETURNED` — mijoz olmadi (BE-45 TC6); `FAKE_CONFIRM` — soxta tasdiq (TZ 7, admin qarori). */
  reason: string;
  decidedBy: string | null;
  amount: number | null;
}

/** Taklif `GET /operator/stats/days` kuni (FE-21 `/supervisor/operators/{id}/stats` shakli). */
export interface OperatorStatsDay {
  date: string;
  /** Ish jadvali: false — «dam olish». Kelmasa — urinish bo'lmagan kun «qo‘ng‘iroq yo‘q». */
  workday?: boolean | null;
  attempts: number;
  confirmed: number;
  /** Yaroqli lidlar; zaxira yo'lida (kunma-kun `/operator/stats`) — `validLeads`, bo'lmasa null. */
  valid: number | null;
  approveRate: number | null;
  firstCallMedianMinutes: number | null;
  received: number | null;
  refused: number | null;
  /** Hali yakunlanmagan: tasdiqlangan − oldi − olmadi. */
  open: number | null;
  saleRate: number | null;
}

export interface OperatorStatsDays {
  days: OperatorStatsDay[];
  /** `days` taklif endpointi yo'q — kunlar `GET /operator/stats` dan bittadan yig'ildi (sanoqlar «—»). */
  fallback: boolean;
  /** Davr kunlar jadvali uchun juda uzun (> 31 kun) — jadval chiqmaydi. */
  tooLong: boolean;
}
