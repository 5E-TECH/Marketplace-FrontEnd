/**
 * «Moliya paneli» (FE-82; dizayn sahifalar ro'yxati №230 `moliya-panel`, TZ 6.8 MOL-9): kunlik pul oqimi, qoldiqlar,
 * Elchi bilan hisob, sverka farqi va pul yechish muddati — real vaqtda.
 *
 * Mavjud backend API lardan (real): qoldiqlar — `GET /admin/finance/accounts` (BE-62), Elchi bloki va Elchi
 * o'tkazmalari — `GET /admin/finance/elchi-account?from&to` (BE-62, kunlar `reconciliation/days` bilan bir xil),
 * ochiq pul yechish so'rovlari — `GET /admin/finance/withdrawals` (BE-32).
 * Backendda yo'q (taklif, docs/api-taklif/fe-82-moliya-paneli.md): `GET /admin/finance/panel?from&to` — kunlik pul
 * oqimi (kirim va chiqim turlari bo'yicha) va davrdagi to'langan yechishlar, median muddat (BE-46
 * `finance.metrics.platform` dagi `withdrawalMedianHours`). Shu yo'l 404 bo'lsa — `MISSING`, blok «server hali bermaydi».
 */

/** Kunlik kirim (so'm): Elchi o'tkazmasi va boshqa kirim (onlayn to'lovlar — keyingi bosqich). */
export interface CashInflow {
  elchi: number;
  other: number;
}

/** Kunlik chiqim (so'm): sotuvchilarga (kartaga o'tgani), optoviklarga, boshqa (operator bonusi, qaytarish…). */
export interface CashOutflow {
  affiliatePayouts: number;
  wholesalerPayouts: number;
  other: number;
}

/** Taklif `CashFlowRowDto`: davrning har kuni (bo'sh kun ham — nollar bilan), eskisi birinchi. */
export interface CashFlowRow {
  day: string;
  inflow: CashInflow;
  outflow: CashOutflow;
  /** Kirim jami − chiqim jami. */
  net: number;
}

export interface CashFlowTotals {
  inflow: CashInflow;
  outflow: CashOutflow;
  net: number;
}

/** Taklif `PanelWithdrawalsDto`: davrda to'langan (`paidAt` davr ichida) so'rovlar. */
export interface PanelWithdrawals {
  paidCount: number;
  /** Σ so'ralgan summa. */
  paidAmount: number;
  /** Σ kartaga o'tgani (1% soliqsiz). */
  paidNet: number;
  /** So'rovdan to'lovgacha, median, soat (BE-46 `withdrawalMedianHours`); to'langani yo'q — null. */
  medianHours: number | null;
}

/** Taklif `FinancePanelDto` — `GET /admin/finance/panel?from&to`. */
export interface FinancePanel {
  generatedAt: string;
  from: string;
  to: string;
  cashFlow: { rows: CashFlowRow[]; totals: CashFlowTotals };
  withdrawals: PanelWithdrawals;
}

export interface PanelRange {
  from: string;
  to: string;
}
