import { CircleCheck, CircleDot, CircleX, Clock, type LucideIcon } from 'lucide-react';
import { addDays } from '../../../shared/lib/tashkentTime';
import type { BadgeTone } from '../../../shared/ui/Badge/Badge';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import type { CabinetMoney, StockRow } from '../model/cabinetTypes';
import type { MoneyState } from '../model/paymentTypes';

/**
 * «Pul holati» (optovik-tolovlar, OPT-3): panel summalari moliya hisobidan (`GET /wholesaler/dashboard` → `money`,
 * BE-30 `WholesalerBalanceService`) — sahifa o'zi hisoblamaydi, faqat jamlaydi va tekshiradi.
 */

/** Pilot boshidan yozilgan: ushlab turilgan + to'lanadigan + to'langan (teskari yozuvlar ayrilgan). */
export const writtenTotal = (money: CabinetMoney) => money.held + money.payable + money.paid;

export interface FormulaPart {
  quantity: number;
  price: number;
}

/**
 * «141 × 140 000 + 46 × 60 000 = 22 500 000»: sotilgan dona (panel `stock[].sold`) × bazaviy narx. Narx bir xil
 * mahsulotlar birlashadi. Narx o'zgargan bo'lsa (yig'indi yozilganga teng emas) yoki narx noma'lum — formula
 * ko'rsatilmaydi: noto'g'ri tenglik chiqmasin.
 */
export function salesFormula(rows: readonly Pick<StockRow, 'productId' | 'sold'>[], prices: ReadonlyMap<string, number | null>, written: number): FormulaPart[] | null {
  const byPrice = new Map<number, number>();
  for (const row of rows) {
    if (row.sold <= 0) continue;
    const price = prices.get(row.productId);
    if (!price) return null;
    byPrice.set(price, (byPrice.get(price) ?? 0) + row.sold);
  }
  const parts = [...byPrice.entries()].map(([price, quantity]) => ({ quantity, price })).sort((a, b) => b.quantity * b.price - a.quantity * a.price);
  if (!parts.length) return null;
  return parts.reduce((sum, part) => sum + part.quantity * part.price, 0) === written ? parts : null;
}

export const formulaText = (parts: readonly FormulaPart[]) =>
  `${parts.map((part) => `${formatMoney(part.quantity)} × ${formatMoney(part.price)}`).join(' + ')} = ${formatMoney(parts.reduce((sum, part) => sum + part.quantity * part.price, 0))}`;

/** Ishorali summa: «+1 400 000», «−140 000» (U+2212). */
export const signedMoney = (value: number) => (value < 0 ? `−${formatMoney(-value)}` : `+${formatMoney(value)}`);
/** Ishorali son: «−1». */
export const signedCount = (value: number) => (value < 0 ? `−${formatMoney(-value)}` : formatMoney(value));

/** «Davr» filtri: pilot boshidan (bo'sh), bugun, oxirgi 7 va 30 kun — Toshkent kuni bilan. */
export const PERIOD_PRESETS = ['today', 'week', 'month'] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number];

export function periodRange(preset: PeriodPreset, today: string): { from: string; to: string } {
  if (preset === 'today') return { from: today, to: today };
  return { from: addDays(today, preset === 'week' ? -6 : -29), to: today };
}

export function presetOf(range: { from: string; to: string }, today: string): PeriodPreset | '' | 'custom' {
  if (!range.from && !range.to) return '';
  return PERIOD_PRESETS.find((preset) => {
    const value = periodRange(preset, today);
    return value.from === range.from && value.to === range.to;
  }) ?? 'custom';
}

/** Pul harakati holati belgisi (optovik-tolovlar jadvali): ushlab turilgan · to'lanadigan · teskari · to'langan. */
export const MONEY_BADGE: Record<MoneyState, { tone: BadgeTone; icon: LucideIcon }> = {
  HELD: { tone: 'warning', icon: Clock },
  PAYABLE: { tone: 'info', icon: CircleDot },
  REVERSED: { tone: 'danger', icon: CircleX },
  PAID: { tone: 'success', icon: CircleCheck },
};
