/**
 * Operator bonuslari oylik hisoboti (FE-44, BE-51, 14-qoida; EQ-14 — upsell bonusi). Backend be908a7 da faqat
 * sozlama (`GET /admin/operator-bonus`) va operatorning o'z statistikasi (`GET /operator/stats`) bor — hisobot, qatorlar
 * va vedomost taklif: docs/api-taklif/fe-44-moliya-bonus-cheklar.md §1–§3. Maydon nomlari `OperatorStatsDto` bilan bir
 * xil: `upsellBonus`, `upsellBonusCount`, `upsellBonusCancelled` — bir operator va bir oy uchun statistika bilan teng.
 */

/** Toshkent oyi: `2026-12`. */
export type MonthKey = string;

export interface OperatorBonusRow {
  operatorId: string;
  operatorName: string;
  /** Shu oyda tasdiqlagan buyurtmalari (`confirmed_at` oy ichida). */
  confirmed: number;
  /** Ulardan mijoz olgani (`delivered_at` bor). */
  delivered: number;
  /** Mijoz olmagani (rad, yetkazilmagan). */
  refused: number;
  /** Hali yakunlanmagan: `confirmed − delivered − refused`. */
  pending: number;
  /** Sotilish %: `delivered / (delivered + refused)`; maxraj 0 — null. */
  saleRate: number | null;
  /** Sotuv bonusi (14-qoida) — qoidasi tasdiqlanmagan; backendda yo'q → null (jamiga kirmaydi). */
  salesBonus: number | null;
  /** Shu oyda yozilgan upsell bonuslari (so'm) va soni. */
  upsellBonusEarned: number;
  upsellBonusEarnedCount: number;
  /** Shu oyda qaytarish sababli bekor qilinganlari (so'm) — `OperatorStatsDto.upsellBonusCancelled` bilan bir xil. */
  upsellBonusCancelled: number;
  upsellBonusCancelledCount: number;
  /** `upsellBonusEarned − upsellBonusCancelled` — `OperatorStatsDto.upsellBonus` bilan bir xil (manfiy bo'lishi mumkin). */
  upsellBonus: number;
  /** `upsellBonusEarnedCount − upsellBonusCancelledCount` — `OperatorStatsDto.upsellBonusCount`. */
  upsellBonusCount: number;
  /** Ish haqiga: `(salesBonus ?? 0) + upsellBonus`. */
  total: number;
}

export interface OperatorBonusReport {
  month: MonthKey;
  /** Davr: oyning 1-kuni … oxirgi kuni (oy yopilmagan bo'lsa — bugun). */
  from: string;
  to: string;
  /** Oy yopilgan — ish haqi tizimiga topshiriladi; ochiq oy — oraliq kesim. */
  closed: boolean;
  generatedAt: string;
  items: OperatorBonusRow[];
}

/** Hisobot holati: taklif endpointi 404/403 bersa — `available: false` (soxta qator yo'q). */
export type ReportResult = { available: true; report: OperatorBonusReport } | { available: false; status: number };

export interface OperatorBonusLine {
  id: string;
  kind: string;
  leadId: string;
  orderId: string | null;
  /** «L-1155» */
  orderNumber: string | null;
  productId: string;
  productName: string | null;
  amount: number;
  earnedAt: string;
  cancelledAt: string | null;
  /** Shu oyda yozilgan / bekor qilingan — hisobotdagi qatorga qanday ta'sir qilgani. */
  earnedInPeriod: boolean;
  cancelledInPeriod: boolean;
}

export type LinesResult = { available: true; items: OperatorBonusLine[] } | { available: false; status: number };
