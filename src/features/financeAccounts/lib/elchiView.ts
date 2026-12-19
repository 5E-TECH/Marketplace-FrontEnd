import { itemExpected } from '../../financeReconciliation/lib/reconView';
import type { AwaitingDay, RemittanceDay, RemittanceItem } from '../../financeReconciliation/model/reconciliationTypes';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { addDays, tashkentDate } from '../../../shared/lib/tashkentTime';
import type { ElchiAccount, ElchiParcel, ElchiParcelsPage, ElchiParcelsQuery, ParcelTab } from '../model/accountTypes';

/** Yakunlanganidan beri Toshkent kalendar kuni (0 — bugun). */
export function ageDays(finishedAt: string, today: string): number {
  const day = tashkentDate(Date.parse(finishedAt));
  return Math.max(0, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000));
}

/**
 * Haqiqiy FE-19 `…/reconciliation/awaiting/items` qatori → Elchi'dagi posilka. Tizim hisobi (`system*`) — Elchi
 * xabari hali yo'q. Kechikkan (`lateDays`) — «Kechikkan», aks holda «Kutilmoqda».
 */
export function parcelFromAwaiting(item: RemittanceItem, today: string): ElchiParcel | null {
  if (!item.finishedAt) return null;
  const refusalFee = item.systemRefusalFee ?? item.refusalFee ?? 0;
  const kind: ElchiParcel['kind'] = item.kind ?? (refusalFee > 0 ? 'REFUSED' : 'DELIVERED');
  // Backend: rad etilgan qatorda `expectedAmount` — ushlanadigan rad to'lovi (musbat); kutiladi = −shu (FE-19 itemExpected).
  const served = itemExpected({ ...item, kind });
  // Fakt hali yo'q (`null`) — «—» bo'lib qoladi, «0» emas (FE-19 QA: kutilayotgan kunda fakt yo'q).
  const collected = kind === 'REFUSED' ? 0 : item.systemCollected ?? item.collectedFromCustomer ?? null;
  const elchiFee = kind === 'REFUSED' ? 0 : item.systemElchiFee ?? item.elchiFee ?? null;
  return {
    orderId: item.orderId,
    orderNumber: item.orderNumber ?? leadNumber(item.orderId),
    productName: item.productName ?? null,
    deliveryPoint: item.deliveryMode ?? null,
    kind,
    finishedAt: item.finishedAt,
    ageDays: ageDays(item.finishedAt, today),
    collected,
    elchiFee,
    refusalFee: kind === 'REFUSED' ? refusalFee : 0,
    expected: served ?? (collected ?? 0) - (elchiFee ?? 0) - (kind === 'REFUSED' ? refusalFee : 0),
    paid: null,
    state: item.lateDays ? 'LATE' : 'PENDING',
  };
}

const matchesTab = (row: ElchiParcel, tab: ParcelTab) => tab === 'ALL' || (tab === 'LATE' ? row.state === 'LATE' : row.kind === tab);

/**
 * Taklif ro'yxati yo'q bo'lsa — haqiqiy kutilayotgan posilkalardan sahifa: tab, mahsulot (nomi bo'yicha), yakunlangan
 * kun va buyurtma/trek qidiruvi; eskisi tepada (Elchi o'tkazmani shu tartibda taqsimlaydi).
 */
export function parcelsPage(rows: readonly ElchiParcel[], query: ElchiParcelsQuery): ElchiParcelsPage {
  const search = (query.search ?? '').trim().toUpperCase();
  const base = rows
    .filter((row) => !query.productId || row.productName === query.productId)
    .filter((row) => !query.finishedOn || tashkentDate(Date.parse(row.finishedAt)) === query.finishedOn)
    .filter((row) => !search || row.orderNumber.toUpperCase().includes(search) || row.orderId.toUpperCase() === search)
    .sort((a, b) => a.finishedAt.localeCompare(b.finishedAt));
  const list = base.filter((row) => matchesTab(row, query.tab));
  const start = (query.page - 1) * query.limit;
  const names = [...new Set(rows.map((row) => row.productName).filter((name): name is string => Boolean(name)))].sort();
  return {
    items: list.slice(start, start + query.limit),
    total: list.length,
    page: query.page,
    limit: query.limit,
    totalPages: Math.max(1, Math.ceil(list.length / query.limit)),
    counts: {
      ALL: base.length,
      DELIVERED: base.filter((row) => matchesTab(row, 'DELIVERED')).length,
      REFUSED: base.filter((row) => matchesTab(row, 'REFUSED')).length,
      LATE: base.filter((row) => matchesTab(row, 'LATE')).length,
    },
    products: names.map((name) => ({ id: name, name })),
  };
}

/**
 * «Elchi’da turgan pul» haqiqiy ma'lumotdan: kutilayotgan kunlar (FE-19 `awaiting`) va ochiq qisman o'tkazma qoldig'i
 * (`partialRemaining`). Bugun yakunlanganlar backend javobida yo'q (`day ≤ bugun`) — `todayMissing`.
 */
export function derivedAtElchi(awaiting: readonly AwaitingDay[], days: readonly RemittanceDay[]): ElchiAccount['atElchi'] & { partial: number } {
  const sum = (key: 'orders' | 'delivered' | 'refused' | 'refusalFee' | 'expectedTotal') => awaiting.reduce((total, day) => total + day[key], 0);
  const partial = days.reduce((total, day) => total + (day.partialRemaining ?? 0), 0);
  return {
    amount: sum('expectedTotal') + partial,
    parcels: sum('orders'),
    delivered: sum('delivered'),
    refused: sum('refused'),
    collected: awaiting.reduce((total, day) => total + (day.collected ?? 0), 0),
    elchiFee: awaiting.reduce((total, day) => total + (day.elchiFee ?? 0), 0),
    refusalFee: sum('refusalFee'),
    partial,
  };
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
  return { orderNumber: parcel.orderNumber, remaining: parcel.expected - (parcel.paid ?? 0), partial: (parcel.paid ?? 0) > 0, days: parcel.ageDays };
}
