import type { AwaitingDay, RemittanceDay, RemittanceItem } from '../../financeReconciliation/model/reconciliationTypes';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { addDays, tashkentDate } from '../../../shared/lib/tashkentTime';
import type { ElchiBalance, ElchiParcel } from '../model/accountTypes';

/** Yakunlanganidan beri Toshkent kalendar kuni (0 — bugun). */
export function ageDays(finishedAt: string, today: string): number {
  const day = tashkentDate(Date.parse(finishedAt));
  return Math.max(0, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000));
}

/**
 * ELCHI hisobi qatorlari (backend `balance.lines`, ushlab turilgan): yashirin yetkazish va rad to'lovlari — buyurtmalar
 * soni va summasi; «har buyurtmaga» — yashirin yetkazish summasi / buyurtmalar (bir xil bo'lsa).
 */
export function elchiAccountLines(balance: ElchiBalance): { hidden: { orders: number; amount: number }; refusal: { orders: number; amount: number }; perOrder: number | null } {
  const held = (kind: string) => balance.lines.filter((line) => line.lineKind === kind && line.state === 'HOLD')
    .reduce((total, line) => ({ orders: total.orders + line.orders, amount: total.amount + line.amount }), { orders: 0, amount: 0 });
  const hidden = held('HIDDEN_DELIVERY');
  const refusal = held('REFUSAL_FEE');
  const perOrder = hidden.orders && hidden.amount % hidden.orders === 0 ? hidden.amount / hidden.orders : null;
  return { hidden, refusal, perOrder };
}

/** Oxirgi kelgan o'tkazma (vaqti bor kun), yangisi birinchi. */
export function lastTransfer(days: readonly RemittanceDay[]): RemittanceDay | null {
  return [...days].filter((day) => day.transferAt).sort((a, b) => b.day.localeCompare(a.day))[0] ?? null;
}

/** Ochiq sverka farqi (kunlar bo'yicha). */
export function openDiff(days: readonly RemittanceDay[]): { amount: number; days: RemittanceDay[] } {
  const open = days.filter((day) => day.diffCount > 0).sort((a, b) => b.day.localeCompare(a.day));
  return { amount: open.reduce((total, day) => total + day.openDiff, 0), days: open };
}

/** Bugungi o'tkazma: bugun kelishi kutilayotgan kun (kecha yakunlanganlar) yoki bugun kelgan o'tkazma. */
export function todayTransfer(days: readonly RemittanceDay[], awaiting: readonly AwaitingDay[], today: string):
  | { kind: 'awaiting'; data: AwaitingDay }
  | { kind: 'arrived'; data: RemittanceDay }
  | null {
  const arrived = days.find((day) => day.day === today && day.transferAt);
  if (arrived) return { kind: 'arrived', data: arrived };
  const waiting = awaiting.find((day) => day.day === today);
  return waiting ? { kind: 'awaiting', data: waiting } : null;
}

/** O'tkazmasi kelmagan o'tgan kun (`missed`) — eng yangisi. */
export function missedDay(awaiting: readonly AwaitingDay[]): AwaitingDay | null {
  return [...awaiting].filter((day) => day.missed).sort((a, b) => b.day.localeCompare(a.day))[0] ?? null;
}

/** Joriy oy (`YYYY-MM`) va kecha — «Oylik akt-sverka» va namuna uchun. */
export function monthOf(day: string): string {
  return day.slice(0, 7);
}

export const yesterdayOf = (today: string) => addDays(today, -1);

/** Kechikkan posilka ogohlantirishi uchun: buyurtma va qolgan summa. */
export interface LateParcel {
  orderNumber: string;
  remaining: number;
  partial: boolean;
  days: number;
}

/** FE-19 kechikkan qatori → ogohlantirish qatori (qisman o'tkazmada — qoldig'i). */
export function lateFromItem(item: RemittanceItem): LateParcel {
  const expected = item.expectedAmount ?? 0;
  const paid = item.marketPaidAmount ?? 0;
  return { orderNumber: item.orderNumber ?? leadNumber(item.orderId), remaining: expected - paid, partial: paid > 0, days: item.lateDays ?? 0 };
}

export function lateFromParcel(parcel: ElchiParcel): LateParcel {
  return { orderNumber: parcel.orderNumber ?? leadNumber(parcel.orderId), remaining: parcel.remaining, partial: parcel.paidAmount > 0, days: parcel.lateDays ?? parcel.ageDays };
}
