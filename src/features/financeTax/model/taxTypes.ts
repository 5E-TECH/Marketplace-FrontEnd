import type { SelfEmployedStatus } from '../../selfEmployedReview/model/selfEmployedTypes';

/**
 * «Soliq hisobotlari» (FE-43, MOL-8, TZ 8): platforma soliq agenti — har pul yechishda sotuvchidan 1% ushlab qoladi
 * va har JShShIR bo'yicha oylik hisobot beradi. Reestr hozir real ma'lumotdan yig'iladi: to'langan pul yechish
 * so'rovlari (`GET /admin/finance/withdrawals?status=PAID`, BE-23/BE-32) + JShShIR arizalari
 * (`GET /admin/finance/self-employed`). Server reestri, XLSX fayli va sotuvchi ma'lumotnomasi — taklif
 * (docs/api-taklif/fe-43-soliq-hisobotlari.md).
 */

/** `YYYY-MM` — Toshkent oyi. */
export type MonthKey = string;

/** Reestr qatori: bitta sotuvchi — oy ichida to'langan (`paidAt` Toshkent oyida) so'rovlari jami. */
export interface TaxRegistryRow {
  affiliateId: string;
  /** F.I.Sh. — JShShIR arizasidagi (yuborilgandagi) ism; ariza yo'q — `null` («Sotuvchi #42»). */
  fullName: string | null;
  /** Sotuvchining amaldagi arizasi: «Ko‘rsatish» (to'liq JShShIR, audit) shu ariza bilan; ariza yo'q — `null`. */
  applicationId: string | null;
  pinflLast4: string | null;
  /** Arizaning hozirgi holati (to'lovdan keyin bekor qilingan bo'lishi mumkin). */
  selfEmployedStatus: SelfEmployedStatus | null;
  /**
   * Ariza shu oydagi birinchi to'lovdan keyin yuborilgan: to'lov paytidagi JShShIR boshqa bo'lishi mumkin — soliq
   * ro'yxatida tekshiriladi (server to'lov paytidagi JShShIR ni saqlamaydi).
   */
  applicationAfterPayout: boolean;
  /** To'langan so'rovlar soni. */
  payouts: number;
  /** So'ralgan (yalpi) summa — soliq shundan ushlanadi, so'm. */
  gross: number;
  /** Ushlangan 1% soliq (server `taxAmount` lari yig'indisi), so'm. */
  tax: number;
  /** Kartaga o'tkazilgan (`netAmount`), so'm. */
  net: number;
  firstPaidAt: string;
  lastPaidAt: string;
  withdrawalIds: string[];
}

export interface TaxRegistryTotals {
  sellers: number;
  payouts: number;
  gross: number;
  tax: number;
  net: number;
}

export interface TaxRegistry {
  month: MonthKey;
  /** Oy chegaralari (Toshkent kuni, ikkalasi ham kiradi). */
  from: string;
  to: string;
  rows: TaxRegistryRow[];
  totals: TaxRegistryTotals;
}

/** Sotuvchi ma'lumotnomasi davri: oy (`2026-12`) yoki yil (`2026`). */
export type StatementPeriod = string;

/** Server fayli: saqlandi yoki server hali bermaydi (404). */
export type FileResult = { saved: true; fileName: string } | { saved: false; status: number };
