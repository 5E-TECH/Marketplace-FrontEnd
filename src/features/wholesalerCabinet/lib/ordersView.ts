import { addDays, tashkentClock, tashkentDate, tashkentDay } from '../../../shared/lib/tashkentTime';
import type { BadgeTone } from '../../../shared/ui/Badge/Badge';
import type { CabinetProduct, ProductSales } from '../model/cabinetTypes';
import {
  ORDER_TAB_STATUSES,
  type OrderCounts,
  type OrderHistoryStep,
  type OrderMoneyState,
  type OrderTab,
  type ReturnKind,
  type WholesalerOrderDetail,
  type WholesalerOrderRow,
  type WholesalerOrderStatus,
  type WholesalerReturnAct,
  type WholesalerReturnRow,
  type WholesalerReturnSorting,
} from '../model/orderTypes';
import type { StockDefect } from '../model/stockTypes';

/**
 * Optovik «Buyurtmalar» (optovik-buyurtmalar) va «Qaytgan tovar va brak» (optovik-qaytganlar) ko'rinish qoidalari —
 * sof funksiyalar (unit testlar bilan). Sonlarni server beradi; bu yerda faqat jamlash va matn tanlanadi.
 */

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

/**
 * «Sizga» ustuni (BE-61 `amount` — bazaviy narx × dona, ma'nosi yorliqqa bog'liq): omborda va yo'lda — «yetkazilgach
 * yoziladi», yetkazilgan — yozilgan summa (qaytarish so'ralgani — qaror kutilmoqda), mijoz olmadi va bekor —
 * «yozilmaydi», mijoz qaytardi — teskari yozilgan summa. Yozuv holati (ushlab turilgan, to'lanadigan, to'langan)
 * qatorda kelmaydi — oynadagi pul yozuvlarida.
 */
export type MoneyNote = 'PENDING' | 'NONE' | 'CREDITED' | 'REQUESTED' | 'REVERSED';

export function moneyCell(row: Pick<WholesalerOrderRow, 'status' | 'orderStatus' | 'amount'>): { amount: number | null; note: MoneyNote; tone: BadgeTone | 'muted' } {
  switch (row.status) {
    case 'WAREHOUSE':
    case 'TRANSIT':
      return { amount: null, note: 'PENDING', tone: 'muted' };
    case 'DELIVERED':
      return row.orderStatus === 'RETURN_REQUESTED'
        ? { amount: row.amount, note: 'REQUESTED', tone: 'warning' }
        : { amount: row.amount, note: 'CREDITED', tone: 'neutral' };
    case 'RETURNED':
      return { amount: row.amount === null ? null : -Math.abs(row.amount), note: 'REVERSED', tone: 'danger' };
    default:
      return { amount: null, note: 'NONE', tone: 'muted' };
  }
}

/** «14:36» (bugun) yoki «13.01, 18:40». */
export function clockOrDay(value: string, now = Date.now()): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) return '—';
  return tashkentDate(at) === tashkentDate(now) ? tashkentClock(at) : `${tashkentDay(at).slice(0, 5)}, ${tashkentClock(at)}`;
}

export type StatusHint = 'refused' | 'sorting' | 'graded' | 'requested' | 'customerReturn';

/**
 * Holat nishoni ostidagi izoh (holatlar 1.5): mijoz olmadi — «Elchi’da», omborda saralanmoqda, saralandi, qaytarish
 * so'rovi ko'rib chiqilmoqda. Holat o'zgargan vaqt qatorda kelmaydi — izohda vaqt yo'q; boshqa holatlarda izoh yo'q.
 */
export function statusHint(row: Pick<WholesalerOrderRow, 'status' | 'orderStatus'>): StatusHint | null {
  switch (row.orderStatus) {
    case 'REFUSED':
      return 'refused';
    case 'RETURNING':
      return row.status === 'RETURNED' ? 'customerReturn' : 'sorting';
    case 'RETURNED_GRADED':
      return 'graded';
    case 'RETURN_REQUESTED':
      return 'requested';
    default:
      return null;
  }
}

/** Yorliq tarkibi (izoh): aniq holatlar soni — faqat qatorlar to'liq bo'lsa (bitta sahifada). */
export function statusBreakdown(rows: readonly Pick<WholesalerOrderRow, 'orderStatus'>[]): [WholesalerOrderStatus, number][] {
  const counts = new Map<WholesalerOrderStatus, number>();
  rows.forEach((row) => counts.set(row.orderStatus, (counts.get(row.orderStatus) ?? 0) + 1));
  return [...counts.entries()];
}

// ── Qidiruv va viloyat (backendda yo'q — sahifada, to'liq ro'yxat ustida) ────

/** «L-1276», «1276», «0912» — raqam bo'yicha (bosh nollarsiz); raqamsiz qidiruv — matn bo'yicha. */
export function matchesOrderNumber(number: string, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const digits = needle.replace(/\D/g, '').replace(/^0+/, '');
  if (digits) return number.replace(/\D/g, '').replace(/^0+/, '').includes(digits);
  return number.toLowerCase().includes(needle);
}

/** Viloyat nomi — apostrof turlari va katta-kichik harfdan qat'i nazar. */
export const sameRegion = (a: string | null, b: string | null) =>
  Boolean(a && b) && String(a).toLowerCase().replace(/[‘’ʻʼ'`]/g, "'").trim() === String(b).toLowerCase().replace(/[‘’ʻʼ'`]/g, "'").trim();

export interface LocalFilter {
  search: string;
  /** Tanlangan viloyat nomi (`/regions/tree`); bo'sh — hammasi. */
  regionName: string | null;
}

/**
 * Backend qidiruv va viloyat filtrini bermaydi: davr va mahsulot bo'yicha hamma qatorlar bitta sahifaga sig'sa (`total`
 * ≤ yuklangan), filtr va yorliqlar soni shu qatorlardan. Sig'masa — `null` (sahifa izoh beradi, soxta son yo'q).
 */
export function localOrders(page: { items: readonly WholesalerOrderRow[]; total: number }, filter: LocalFilter): { rows: WholesalerOrderRow[]; counts: OrderCounts } | null {
  if (page.total > page.items.length) return null;
  const rows = page.items.filter((row) => matchesOrderNumber(row.orderNumber, filter.search) && (!filter.regionName || sameRegion(row.regionName, filter.regionName)));
  const counts = Object.fromEntries([['ALL', rows.length], ...ORDER_TAB_STATUSES.map((tab) => [tab, rows.filter((row) => row.status === tab).length])]) as OrderCounts;
  return { rows, counts };
}

export const inTab = (row: Pick<WholesalerOrderRow, 'status'>, tab: OrderTab) => tab === 'ALL' || row.status === tab;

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
export function historySteps(order: Pick<WholesalerOrderDetail, 'orderStatus' | 'statusAt' | 'history' | 'createdAt'>): HistoryStepView[] {
  const status = order.orderStatus;
  const seen = new Map<WholesalerOrderStatus, string>();
  order.history.forEach((step: OrderHistoryStep) => seen.set(step.status, step.at));
  if (!seen.has('CONFIRMED') && order.createdAt) seen.set('CONFIRMED', order.createdAt);
  seen.set(status, seen.get(status) ?? order.statusAt);
  const pathIndex = ORDER_STEPS.indexOf(status);
  const showAt = (step: WholesalerOrderStatus, current: boolean) => (step === 'CONFIRMED' || step === 'DELIVERED' || current ? seen.get(step) ?? null : null);

  if (pathIndex >= 0) {
    return ORDER_STEPS.map((step, index) => {
      const state = index < pathIndex ? 'done' : index === pathIndex ? 'current' : 'todo';
      return { status: step, state, at: state === 'todo' ? null : showAt(step, state === 'current'), hint: step === 'REMITTED' && state === 'todo' ? 'whenRemitted' : null };
    });
  }

  // Qaytish yoki bekor: oddiy yo'ldan erishilganlari (tarixda bor) va undan keyingi holatlar.
  const reached = ORDER_STEPS.filter((step) => seen.has(step) && step !== 'REMITTED' && step !== 'SETTLED');
  const lastPath = reached.length ? ORDER_STEPS.indexOf(reached[reached.length - 1]) : 0;
  const before = ORDER_STEPS.slice(0, lastPath + 1);
  const tail: WholesalerOrderStatus[] = [];
  if (status === 'RETURNING' || status === 'RETURNED_GRADED') {
    if (seen.has('REFUSED')) tail.push('REFUSED');
    if (seen.has('RETURN_REQUESTED')) tail.push('RETURN_REQUESTED');
    if (status === 'RETURNED_GRADED' && seen.has('RETURNING')) tail.push('RETURNING');
  }
  tail.push(status);
  const steps: HistoryStepView[] = [
    ...before.map((step) => ({ status: step, state: 'done' as const, at: showAt(step, false), hint: null })),
    ...tail.map((step) => ({ status: step, state: step === status ? ('current' as const) : ('done' as const), at: step === status ? seen.get(step) ?? null : null, hint: null })),
  ];
  const next: HistoryStepView['status'] | null = status === 'RETURN_REQUESTED' ? 'WAITING' : status === 'REFUSED' ? 'BACK' : status === 'RETURNING' ? 'GRADING' : null;
  return next ? [...steps, { status: next, state: 'todo', at: null, hint: null }] : steps;
}

/**
 * Oynadagi pul holati — yozuvlardan: teskari yozuv bor — `REVERSED`, sotuv yozuvi — uning holati; yozuv yo'q — omborda
 * va yo'lda `PENDING` («yetkazilgach yoziladi»), qolganida `NONE`.
 */
export function detailMoneyState(detail: Pick<WholesalerOrderDetail, 'status' | 'entries'>): OrderMoneyState {
  if (detail.entries.some((entry) => entry.kind === 'REVERSAL')) return 'REVERSED';
  const sale = detail.entries.find((entry) => entry.kind === 'SALE');
  if (sale) return sale.state;
  return detail.status === 'WAREHOUSE' || detail.status === 'TRANSIT' ? 'PENDING' : 'NONE';
}

// ── Qaytganlar va brak ─────────────────────────────────────────────────────

/**
 * Tablar: tur bo'yicha (server `kind`, sonlar `counts` dan), «Brak» — hali olib ketilmagan brak (`stock/defects`,
 * qabuldagi ham), «Olib ketildi» — topshirilgan OT-aktlar.
 */
export const RETURN_TABS = ['ALL', 'REFUSED', 'CUSTOMER_RETURN', 'DEFECT', 'PICKED_UP'] as const;
export type ReturnTab = (typeof RETURN_TABS)[number];
export const isKindTab = (tab: ReturnTab): tab is 'ALL' | ReturnKind => tab === 'ALL' || tab === 'REFUSED' || tab === 'CUSTOMER_RETURN';

/** Qator nishoni: Elchi'da, saralanmoqda, omborga qaytdi (yaroqli), brak, saralandi (natija topilmadi). */
export type ReturnState = 'AT_COURIER' | 'SORTING' | 'RESTOCKED' | 'DEFECT' | 'SORTED';

/** «Qaytganlar va brak» qatori: BE-61 qaytgan posilkasi yoki ombordagi brak (`stock/defects`). */
export interface ReturnRow {
  id: string;
  source: 'RETURN' | 'DEFECT';
  kind: ReturnKind | null;
  state: ReturnState;
  orderNumber: string | null;
  productId: string;
  productName: string;
  quantity: number;
  at: string;
  /** Mijoz qaytargani — teskari yozilgan bazaviy summa. */
  amount: number | null;
  regionName: string | null;
  sorting: WholesalerReturnSorting | null;
  /** Ombor brak yozuvi (sabab, rasm, akt) — «Brak» tabida va qaytgan posilkadagi brakda (buyurtma va mahsulot bo'yicha). */
  defect: StockDefect | null;
}

export function returnStateOf(row: Pick<WholesalerReturnRow, 'stage' | 'sorting'>): ReturnState {
  if (row.stage !== 'SORTED') return row.stage;
  if (!row.sorting) return 'SORTED';
  return row.sorting.defective > 0 ? 'DEFECT' : 'RESTOCKED';
}

export function returnRowOf(row: WholesalerReturnRow, defects: readonly StockDefect[]): ReturnRow {
  const state = returnStateOf(row);
  return {
    id: `${row.orderId}:${row.productId}`,
    source: 'RETURN',
    kind: row.kind,
    state,
    orderNumber: row.orderNumber,
    productId: row.productId,
    productName: row.productName,
    quantity: row.quantity,
    at: row.returnedAt,
    amount: row.amount,
    regionName: row.regionName,
    sorting: row.sorting,
    defect: state === 'DEFECT' ? defects.find((item) => item.origin === 'RETURN' && item.orderNumber === row.orderNumber && item.productId === row.productId) ?? null : null,
  };
}

export function defectRowOf(defect: StockDefect): ReturnRow {
  return {
    id: `defect-${defect.id}`, source: 'DEFECT', kind: null, state: 'DEFECT', orderNumber: defect.orderNumber, productId: defect.productId,
    productName: defect.productName, quantity: defect.quantity, at: defect.at, amount: null, regionName: null, sorting: null, defect,
  };
}

/** Qidiruv: buyurtma raqami, brak akti, OT-akt yoki postavka raqami; faqat raqam («912») — buyurtma raqami bo'yicha. */
export function matchesReturn(row: ReturnRow, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const docs = [row.orderNumber, row.sorting?.defectAct, row.sorting?.returnAct, row.defect?.act?.number, row.defect?.shipmentNumber].filter((doc): doc is string => Boolean(doc));
  if (docs.some((doc) => doc.toLowerCase().includes(needle))) return true;
  return /^\d+$/.test(needle) && Boolean(row.orderNumber && matchesOrderNumber(row.orderNumber, needle));
}

/** Brak qayerda: OT-akt (imzo kutilmoqda / olib ketildi) yoki olib ketishni kutmoqda. */
export type PickupState = { key: 'waiting' } | { key: 'ready' | 'act'; act: string } | { key: 'done'; act: string; at: string | null };

export function pickupOf(row: ReturnRow, acts: readonly WholesalerReturnAct[] | null, oldestReady: { number: string } | null): PickupState {
  const number = row.sorting?.returnAct ?? null;
  if (number) {
    const act = acts?.find((item) => item.number === number || item.id === number);
    if (act?.status === 'HANDED') return { key: 'done', act: act.number, at: act.handedAt };
    return act ? { key: 'ready', act: act.number } : { key: 'act', act: number };
  }
  if (row.sorting && row.sorting.defective > 0 && row.sorting.handedToWholesaler >= row.sorting.defective) return { key: 'done', act: '', at: null };
  // Ombor brak ro'yxati qatorida aniq akt yo'q: imzo kutayotgan eng eski OT-akt (`stock/defects.returnAct`).
  if (row.source === 'DEFECT' && oldestReady) return { key: 'ready', act: oldestReady.number };
  return { key: 'waiting' };
}
