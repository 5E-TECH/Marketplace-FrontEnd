import { addDays, tashkentClock, tashkentDate, tashkentDay } from '../../../shared/lib/tashkentTime';
import type { BadgeTone } from '../../../shared/ui/Badge/Badge';
import type { CabinetProduct, ProductReturn, ProductSales } from '../model/cabinetTypes';
import type {
  OrderHistoryStep,
  OrderMoneyState,
  OrderTab,
  WholesalerOrderDetail,
  WholesalerOrderRow,
  WholesalerOrderStatus,
} from '../model/orderTypes';
import type { StockDefect } from '../model/stockTypes';

/**
 * Optovik «Buyurtmalar» (optovik-buyurtmalar) va «Qaytgan tovar va brak» (optovik-qaytganlar) ko'rinish qoidalari —
 * sof funksiyalar (unit testlar bilan). Sonlarni server beradi; bu yerda faqat jamlash va matn tanlanadi.
 */

// ── Holat tablari ──────────────────────────────────────────────────────────

/** Tab → holatlar (backend `ORDER_GROUPS` bilan bir xil: ombor, Elchi, yetkazilgan, qaytish, bekor). */
export const TAB_STATUSES: Record<Exclude<OrderTab, 'ALL'>, readonly WholesalerOrderStatus[]> = {
  WAREHOUSE: ['CONFIRMED', 'PICKING', 'PACKED'],
  TRANSIT: ['HANDED_TO_ELCHI', 'IN_TRANSIT'],
  DELIVERED: ['DELIVERED', 'REMITTED', 'SETTLED'],
  RETURN: ['RETURN_REQUESTED', 'REFUSED', 'RETURNING', 'RETURNED_GRADED'],
  CANCELLED: ['CANCELLED'],
};

export function tabOf(status: WholesalerOrderStatus): Exclude<OrderTab, 'ALL'> {
  return (Object.keys(TAB_STATUSES) as Exclude<OrderTab, 'ALL'>[]).find((tab) => TAB_STATUSES[tab].includes(status)) ?? 'WAREHOUSE';
}

// ── Davr ───────────────────────────────────────────────────────────────────

/** Backend davr chegarasi (`/sales`): 366 kungacha — uzun davr bo'laklarga bo'linadi. */
export const MAX_SALES_DAYS = 366;

/** `from`…`to` (ikkalasi ham kiradi) — 366 kunlik bo'laklar. */
export function periodChunks(from: string, to: string): { from: string; to: string }[] {
  if (!from || !to || from > to) return [];
  const chunks: { from: string; to: string }[] = [];
  let start = from;
  while (start <= to) {
    const end = addDays(start, MAX_SALES_DAYS - 1);
    chunks.push({ from: start, to: end < to ? end : to });
    start = addDays(end, 1);
  }
  return chunks;
}

/** «Pilot boshidan»: optovikning eng birinchi mahsuloti yaratilgan kun (Toshkent) — undan oldin buyurtma bo'lmaydi. */
export function pilotStart(products: readonly Pick<CabinetProduct, 'createdAt'>[], today: string): string {
  const days = products.map((product) => Date.parse(product.createdAt)).filter((time) => !Number.isNaN(time)).map((time) => tashkentDate(time));
  const first = days.sort()[0];
  return first && first <= today ? first : today;
}

// ── Sotuv (KPI va «Sotuv hisoboti») ────────────────────────────────────────

export interface FormulaPart {
  units: number;
  price: number;
}

export interface SalesSummary {
  orders: number;
  delivered: number;
  refused: number;
  /** Yetkazilgan ÷ (yetkazilgan + rad), foiz (butun); hal bo'lgan buyurtma yo'q — null. */
  saleRate: number | null;
  warehouse: number;
  transit: number;
  cancelled: number;
  credited: { amount: number; units: number; reversedOrders: string[]; parts: FormulaPart[] };
  /** Pilot boshidan yozilgan dona va summa (panel «Sotilgan» bilan bir hisob); `parts` — mahsulot narxi × dona. */
  lifetime: { units: number; amount: number; parts: FormulaPart[] };
}

export const saleRateOf = (delivered: number, refused: number) => (delivered + refused > 0 ? Math.round((delivered * 100) / (delivered + refused)) : null);

/**
 * Mahsulot va davr bo'laklari bo'yicha javoblarni yig'adi. `lifetime` — har mahsulotda bitta (bo'laklarda takrorlanadi),
 * shuning uchun mahsulot bo'yicha bir marta qo'shiladi.
 */
export function sumSales(rows: readonly (ProductSales & { productId?: string })[]): SalesSummary {
  const parts = new Map<number, number>();
  const lifetime = new Map<string, { units: number; amount: number; unitPrice: number }>();
  const summary: SalesSummary = {
    orders: 0, delivered: 0, refused: 0, saleRate: null, warehouse: 0, transit: 0, cancelled: 0,
    credited: { amount: 0, units: 0, reversedOrders: [], parts: [] }, lifetime: { units: 0, amount: 0, parts: [] },
  };
  rows.forEach((row, index) => {
    summary.orders += row.orders;
    summary.delivered += row.delivered;
    summary.refused += row.refused;
    summary.warehouse += row.inProgress.warehouse;
    summary.transit += row.inProgress.transit;
    summary.cancelled += row.cancelled;
    summary.credited.amount += row.credited.amount;
    summary.credited.units += row.credited.units;
    summary.credited.reversedOrders.push(...row.credited.reversedOrders);
    if (row.credited.units) parts.set(row.credited.unitPrice, (parts.get(row.credited.unitPrice) ?? 0) + row.credited.units);
    lifetime.set(row.productId ?? String(index), { ...row.lifetime, unitPrice: row.credited.unitPrice });
  });
  summary.saleRate = saleRateOf(summary.delivered, summary.refused);
  summary.credited.parts = [...parts.entries()].map(([price, units]) => ({ units, price })).sort((a, b) => b.units * b.price - a.units * a.price);
  const lifetimeParts = new Map<number, number>();
  lifetime.forEach((value) => {
    summary.lifetime.units += value.units;
    summary.lifetime.amount += value.amount;
    if (value.units) lifetimeParts.set(value.unitPrice, (lifetimeParts.get(value.unitPrice) ?? 0) + value.units);
  });
  summary.lifetime.parts = [...lifetimeParts.entries()].map(([price, units]) => ({ units, price })).sort((a, b) => b.units * b.price - a.units * a.price);
  return summary;
}

/**
 * «Barchasi» davri: «Sizga yozildi» — `lifetime` (backend: panel «Sotilgan» va moliya yozuvlari bilan bir hisob, OPT-3;
 * kogorta `credited` undan farq qilishi mumkin). Formula narx × dona yozilgan summaga teng bo'lmasa — ko'rsatilmaydi.
 */
export function allTimeSummary(summary: SalesSummary): SalesSummary {
  const exact = summary.lifetime.parts.reduce((sum, part) => sum + part.units * part.price, 0) === summary.lifetime.amount;
  return {
    ...summary,
    credited: { ...summary.credited, amount: summary.lifetime.amount, units: summary.lifetime.units, parts: exact ? summary.lifetime.parts : [] },
  };
}

/**
 * «Sotuv hisoboti» qatori: Jo'natildi = bekor qilinmagan buyurtmalar (yetkazildi + rad + yo'lda), Yo'lda = omborda
 * yig'ilayotgan va Elchi'dagi (hali hal bo'lmagan).
 */
export function reportLine(summary: SalesSummary) {
  const inProgress = summary.warehouse + summary.transit;
  return {
    sent: summary.delivered + summary.refused + inProgress,
    delivered: summary.delivered,
    refused: summary.refused,
    inProgress,
    saleRate: summary.saleRate,
    credited: summary.credited,
  };
}

// ── Jadval kataklari ───────────────────────────────────────────────────────

/** «Sizga» ustuni: asosiy matn (summa yoki «—»), izoh kaliti va rang. */
export function moneyCell(money: WholesalerOrderRow['money']): { amount: number | null; note: OrderMoneyState; tone: BadgeTone | 'muted' } {
  switch (money.state) {
    case 'PENDING':
    case 'NONE':
      return { amount: null, note: money.state, tone: 'muted' };
    case 'HELD':
      return { amount: money.amount, note: 'HELD', tone: 'warning' };
    case 'PAID':
      return { amount: money.amount, note: 'PAID', tone: 'success' };
    case 'REVERSED':
      return { amount: money.amount, note: 'REVERSED', tone: 'danger' };
    default:
      return { amount: money.amount, note: 'PAYABLE', tone: 'neutral' };
  }
}

/** Davom etayotgan holatlar — vaqt «14:36 dan» ko'rinishida. */
const ONGOING: readonly WholesalerOrderStatus[] = ['PICKING', 'IN_TRANSIT'];

/** «14:36» (bugun) yoki «13.01, 18:40». */
export function clockOrDay(value: string, now = Date.now()): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) return '—';
  return tashkentDate(at) === tashkentDate(now) ? tashkentClock(at) : `${tashkentDay(at).slice(0, 5)}, ${tashkentClock(at)}`;
}

export type StatusLineKey = 'plain' | 'since' | 'refusedToday' | 'refusedAtElchi' | 'sorting' | 'gradedSellable' | 'gradedDefective' | 'requested';

/**
 * «Holat · o'zgardi» ostidagi satr (optovik-buyurtmalar, holatlar 1.5): yig'ilmoqda — «14:36 dan», mijoz olmadi —
 * «11:04 · mijoz olmadi» yoki «Elchi’da · 13.01 dan», omborda saralanmoqda, saralash natijasi, qaytarish so'rovi.
 */
export function statusLine(row: Pick<WholesalerOrderRow, 'status' | 'statusAt' | 'grade' | 'money'>, now = Date.now()): { key: StatusLineKey; time: string; day: string } {
  const at = Date.parse(row.statusAt);
  const time = clockOrDay(row.statusAt, now);
  const today = !Number.isNaN(at) && tashkentDate(at) === tashkentDate(now);
  const day = Number.isNaN(at) ? '—' : tashkentDay(at).slice(0, 5);
  if (ONGOING.includes(row.status)) return { key: 'since', time, day };
  if (row.status === 'REFUSED') return { key: today ? 'refusedToday' : 'refusedAtElchi', time, day };
  if (row.status === 'RETURNING') return { key: 'sorting', time, day };
  if (row.status === 'RETURNED_GRADED') return { key: row.grade && row.grade.defective > 0 && row.grade.sellable === 0 ? 'gradedDefective' : 'gradedSellable', time, day };
  if (row.status === 'RETURN_REQUESTED' && row.money.state !== 'REVERSED') return { key: 'requested', time, day };
  return { key: 'plain', time, day };
}

/**
 * Holat nishoni (holatlar 1.5): bugun rad etilgani — «Rad etildi», oldingi kunlarda rad etilib hali Elchi'da turgani —
 * «Qaytmoqda» («Elchi’da · 13.01 dan»). Server holati o'zgarmaydi (REFUSED), faqat optovikka ko'rinishi.
 */
export function badgeStatus(row: Pick<WholesalerOrderRow, 'status' | 'statusAt'>, now = Date.now()): WholesalerOrderStatus {
  if (row.status !== 'REFUSED') return row.status;
  const at = Date.parse(row.statusAt);
  return !Number.isNaN(at) && tashkentDate(at) !== tashkentDate(now) ? 'RETURNING' : row.status;
}

/** Qatordagi mahsulot matni: bitta tovar — nomi, bir nechta — «Simsiz quloqchinlar + 1». */
export const lineQuantity = (row: Pick<WholesalerOrderRow, 'lines'>) => row.lines.reduce((sum, line) => sum + line.quantity, 0);

// ── Holat tarixi (oyna) ────────────────────────────────────────────────────

/** Yetkazishgacha va pulgacha yo'l (optovik-buyurtmalar oynasi): Tasdiqlandi … Yopildi. */
export const ORDER_STEPS: readonly WholesalerOrderStatus[] = ['CONFIRMED', 'PICKING', 'PACKED', 'HANDED_TO_ELCHI', 'IN_TRANSIT', 'DELIVERED', 'REMITTED', 'SETTLED'];

export interface HistoryStepView {
  /** Holat yoki keyingi qadam izohi (`WAITING` — «Qaror kutilmoqda», `BACK` — «Omborga qaytadi», `GRADING` — saralash). */
  status: WholesalerOrderStatus | 'WAITING' | 'BACK' | 'GRADING';
  state: 'done' | 'current' | 'todo';
  /** Ko'rsatiladigan vaqt (birinchi qadam, yetkazilgan va joriy) — qolganida yo'q (dizayn). */
  at: string | null;
  /** REMITTED todo: «Elchi o‘tkazganda». */
  hint: 'whenRemitted' | null;
}

/**
 * Holat zanjiri: oddiy yo'l (yetkazilgach — «Pul o'tkazildi», «Yopildi»); qaytish va bekor qilishda — erishilgan
 * qadamlar + qaytish holatlari + keyingi qadam izohi. Vaqtlar tarixdan (`history`), yo'q bo'lsa — joriy holat vaqti.
 */
export function historySteps(order: Pick<WholesalerOrderDetail, 'status' | 'statusAt' | 'history' | 'confirmedAt'>): HistoryStepView[] {
  const seen = new Map<WholesalerOrderStatus, string>();
  order.history.forEach((step: OrderHistoryStep) => seen.set(step.status, step.at));
  if (!seen.has('CONFIRMED') && order.confirmedAt) seen.set('CONFIRMED', order.confirmedAt);
  seen.set(order.status, seen.get(order.status) ?? order.statusAt);
  const pathIndex = ORDER_STEPS.indexOf(order.status);
  const showAt = (status: WholesalerOrderStatus, current: boolean) => (status === 'CONFIRMED' || status === 'DELIVERED' || current ? seen.get(status) ?? null : null);

  if (pathIndex >= 0) {
    return ORDER_STEPS.map((status, index) => {
      const state = index < pathIndex ? 'done' : index === pathIndex ? 'current' : 'todo';
      return { status, state, at: state === 'todo' ? null : showAt(status, state === 'current'), hint: status === 'REMITTED' && state === 'todo' ? 'whenRemitted' : null };
    });
  }

  // Qaytish yoki bekor: oddiy yo'ldan erishilganlari (tarixda bor) va undan keyingi holatlar.
  const reached = ORDER_STEPS.filter((status) => seen.has(status) && status !== 'REMITTED' && status !== 'SETTLED');
  const lastPath = reached.length ? ORDER_STEPS.indexOf(reached[reached.length - 1]) : 0;
  const before = ORDER_STEPS.slice(0, lastPath + 1);
  const tail: WholesalerOrderStatus[] = [];
  if (order.status === 'RETURNING' || order.status === 'RETURNED_GRADED') {
    if (seen.has('REFUSED')) tail.push('REFUSED');
    if (seen.has('RETURN_REQUESTED')) tail.push('RETURN_REQUESTED');
    if (order.status === 'RETURNED_GRADED' && seen.has('RETURNING')) tail.push('RETURNING');
  }
  tail.push(order.status);
  const steps: HistoryStepView[] = [
    ...before.map((status) => ({ status, state: 'done' as const, at: showAt(status, false), hint: null })),
    ...tail.map((status) => ({ status, state: status === order.status ? ('current' as const) : ('done' as const), at: status === order.status ? seen.get(status) ?? null : null, hint: null })),
  ];
  const next: HistoryStepView['status'] | null = order.status === 'RETURN_REQUESTED' ? 'WAITING' : order.status === 'REFUSED' ? 'BACK' : order.status === 'RETURNING' ? 'GRADING' : null;
  return next ? [...steps, { status: next, state: 'todo', at: null, hint: null }] : steps;
}

// ── Qaytganlar va brak ─────────────────────────────────────────────────────

export const RETURN_TABS = ['ALL', 'OPEN', 'RESTOCKED', 'REFUNDED', 'DEFECT', 'PICKED_UP'] as const;
export type ReturnTab = (typeof RETURN_TABS)[number];

export type ReturnRowKind = 'AT_COURIER' | 'SORTING' | 'RESTOCKED' | 'REFUNDED' | 'DEFECT';

/** «Qaytganlar va brak» qatori: mahsulot qaytishi (BE-25) yoki brak (BE-30 `stock/defects`). */
export interface ReturnRow {
  id: string;
  kind: ReturnRowKind;
  productId: string;
  productName: string;
  orders: string[];
  quantity: number;
  at: string;
  /** REFUNDED: teskari yozilgan summa. */
  amount: number | null;
  defect: StockDefect | null;
}

export const RETURN_TAB_KINDS: Record<Exclude<ReturnTab, 'ALL' | 'PICKED_UP'>, readonly ReturnRowKind[]> = {
  OPEN: ['AT_COURIER', 'SORTING'],
  RESTOCKED: ['RESTOCKED'],
  REFUNDED: ['REFUNDED'],
  DEFECT: ['DEFECT'],
};

/** Mahsulot qaytishlari va brak — bitta ro'yxat, yangisi tepada. */
export function returnRows(returns: readonly { productId: string; items: readonly ProductReturn[] }[], names: ReadonlyMap<string, string>, defects: readonly StockDefect[]): ReturnRow[] {
  const rows: ReturnRow[] = returns.flatMap((product) => product.items.map((item, index) => ({
    id: `${product.productId}-${item.state}-${item.orders.join('-') || index}`,
    kind: item.state,
    productId: product.productId,
    productName: names.get(product.productId) ?? '',
    orders: item.orders,
    quantity: item.quantity,
    at: item.at,
    amount: item.amount,
    defect: null,
  })));
  defects.forEach((defect) => rows.push({
    id: `defect-${defect.id}`, kind: 'DEFECT', productId: defect.productId, productName: defect.productName, orders: defect.orderNumber ? [defect.orderNumber] : [],
    quantity: defect.quantity, at: defect.at, amount: null, defect,
  }));
  return rows.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

export function returnCounts(rows: readonly ReturnRow[]): Record<Exclude<ReturnTab, 'PICKED_UP'>, number> {
  const count = (kinds: readonly ReturnRowKind[]) => rows.filter((row) => kinds.includes(row.kind)).length;
  return { ALL: rows.length, OPEN: count(RETURN_TAB_KINDS.OPEN), RESTOCKED: count(RETURN_TAB_KINDS.RESTOCKED), REFUNDED: count(RETURN_TAB_KINDS.REFUNDED), DEFECT: count(RETURN_TAB_KINDS.DEFECT) };
}

/** Qidiruv (buyurtma, brak akti yoki postavka raqami) va mahsulot filtri. */
export function matchesReturn(row: ReturnRow, search: string, productId: string): boolean {
  if (productId && row.productId !== productId) return false;
  const needle = search.trim().toLowerCase();
  if (!needle) return true;
  const haystack = [...row.orders, row.defect?.act?.number ?? '', row.defect?.shipmentNumber ?? '', row.productName].join(' ').toLowerCase();
  return haystack.includes(needle);
}
