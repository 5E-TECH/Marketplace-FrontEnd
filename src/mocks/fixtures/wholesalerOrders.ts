import type { WholesalerOrderStatus } from '../../features/wholesalerCabinet/model/orderTypes';
import { addDays, tashkentDate } from '../../shared/lib/tashkentTime';
import { mockNow } from '../mockClock';
import { REGION_TREE } from './regions';

/**
 * Optovik buyurtmalari (FE-41, taklif docs/api-taklif/fe-41-optovik-buyurtmalar.md) — Namuna Savdo MChJ (7). Namuna
 * optovik-buyurtmalar taxtasi kabi «bugun 14:37» ga bog'langan (sana — mock soatidan, soat — dizayndagidek):
 *
 * - Simsiz quloqchinlar (501), oxirgi 7 kun: 102 buyurtma — omborda 8, yo'lda 3, yetkazilgan 62 (shundan qaytarish
 *   so'ralgan L-1093), mijoz qaytardi 1 (L-0912 — teskari yozilgan, saralangan, yaroqli), mijoz olmadi 27 (Elchi'da 2,
 *   omborda saralanmoqda 2, saralangan 23), bekor 1; sizga yozildi 62 × bazaviy narx. Termos (504) — 31, choynak (503) — 6.
 *   Mahsulot kartasi «Sotuv» (`/sales`) uchun yetkazilgan 63 — mijoz qaytargani ham (backend `WHOLESALER_SALES_STATUSES`).
 * - Ko'p mahsulotli buyurtma L-0950 (pilot davrida bekor): quloqchin 1 + termos 2 — ro'yxatda ikki qator (BE-61 qatori —
 *   buyurtma × mahsulot).
 * - Undan oldin (pilot boshidan, 30.12 dan): yetkazilgan 79 + 26 — jami yozilgan 141 va 46 dona panel «Sotilgan» bilan
 *   bir xil (`MOCK_PRODUCT_SALES`).
 * - Ochiq qaytishlar `mockProductReturns` bilan bir xil (Elchi'da L-1101, L-1078; saralanmoqda L-1044, L-1056, L-1036),
 *   brak — `mockStockDefects` dagi L-1012 (BA-0041), L-1031 (BA-0042).
 *
 * Mahsulot kartasidagi sotuv (`/sales`) va panel — shu yozuvlardan (handler hisoblaydi). Dizayn taxtalari bir-biriga
 * to'liq mos emas: optovik-buyurtmalar «qaytib keldi 21», panel «Qaytgan 5» — mock buyurtmalar taxtasiga, panel o'z
 * taxtasiga mos (real backendda ikkalasi bitta manbadan).
 */

export interface MockWholesalerOrder {
  id: string;
  number: string;
  wholesalerId: string;
  productId: string;
  productName: string;
  quantity: number;
  regionCode: string;
  regionName: string;
  confirmedAt: string;
  status: WholesalerOrderStatus;
  statusAt: string;
  history: { status: WholesalerOrderStatus; at: string }[];
  /** Yetkazilgan (sotuv yozuvi) vaqti. */
  deliveredAt: string | null;
  /** Elchi pulni o'tkazgan (yozuv «To'lanadigan»). */
  elchiPaidAt: string | null;
  /** Mijoz qaytargach yozuv teskari qilingan vaqt. */
  reversedAt: string | null;
  grade: { sellable: number; defective: number } | null;
}

const NAMES: Record<string, string> = {
  '501': 'Simsiz quloqchinlar',
  '502': 'Oshxona tarozisi',
  '503': 'Elektr choynak',
  '504': 'Bolalar termos shishasi',
};

const REGION_CODES = REGION_TREE.map((region) => region.satoCode);
const regionName = (code: string) => REGION_TREE.find((region) => region.satoCode === code)?.name ?? '';

/** Toshkent kuni (bugundan siljish) va soat → ISO. */
type At = readonly [number, string];

function isoOf(today: string, [day, clock]: At): string {
  return new Date(`${addDays(today, day)}T${clock}:00+05:00`).toISOString();
}

const plus = (iso: string, minutes: number) => new Date(Date.parse(iso) + minutes * 60_000).toISOString();
const clockOf = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

interface Seed {
  number?: string;
  productId: string;
  quantity?: number;
  region?: string;
  conf: At;
  status: WholesalerOrderStatus;
  /** Holat vaqtlari (tasdiqdan keyin): yo'lda, yetkazildi, rad, saralash va h.k. */
  steps: [WholesalerOrderStatus, At][];
  /** Pul: yetkazildi → (Elchi o'tkazdi) → (teskari). */
  delivered?: At;
  paid?: At;
  reversed?: At;
  grade?: { sellable: number; defective: number };
}

/** Oddiy yetkazish yo'li: tasdiq → yig'ish → qadoq → Elchi'ga → yo'lda → yetkazildi (→ pul o'tkazildi). */
function deliveredSeed(productId: string, day: number, index: number, paidNextDay: boolean): Seed {
  // Tasdiq oldingi kuni (7 kunlik oynadan chiqmasin — birinchi kuni o'sha kunning ertalabi).
  const sameDay = day <= -6 && day > -7;
  const confDay = sameDay ? day : day - 1;
  const confClock = sameDay ? clockOf(7 * 60 + (index % 6) * 5) : clockOf(10 * 60 + ((index * 37) % 360));
  // Bugun yetkazilganlar 11:30 gacha: ro'yxat boshi dizayndagidek (L-1183 13:42, L-1157 13:05 dan keyin L-1258, L-0912).
  const deliveredClock = sameDay ? clockOf(13 * 60 + ((index * 29) % 300)) : day === 0 ? clockOf(8 * 60 + 50 + ((index * 29) % 150)) : clockOf(9 * 60 + 10 + ((index * 47) % 320));
  const handed: At = sameDay ? [day, '10:30'] : [confDay, '18:00'];
  const transit: At = sameDay ? [day, '11:00'] : [day, '08:30'];
  return {
    productId, conf: [confDay, confClock], status: paidNextDay ? 'REMITTED' : 'DELIVERED',
    steps: [['HANDED_TO_ELCHI', handed], ['IN_TRANSIT', transit], ['DELIVERED', [day, deliveredClock]], ...(paidNextDay ? [['REMITTED', [day + 1, '16:05']] as [WholesalerOrderStatus, At]] : [])],
    delivered: [day, deliveredClock], paid: paidNextDay ? [day + 1, '16:05'] : undefined,
  };
}

/** Mijoz olmadi → omborga qaytdi → saralandi (yaroqli). */
function gradedSeed(productId: string, day: number, index: number): Seed {
  // Saralash 09:40–12:29: «Qaytish» tabida kechagi L-1101, L-1078 (12:37) va L-0981 dan keyin turadi (holatlar 1.5).
  const clock = clockOf(9 * 60 + 40 + ((index * 53) % 170));
  return {
    productId, conf: [day - 2, clockOf(9 * 60 + ((index * 41) % 480))], status: 'RETURNED_GRADED',
    steps: [['HANDED_TO_ELCHI', [day - 2, '18:00']], ['IN_TRANSIT', [day - 1, '09:00']], ['REFUSED', [day - 1, '14:00']], ['RETURNING', [day, '09:30']], ['RETURNED_GRADED', [day, clock]]],
    grade: { sellable: 1, defective: 0 },
  };
}

/** Kunlar bo'yicha soni → urug'lar (bugun 0, kecha −1 …). Bugun va kecha yetkazilgan — Elchi hali o'tkazmagan. */
function deliveredMany(productId: string, perDay: Record<number, number>): Seed[] {
  return Object.entries(perDay).flatMap(([day, count]) => Array.from({ length: count }, (_, index) => deliveredSeed(productId, Number(day), index + Math.abs(Number(day)) * 7, Number(day) < -1)));
}

function gradedMany(productId: string, perDay: Record<number, number>): Seed[] {
  return Object.entries(perDay).flatMap(([day, count]) => Array.from({ length: count }, (_, index) => gradedSeed(productId, Number(day), index + Math.abs(Number(day)) * 5)));
}

/** Dizayndagi nomli buyurtmalar (optovik-buyurtmalar, holatlar 1.5, oyna 2.1/2.2) va boshqa taxtalar bilan bog'langanlari. */
const NAMED: Seed[] = [
  // Omborda (8)
  { number: 'L-1276', productId: '501', region: '1706', conf: [0, '13:55'], status: 'PICKING', steps: [['PICKING', [0, '14:36']]] },
  { number: 'L-1233', productId: '501', region: '1718', conf: [0, '10:24'], status: 'PACKED', steps: [['PICKING', [0, '11:10']], ['PACKED', [0, '14:34']]] },
  { number: 'L-1262', productId: '501', region: '1722', conf: [0, '14:24'], status: 'CONFIRMED', steps: [] },
  { number: 'L-1222', productId: '501', region: '1730', conf: [0, '09:46'], status: 'PACKED', steps: [['PICKING', [0, '10:30']], ['PACKED', [0, '14:16']]] },
  { number: 'L-1209', productId: '501', region: '1703', conf: [-1, '18:40'], status: 'PACKED', steps: [['PICKING', [0, '09:20']], ['PACKED', [0, '14:07']]] },
  { number: 'L-1245', productId: '501', region: '1726', conf: [0, '14:01'], status: 'CONFIRMED', steps: [] },
  { number: 'L-1250', productId: '501', region: '1712', conf: [0, '12:47'], status: 'CONFIRMED', steps: [] },
  { number: 'L-1218', productId: '501', region: '1710', conf: [0, '09:20'], status: 'PICKING', steps: [['PICKING', [0, '11:15']]] },
  // Yo'lda (3)
  { number: 'L-1197', productId: '501', region: '1714', conf: [-1, '15:10'], status: 'IN_TRANSIT', steps: [['PICKING', [-1, '15:40']], ['PACKED', [-1, '16:20']], ['HANDED_TO_ELCHI', [-1, '18:00']], ['IN_TRANSIT', [0, '09:05']]] },
  { number: 'L-1204', productId: '501', region: '1733', conf: [-1, '16:30'], status: 'HANDED_TO_ELCHI', steps: [['PICKING', [-1, '16:45']], ['PACKED', [-1, '17:20']], ['HANDED_TO_ELCHI', [-1, '18:00']]] },
  { number: 'L-1190', productId: '501', region: '1727', conf: [-1, '11:00'], status: 'IN_TRANSIT', steps: [['PICKING', [-1, '11:30']], ['PACKED', [-1, '13:00']], ['HANDED_TO_ELCHI', [-1, '18:00']], ['IN_TRANSIT', [0, '08:40']]] },
  // Bekor (1)
  { number: 'L-1258', productId: '501', region: '1708', conf: [0, '11:24'], status: 'CANCELLED', steps: [['CANCELLED', [0, '11:50']]] },
  // Yetkazildi — pul ushlab turilgan (oyna 2.1)
  { number: 'L-1183', productId: '501', region: '1714', conf: [-1, '12:41'], status: 'DELIVERED', steps: [['HANDED_TO_ELCHI', [-1, '18:00']], ['IN_TRANSIT', [0, '08:30']], ['DELIVERED', [0, '13:42']]], delivered: [0, '13:42'] },
  { number: 'L-1157', productId: '501', region: '1710', conf: [-1, '10:02'], status: 'DELIVERED', steps: [['HANDED_TO_ELCHI', [-1, '18:00']], ['IN_TRANSIT', [0, '08:30']], ['DELIVERED', [0, '13:05']]], delivered: [0, '13:05'] },
  // Mijoz qaytardi: L-0912 — qaytarish tasdiqlangan, teskari yozilgan (oyna 2.2, moliya L-0912), omborda saralandi — yaroqli.
  // Qaytarish so'raldi: L-1093 — ko'rib chiqilmoqda («Yetkazildi» tabida).
  {
    number: 'L-0912', productId: '501', region: '1727', conf: [-5, '10:20'], status: 'RETURNED_GRADED',
    steps: [['HANDED_TO_ELCHI', [-5, '18:00']], ['IN_TRANSIT', [-4, '08:30']], ['DELIVERED', [-4, '14:30']], ['REMITTED', [-3, '16:05']], ['RETURN_REQUESTED', [0, '11:42']], ['RETURNING', [0, '11:42']], ['RETURNED_GRADED', [0, '12:15']]],
    delivered: [-4, '14:30'], paid: [-3, '16:05'], reversed: [0, '11:42'], grade: { sellable: 1, defective: 0 },
  },
  {
    number: 'L-1093', productId: '501', region: '1726', conf: [-2, '11:00'], status: 'RETURN_REQUESTED',
    steps: [['HANDED_TO_ELCHI', [-2, '18:00']], ['IN_TRANSIT', [-1, '08:30']], ['DELIVERED', [-1, '12:00']], ['RETURN_REQUESTED', [0, '10:12']]],
    delivered: [-1, '12:00'],
  },
  // Mijoz olmadi: Elchi'da (13.01 dan), omborda saralanmoqda, saralandi
  { number: 'L-1101', productId: '501', region: '1718', conf: [-2, '11:30'], status: 'REFUSED', steps: [['HANDED_TO_ELCHI', [-2, '18:00']], ['IN_TRANSIT', [-1, '08:30']], ['REFUSED', [-1, '12:37']]] },
  { number: 'L-1078', productId: '501', region: '1703', conf: [-2, '09:15'], status: 'REFUSED', steps: [['HANDED_TO_ELCHI', [-2, '18:00']], ['IN_TRANSIT', [-1, '08:30']], ['REFUSED', [-1, '12:37']]] },
  { number: 'L-1044', productId: '501', region: '1710', conf: [-4, '10:00'], status: 'RETURNING', steps: [['HANDED_TO_ELCHI', [-4, '18:00']], ['IN_TRANSIT', [-3, '08:30']], ['REFUSED', [-2, '15:00']], ['RETURNING', [0, '14:20']]] },
  { number: 'L-1056', productId: '501', region: '1712', conf: [-4, '12:00'], status: 'RETURNING', steps: [['HANDED_TO_ELCHI', [-4, '18:00']], ['IN_TRANSIT', [-3, '08:30']], ['REFUSED', [-2, '16:00']], ['RETURNING', [0, '14:21']]] },
  { number: 'L-1029', productId: '501', region: '1726', conf: [-5, '10:00'], status: 'RETURNED_GRADED', steps: [['HANDED_TO_ELCHI', [-5, '18:00']], ['IN_TRANSIT', [-4, '08:30']], ['REFUSED', [-3, '15:00']], ['RETURNING', [-1, '09:30']], ['RETURNED_GRADED', [0, '10:21']]], grade: { sellable: 1, defective: 0 } },
  { number: 'L-0981', productId: '501', region: '1708', conf: [-6, '11:00'], status: 'RETURNED_GRADED', steps: [['HANDED_TO_ELCHI', [-6, '18:00']], ['IN_TRANSIT', [-5, '08:30']], ['REFUSED', [-4, '14:00']], ['RETURNING', [-2, '09:30']], ['RETURNED_GRADED', [-1, '12:32']]], grade: { sellable: 1, defective: 0 } },
  // Termos (504): omborda L-1232 (qoldiq sahifasidagi «band»), saralandi L-1047
  { number: 'L-1232', productId: '504', region: '1724', conf: [0, '14:04'], status: 'CONFIRMED', steps: [] },
  { number: 'L-1047', productId: '504', region: '1730', conf: [-3, '10:40'], status: 'RETURNED_GRADED', steps: [['HANDED_TO_ELCHI', [-3, '18:00']], ['IN_TRANSIT', [-2, '08:30']], ['REFUSED', [-2, '16:00']], ['RETURNING', [-1, '09:30']], ['RETURNED_GRADED', [0, '10:26']]], grade: { sellable: 1, defective: 0 } },
  // Choynak (503): saralanmoqda L-1036, omborda 2; brak L-1031 (BA-0042) — oynadan oldin tasdiqlangan
  { number: 'L-1036', productId: '503', region: '1706', conf: [-3, '10:00'], status: 'RETURNING', steps: [['HANDED_TO_ELCHI', [-3, '18:00']], ['IN_TRANSIT', [-2, '08:30']], ['REFUSED', [-1, '15:00']], ['RETURNING', [0, '13:47']]] },
  { number: 'L-1213', productId: '503', region: '1726', conf: [0, '08:50'], status: 'PACKED', steps: [['PICKING', [0, '09:40']], ['PACKED', [0, '12:10']]] },
  { number: 'L-1265', productId: '503', region: '1714', conf: [0, '13:20'], status: 'CONFIRMED', steps: [] },
  { number: 'L-1031', productId: '503', region: '1730', conf: [-8, '10:00'], status: 'RETURNED_GRADED', steps: [['HANDED_TO_ELCHI', [-8, '18:00']], ['IN_TRANSIT', [-7, '08:30']], ['REFUSED', [-6, '14:00']], ['RETURNING', [-1, '09:00']], ['RETURNED_GRADED', [0, '10:30']]], grade: { sellable: 0, defective: 1 } },
  // Ko'p mahsulotli, pilot davrida bekor qilingan: quloqchin 1 + termos 2 (bitta buyurtma — ikki qator).
  { number: 'L-0950', productId: '501', region: '1714', conf: [-10, '12:00'], status: 'CANCELLED', steps: [['CANCELLED', [-10, '12:40']]] },
  { number: 'L-0950', productId: '504', quantity: 2, region: '1714', conf: [-10, '12:00'], status: 'CANCELLED', steps: [['CANCELLED', [-10, '12:40']]] },
  // Tarozi (502): brak L-1012 (BA-0041)
  { number: 'L-1012', productId: '502', region: '1703', conf: [-9, '11:00'], status: 'RETURNED_GRADED', steps: [['HANDED_TO_ELCHI', [-9, '18:00']], ['IN_TRANSIT', [-8, '08:30']], ['REFUSED', [-7, '14:00']], ['RETURNING', [-2, '09:00']], ['RETURNED_GRADED', [-1, '11:05']]], grade: { sellable: 0, defective: 1 } },
];

/** Yo'ldagi (nomsiz) buyurtma: kecha tasdiqlangan, bugun Elchi'da yoki yo'lda. */
function transitSeed(productId: string, index: number, handedOnly: boolean): Seed {
  return {
    productId, conf: [-1, clockOf(12 * 60 + index * 25)], status: handedOnly ? 'HANDED_TO_ELCHI' : 'IN_TRANSIT',
    steps: [['PICKING', [-1, clockOf(12 * 60 + 30 + index * 25)]], ['PACKED', [-1, clockOf(14 * 60 + index * 25)]], ['HANDED_TO_ELCHI', [-1, '18:00']], ...(handedOnly ? [] : [['IN_TRANSIT', [0, clockOf(8 * 60 + 50 + index * 10)]] as [WholesalerOrderStatus, At]])],
  };
}

function seeds(): Seed[] {
  return [
    ...NAMED,
    // 501, oxirgi 7 kun: yetkazilgan 59 (+ L-1183, L-1157, L-0912, L-1093 = 63), saralangan 21 (+ L-1029, L-0981 = 23)
    ...deliveredMany('501', { [-6]: 10, [-5]: 9, [-4]: 8, [-3]: 8, [-2]: 9, [-1]: 6, 0: 9 }),
    ...gradedMany('501', { [-4]: 5, [-3]: 5, [-2]: 5, [-1]: 6 }),
    // 504: yetkazilgan 20, saralangan 8 (+ L-1047), yo'lda 1
    ...deliveredMany('504', { [-6]: 4, [-5]: 4, [-4]: 3, [-3]: 3, [-2]: 3, [-1]: 2, 0: 1 }),
    ...gradedMany('504', { [-4]: 2, [-3]: 2, [-2]: 2, [-1]: 1, 0: 1 }),
    transitSeed('504', 0, false),
    // 503: Elchi'ga topshirilgan 1, yo'lda 2
    transitSeed('503', 1, true), transitSeed('503', 2, false), transitSeed('503', 3, false),
    // Pilot boshidan (30.12–07.01): yetkazilgan, Elchi o'tkazgan
    ...deliveredMany('501', { [-15]: 9, [-14]: 9, [-13]: 8, [-12]: 9, [-11]: 9, [-10]: 9, [-9]: 8, [-8]: 9, [-7]: 9 }),
    ...deliveredMany('504', { [-15]: 3, [-14]: 3, [-13]: 3, [-12]: 3, [-11]: 3, [-10]: 3, [-9]: 3, [-8]: 3, [-7]: 2 }),
  ];
}

function build(now: number): MockWholesalerOrder[] {
  const today = tashkentDate(now);
  const list = seeds().map((seed, index) => ({ seed, confirmedAt: isoOf(today, seed.conf), index }));
  // Nomsizlarga raqam: tasdiq tartibida, dizayndagi raqamlarni chetlab.
  const named = new Set(NAMED.map((seed) => seed.number));
  const pool = Array.from({ length: 600 }, (_, index) => `L-${String(800 + index).padStart(4, '0')}`).filter((number) => !named.has(number));
  let next = 0;
  const numbers = new Map<number, string>();
  [...list].filter((item) => !item.seed.number).sort((a, b) => a.confirmedAt.localeCompare(b.confirmedAt) || a.index - b.index).forEach((item) => {
    numbers.set(item.index, pool[next]);
    next += 1;
  });
  return list.map(({ seed, confirmedAt, index }) => {
    const number = seed.number ?? numbers.get(index) ?? `L-${9000 + index}`;
    const region = seed.region ?? REGION_CODES[index % REGION_CODES.length];
    const history = [{ status: 'CONFIRMED' as WholesalerOrderStatus, at: confirmedAt }, ...seed.steps.map(([status, at]) => ({ status, at: isoOf(today, at) }))];
    // Tartib buzilmasin: har qadam oldingisidan keyin.
    history.forEach((step, position) => {
      if (position && step.at <= history[position - 1].at) step.at = plus(history[position - 1].at, 5);
    });
    const last = history[history.length - 1];
    return {
      id: number.slice(2).replace(/^0+/, ''), number, wholesalerId: '7', productId: seed.productId, productName: NAMES[seed.productId] ?? '', quantity: seed.quantity ?? 1,
      regionCode: region, regionName: regionName(region), confirmedAt, status: seed.status, statusAt: last.at, history,
      deliveredAt: seed.delivered ? isoOf(today, seed.delivered) : null, elchiPaidAt: seed.paid ? isoOf(today, seed.paid) : null,
      reversedAt: seed.reversed ? isoOf(today, seed.reversed) : null, grade: seed.grade ?? null,
    };
  });
}

export const ordersStore: { orders: MockWholesalerOrder[] | null } = { orders: null };

/** Yozuvlar mock soati bilan birinchi so'rovda quriladi (e2e `setMockNow` dan keyin). */
export function mockWholesalerOrders(): MockWholesalerOrder[] {
  ordersStore.orders ??= build(mockNow());
  return ordersStore.orders;
}

export function resetMockWholesalerOrders(): void {
  ordersStore.orders = null;
}

// ── Mahsulot sotuvi (BE-25 `/wholesaler/products/:id/sales`) — shu yozuvlardan ─────────────────────────────

const dayOf = (iso: string) => tashkentDate(Date.parse(iso));
const refusedPath = (order: MockWholesalerOrder) => order.history.some((step) => step.status === 'REFUSED');

/** Buyurtmaning hozirgi holati bo'yicha guruhi (`/sales` va tahlil — BE-99 bitta ta'rif); boshqa holat — hech biri. */
export type MockOrderOutcome = 'delivered' | 'refused' | 'warehouse' | 'transit' | 'cancelled';

export function mockOrderOutcome(order: MockWholesalerOrder): MockOrderOutcome | null {
  switch (order.status) {
    case 'DELIVERED': case 'REMITTED': case 'SETTLED': case 'RETURN_REQUESTED': return 'delivered';
    case 'RETURNING': case 'RETURNED_GRADED': return refusedPath(order) ? 'refused' : 'delivered';
    case 'REFUSED': return 'refused';
    case 'CONFIRMED': case 'PICKING': case 'PACKED': return 'warehouse';
    case 'HANDED_TO_ELCHI': case 'IN_TRANSIT': return 'transit';
    case 'CANCELLED': return 'cancelled';
    default: return null;
  }
}

/** Mahsulotning oxirgi sotuvi — Elchi'ga topshirilgan eng so'nggi vaqt (backend: SKU ning oxirgi `COMMIT` harakati). */
export function mockLastSaleAt(orders: readonly MockWholesalerOrder[], productId: string): string | null {
  let last: string | null = null;
  for (const order of orders) {
    if (order.productId !== productId) continue;
    for (const step of order.history) if (step.status === 'HANDED_TO_ELCHI' && (!last || step.at > last)) last = step.at;
  }
  return last;
}

/**
 * Backend `WholesalerProductSalesDto` hisobi: davrda tasdiqlangan buyurtmalar hozirgi holati bo'yicha (yetkazilgan —
 * qaytarish so'ralgani ham, mijoz olmadi — qaytayotgan/saralangani ham); yozilgan — davrda yetkazilgan, keyin
 * teskari qilinganlarsiz; `lifetime` — pilot boshidan (panel «Sotilgan» bilan bir hisob).
 */
export function mockOrderSales(orders: readonly MockWholesalerOrder[], productId: string, from: string, to: string, price: number) {
  const own = orders.filter((order) => order.productId === productId);
  const cohort = own.filter((order) => {
    const day = dayOf(order.confirmedAt);
    return day >= from && day <= to;
  });
  const has = (outcome: MockOrderOutcome) => cohort.filter((order) => mockOrderOutcome(order) === outcome).length;
  const delivered = has('delivered');
  const refused = has('refused');
  const inPeriod = own.filter((order) => order.deliveredAt && dayOf(order.deliveredAt) >= from && dayOf(order.deliveredAt) <= to);
  const units = inPeriod.filter((order) => !order.reversedAt).reduce((sum, order) => sum + order.quantity, 0);
  const lifetime = own.filter((order) => order.deliveredAt && !order.reversedAt).reduce((sum, order) => sum + order.quantity, 0);
  const decided = delivered + refused;
  return {
    from, to, orders: cohort.length, delivered, refused, saleRate: decided ? Math.round((delivered * 100) / decided) : null,
    inProgress: { warehouse: has('warehouse'), transit: has('transit') }, cancelled: has('cancelled'),
    credited: { amount: units * price, units, unitPrice: price, reversedOrders: inPeriod.filter((order) => order.reversedAt).map((order) => order.number) },
    lifetime: { units: lifetime, amount: lifetime * price },
  };
}
