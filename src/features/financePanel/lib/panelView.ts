import { addDays } from '../../../shared/lib/tashkentTime';
import { isOverdue } from '../../financeWithdrawals/lib/withdrawalView';
import type { Withdrawal } from '../../financeWithdrawals/model/withdrawalTypes';
import type { RemittanceDay } from '../../financeReconciliation/model/reconciliationTypes';
import type { AccountType, AccountTypeTotal } from '../../financeAccounts/model/accountTypes';
import type { CashFlowRow, CashFlowTotals, FinancePanel, PanelRange } from '../model/panelTypes';

/**
 * Moliya paneli ko'rinishi (FE-82) — sof funksiyalar. Hamma son serverdan: brauzer faqat server bergan kun qatorlarini
 * davr kunlariga joylaydi va jamlaydi (qatorlarni sahifalab yig'maydi).
 */

/** Davrdagi har kun (ikkala uchi bilan), eskisidan yangisiga. */
export function periodDays(range: PanelRange): string[] {
  const days: string[] = [];
  for (let day = range.from; day <= range.to && days.length < 400; day = addDays(day, 1)) days.push(day);
  return days;
}

/** Grafik va jadvaldagi bitta kun: kirim, chiqim (taklif yo'q — null), sof oqim; `row` — tafsilot (taklif qatori). */
export interface FlowDay {
  day: string;
  inflow: number;
  outflow: number | null;
  net: number | null;
  /** Elchi o'tkazmasi shu kunda (bo'lsa — vaqti va posilkalar soni; real `elchi-account.transfers`). */
  transfer: { at: string | null; orders: number } | null;
  row: CashFlowRow | null;
}

export interface CashFlowView {
  /** `panel` — taklif API dan (kirim va chiqim); `elchi` — taklif yo'q, faqat Elchi o'tkazmalari (real). */
  source: 'panel' | 'elchi';
  /** Ma'lumot qaysi davrniki (server javobidagi `from`/`to`): davr almashganda yangi javob kelguncha eskisi ko'rinadi. */
  range: PanelRange;
  days: FlowDay[];
  inflow: number;
  outflow: number | null;
  net: number | null;
  /** Server jami turlar bo'yicha (faqat taklif javobida). */
  totals: CashFlowTotals | null;
}

export const inflowOf = (row: Pick<CashFlowRow, 'inflow'>) => row.inflow.elchi + row.inflow.other;
export const outflowOf = (row: Pick<CashFlowRow, 'outflow'>) => row.outflow.affiliatePayouts + row.outflow.wholesalerPayouts + row.outflow.other;

/**
 * Elchi o'tkazmasi (kirim) kun bo'yicha — real `elchi-account.transfers.days` (= `reconciliation/days`): o'tkazma
 * kelgan kunda (`transferAt` bor) — `elchiTotal` (o'tkazma − Elchi ushlagan rad to'lovi); o'tkazmasiz kun — 0.
 */
export const elchiInflow = (day: Pick<RemittanceDay, 'transferAt' | 'elchiTotal'>) => (day.transferAt ? day.elchiTotal : 0);

/**
 * Kunlik pul oqimi: taklif javobi bo'lsa — uning qatorlari (kirim va chiqim); yo'q bo'lsa (404) — real Elchi
 * o'tkazmalari kirim sifatida, chiqim — null («server hali bermaydi»).
 */
export function cashFlowView(range: PanelRange, panel: FinancePanel | null, transfers: readonly RemittanceDay[]): CashFlowView {
  const byTransfer = new Map(transfers.map((day) => [day.day, day]));
  const transferOf = (day: string) => {
    const found = byTransfer.get(day);
    return found?.transferAt ? { at: found.transferAt, orders: found.orders } : null;
  };
  if (panel) {
    const rows = new Map(panel.cashFlow.rows.map((row) => [row.day, row]));
    const days = periodDays(range).map((day): FlowDay => {
      const row = rows.get(day) ?? null;
      const inflow = row ? inflowOf(row) : 0;
      const outflow = row ? outflowOf(row) : 0;
      return { day, inflow, outflow, net: row ? row.net : 0, transfer: transferOf(day), row };
    });
    const totals = panel.cashFlow.totals;
    return { source: 'panel', range, days, inflow: inflowOf(totals), outflow: outflowOf(totals), net: totals.net, totals };
  }
  const days = periodDays(range).map((day): FlowDay => {
    const found = byTransfer.get(day);
    return { day, inflow: found ? elchiInflow(found) : 0, outflow: null, net: null, transfer: transferOf(day), row: null };
  });
  return { source: 'elchi', range, days, inflow: days.reduce((total, day) => total + day.inflow, 0), outflow: null, net: null, totals: null };
}

/** Davrdagi Elchi o'tkazmalari: kunlar soni, jami (`elchiTotal`) va oxirgisi. */
export function transfersSummary(transfers: readonly RemittanceDay[]): { count: number; amount: number; last: RemittanceDay | null } {
  const arrived = transfers.filter((day) => day.transferAt).sort((a, b) => b.day.localeCompare(a.day));
  return { count: arrived.length, amount: arrived.reduce((total, day) => total + day.elchiTotal, 0), last: arrived[0] ?? null };
}

/** Qoldiq kartalari tartibi (ELCHI — Elchi blokida, COD kliring — texnik hisob, ko'rsatilmaydi). */
export const BALANCE_TYPES: readonly AccountType[] = ['AFFILIATE', 'WHOLESALER', 'PLATFORM_SERVICE', 'CALL_CENTER', 'TAX'];

export function balanceCards(types: readonly AccountTypeTotal[]): AccountTypeTotal[] {
  return BALANCE_TYPES.map((type) => types.find((item) => item.type === type)).filter((item): item is AccountTypeTotal => Boolean(item));
}

/** Ochiq pul yechish so'rovlari: soni, summasi, kartaga boradigani, 24 soatdan oshgani va eng eskisi. */
export function openWithdrawalsSummary(items: readonly Withdrawal[], now: number): { count: number; amount: number; net: number; overdue: number; oldest: string | null } {
  const oldest = items.map((item) => item.createdAt).sort()[0] ?? null;
  return {
    count: items.length,
    amount: items.reduce((total, item) => total + item.amount, 0),
    net: items.reduce((total, item) => total + item.netAmount, 0),
    overdue: items.filter((item) => isOverdue(item, now)).length,
    oldest,
  };
}

/** Pul yechish muddati maqsadi (MOL-5, TZ 9): so'rovdan to'lovgacha ≤ 24 soat. */
export const WITHDRAWAL_TARGET_HOURS = 24;
