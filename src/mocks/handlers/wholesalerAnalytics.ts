import { http, type HttpHandler } from 'msw';
import type { components } from '../../generated/api-types';
import { db } from '../db';
import type { MockInboundWholesaler } from '../fixtures/inbound';
import { REGION_TREE } from '../fixtures/regions';
import { mockOperatorRejects } from '../fixtures/wholesalerAnalytics';
import { mockLastSaleAt, mockOrderOutcome, mockWholesalerOrders, type MockWholesalerOrder } from '../fixtures/wholesalerOrders';
import { mockNow } from '../mockClock';
import { addDays, API, fail, ok, tashkentDate } from '../utils';
import { currentMockUser } from './auth';
import { pushMockNotification } from './common';
import { cabinetLots, guard, ownProduct } from './wholesalerCabinet';
import { openReturnRequestOf } from './wholesalerStock';

type Schemas = components['schemas'];

/**
 * FE-76: optovik «Tahlil» (BE-99 `GET /wholesaler/analytics`) va «Sekin sotilayotgan» (BE-98
 * `GET /wholesaler/stock/stale-lots`, admin `POST /admin/inventory/stale-lots/notify`). Qoidalar backend dev 72bb464
 * dagidek: `wholesaler-analytics.controller.ts` + `wholesalerAnalyticsView` (kogorta — mahsulot kartasi «Sotuv» bilan bir
 * hisob, bir buyurtma bir marta, viloyat va dushanba haftalari, rad sabablari ulushi «eng katta qoldiq» bilan),
 * `stale-lots.service.ts` (sotuvsiz kunlar = bugun − max(qabul kuni, oxirgi sotuv kuni) ≥ 90, haftalik xabar optovikka
 * haftasiga bitta). Xato javoblari real serverdan olingan (validatsiya xabarlari, `details[{field, error}]`).
 */

const STALE_DAYS = 90;
const STALE_LIMIT = 500;
/** Hodisadagi (va xabar `data.lots` dagi) partiyalar soni chegarasi. */
const EVENT_LINES = 50;
const MAX_DAYS = 366;
const DAY_MS = 86_400_000;
const ID = /^[1-9]\d{0,18}$/;
const BIGINT_MAX = 9_223_372_036_854_775_807n;
const REJECT_KEYS = ['TOO_EXPENSIVE', 'NOT_NEEDED', 'BOUGHT_ELSEWHERE', 'OTHER', 'ELCHI_REFUSED'] as const;

const isId = (value: string) => ID.test(value) && BigInt(value) <= BIGINT_MAX;
const isDay = (value: string | null): value is string =>
  value !== null && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`))
  && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);
const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`);
const daysBetween = (from: string, to: string) => Math.round((dayMs(to) - dayMs(from)) / DAY_MS);
/** Toshkent haftasi dushanbasi. */
const mondayOf = (day: string) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
const dayOf = (iso: string) => tashkentDate(Date.parse(iso));

/** class-validator javobi: `message` — xabarlar ro'yxati, `details` — har maydon. */
function validationFailed(problems: ReadonlyArray<readonly [field: string, error: string]>) {
  return fail(400, 'VALIDATION_ERROR', problems.map(([, error]) => error), undefined, {
    details: problems.map(([field, error]) => ({ field, error })),
  });
}

/** Xizmat ichidagi tekshiruv (`wholesalerSalesPeriod`): `message` — bitta matn, `details` — bitta maydon. */
const fieldFailed = (field: string, error: string, message = error) => fail(400, 'VALIDATION_ERROR', message, undefined, { details: [{ field, error }] });

/** Ortiqcha so'rov parametrlari (`forbidNonWhitelisted`) — avval, keyin DTO maydonlari tartibida. */
function queryProblems(url: URL, allowed: readonly string[], check: (problems: Array<readonly [string, string]>) => void) {
  const problems: Array<readonly [string, string]> = [];
  for (const key of new Set(url.searchParams.keys())) {
    if (!allowed.includes(key)) problems.push([key, `property ${key} should not exist`]);
  }
  check(problems);
  return problems.length ? validationFailed(problems) : null;
}

// ── BE-99: sotuv tahlili ─────────────────────────────────────────────────────────────────────────────────────────

/** Rad sabablari ulushi: yig'indi 100, yaxlitlash — «eng katta qoldiq» (teng bo'lsa oldingi qator); rad yo'q — null. */
export function mockWholesalerShares(counts: readonly number[]): Array<number | null> {
  const total = counts.reduce((sum, n) => sum + n, 0);
  if (total === 0) return counts.map(() => null);
  const exact = counts.map((n) => (n * 100) / total);
  const shares = exact.map((x) => Math.floor(x));
  let rest = 100 - shares.reduce((sum, n) => sum + n, 0);
  const order = exact.map((x, i) => ({ i, left: x - shares[i] })).sort((a, b) => b.left - a.left || a.i - b.i);
  for (const { i } of order) {
    if (rest <= 0) break;
    shares[i] += 1;
    rest -= 1;
  }
  return shares;
}

const saleRate = (delivered: number, refused: number) => (delivered + refused ? Math.round((delivered * 100) / (delivered + refused)) : null);

interface Counts { orders: number; delivered: number; refused: number; warehouse: number; transit: number; cancelled: number }
const zero = (): Counts => ({ orders: 0, delivered: 0, refused: 0, warehouse: 0, transit: 0, cancelled: 0 });
function add(into: Counts, order: MockWholesalerOrder): Counts {
  into.orders += 1;
  const outcome = mockOrderOutcome(order);
  if (outcome) into[outcome] += 1;
  return into;
}

/**
 * Tahlil doirasi: `productId` bilan — o'sha mahsulot; usiz — o'z mahsulotlari. Mahsulot kartasi «Sotuv» mocki kabi
 * faqat sotuvdagi (`ACTIVE`) mahsulot buyurtmalari sanaladi.
 */
function analyticsOf(wholesaler: MockInboundWholesaler, productIds: readonly string[], productId: string | null, from: string, to: string) {
  const active = new Set(db.adminProducts.filter((item) => productIds.includes(item.id) && item.status === 'ACTIVE').map((item) => item.id));
  // Bir buyurtma bir marta (ikki mahsulotli buyurtma — birinchi qatori).
  const seen = new Set<string>();
  const cohort = mockWholesalerOrders().filter((order) => {
    if (order.wholesalerId !== wholesaler.id || !active.has(order.productId)) return false;
    const day = dayOf(order.confirmedAt);
    if (day < from || day > to || seen.has(order.number)) return false;
    seen.add(order.number);
    return true;
  });

  const total = cohort.reduce(add, zero());
  const byRegion = new Map<string | null, Counts>();
  const byWeek = new Map<string, Counts>();
  for (const order of cohort) {
    const region = order.regionCode || null;
    byRegion.set(region, add(byRegion.get(region) ?? zero(), order));
    const week = mondayOf(dayOf(order.confirmedAt));
    byWeek.set(week, add(byWeek.get(week) ?? zero(), order));
  }
  const regionName = (soato: string | null) => (soato ? REGION_TREE.find((item) => item.satoCode === soato)?.name ?? null : null);
  const regions = [...byRegion.entries()]
    .sort(([a, x], [b, y]) => y.orders - x.orders || (a === null ? 1 : b === null ? -1 : a.localeCompare(b)))
    .map(([soato, c]) => ({
      regionSoato: soato, regionName: regionName(soato), orders: c.orders, delivered: c.delivered, refused: c.refused, saleRate: saleRate(c.delivered, c.refused),
    }));

  const weeks: Schemas['WholesalerAnalyticsWeekDto'][] = [];
  for (let monday = mondayOf(from); monday <= to; monday = addDays(monday, 7)) {
    const c = byWeek.get(monday) ?? zero();
    const sunday = addDays(monday, 6);
    weeks.push({
      week: monday, from: monday < from ? from : monday, to: sunday > to ? to : sunday,
      orders: c.orders, delivered: c.delivered, refused: c.refused, saleRate: saleRate(c.delivered, c.refused),
    });
  }

  const operator = new Map<string, number>();
  for (const reject of mockOperatorRejects(mockNow())) {
    if (!productIds.includes(reject.productId) || reject.day < from || reject.day > to) continue;
    operator.set(reject.reason, (operator.get(reject.reason) ?? 0) + 1);
  }
  const counts = REJECT_KEYS.map((reason) => (reason === 'ELCHI_REFUSED' ? total.refused : operator.get(reason) ?? 0));
  const shares = mockWholesalerShares(counts);
  const operatorTotal = counts.reduce((sum, n) => sum + n, 0) - total.refused;

  return {
    from, to, productId,
    total: {
      orders: total.orders, delivered: total.delivered, refused: total.refused, saleRate: saleRate(total.delivered, total.refused),
      inProgress: { warehouse: total.warehouse, transit: total.transit }, cancelled: total.cancelled,
    },
    regions,
    rejectReasons: {
      total: operatorTotal + total.refused, operator: operatorTotal, elchi: total.refused,
      items: REJECT_KEYS.map((reason, index) => ({
        reason, source: reason === 'ELCHI_REFUSED' ? ('ELCHI' as const) : ('OPERATOR' as const), count: counts[index], share: shares[index],
      })),
    },
    weeks,
  };
}

/**
 * Haftalik kesh (backend `WholesalerAnalyticsCache`): bir xil so'rov (optovik × mahsulot × davr) keyingi dushanba
 * 00:00 (Toshkent) gacha bir xil `generatedAt` bilan. Mock bazasiga bog'langan — `resetMockDb()` dan keyin bo'sh.
 */
type Snapshot = Schemas['WholesalerAnalyticsDto'];
const cacheByDb = new WeakMap<object, Map<string, Snapshot>>();
function cached(key: string, build: () => Omit<Snapshot, 'generatedAt' | 'refreshAt'>): Snapshot {
  const cache = cacheByDb.get(db.inbound) ?? new Map<string, Snapshot>();
  cacheByDb.set(db.inbound, cache);
  const now = mockNow();
  const hit = cache.get(key);
  if (hit && Date.parse(hit.refreshAt) > now) return hit;
  const nextMonday = addDays(mondayOf(tashkentDate(now)), 7);
  const snapshot = { ...build(), generatedAt: new Date(now).toISOString(), refreshAt: new Date(`${nextMonday}T00:00:00+05:00`).toISOString() };
  cache.set(key, snapshot);
  return snapshot;
}

// ── BE-98: sotilmayotgan partiyalar ──────────────────────────────────────────────────────────────────────────────

type Notice = { weekStart: string; wholesalerId: string; lotId: string; onHand: number; days: number; createdAt: string };
const noticesByDb = new WeakMap<object, Notice[]>();
function noticesOf(): Notice[] {
  const current = noticesByDb.get(db.inbound) ?? [];
  noticesByDb.set(db.inbound, current);
  return current;
}

/** Bigint ID lar son sifatida (uzunlik, keyin leksik); mock partiya ID si `postavka-mahsulot`. */
const byId = (a: string, b: string) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);

type StaleLot = Schemas['WholesalerStaleLotDto'] & { wholesalerId: string; lastSaleOn: string | null };

/** Sotuvdagi qoldiqli partiya (kabinet hisobi), sotuvsiz kunlar ≥ 90; eng uzoq sotilmagani tepada. */
export function mockStaleLots(wholesaler: MockInboundWholesaler, productId: string | null = null): StaleLot[] {
  const today = tashkentDate(mockNow());
  const orders = mockWholesalerOrders().filter((order) => order.wholesalerId === wholesaler.id);
  const notices = noticesOf();
  const lots = cabinetLots(wholesaler, productId).flatMap((lot): StaleLot[] => {
    if (lot.status !== 'ON_SALE' || lot.onHand <= 0) return [];
    const receivedOn = dayOf(lot.receivedAt);
    const lastSaleAt = mockLastSaleAt(orders, lot.productId);
    const lastSaleOn = lastSaleAt ? dayOf(lastSaleAt) : null;
    const days = daysBetween(lastSaleOn && lastSaleOn > receivedOn ? lastSaleOn : receivedOn, today);
    if (days < STALE_DAYS) return [];
    const line = db.inbound.shipments.find((item) => item.id === lot.shipmentId)?.items.find((item) => item.productId === lot.productId);
    const notified = notices.filter((item) => item.lotId === lot.id).map((item) => item.createdAt).sort().pop() ?? null;
    return [{
      id: lot.id, number: lot.number, stockLotId: lot.expiryDate ? lot.id : null, batch: line?.batch ?? null, productId: lot.productId,
      productName: lot.productName, sku: line?.sku ?? '', variantId: line?.variantId ?? '', receivedAt: lot.receivedAt, lastSaleAt,
      // BE-118: `totalOnHand` — partiyaning omborda turgan jami donasi, `onHand` ga teng (mockda yacheyka bo'laklari yo'q).
      daysWithoutSale: days, onHand: lot.onHand, totalOnHand: lot.onHand, expiryDate: lot.expiryDate, notifiedAt: notified, returnRequest: openReturnRequestOf(lot.id),
      wholesalerId: wholesaler.id, lastSaleOn,
    }];
  });
  return lots.sort((a, b) => b.daysWithoutSale - a.daysWithoutSale || byId(a.wholesalerId, b.wholesalerId) || byId(a.id, b.id));
}

/** Kabinet qatori — ichki maydonlarsiz (optovik, oxirgi sotuv kuni). */
const cabinetView = (lot: StaleLot): Schemas['WholesalerStaleLotDto'] => ({
  id: lot.id, number: lot.number, stockLotId: lot.stockLotId, batch: lot.batch, productId: lot.productId, productName: lot.productName, sku: lot.sku,
  variantId: lot.variantId, receivedAt: lot.receivedAt, lastSaleAt: lot.lastSaleAt, daysWithoutSale: lot.daysWithoutSale, onHand: lot.onHand,
  totalOnHand: lot.totalOnHand, expiryDate: lot.expiryDate, notifiedAt: lot.notifiedAt, returnRequest: lot.returnRequest,
});

/** Xabar matnidagi partiyalar — 5 tasi, qolgani «va yana N ta» (backend `listText`). */
function listText(lots: readonly StaleLot[]) {
  const shown = lots.slice(0, 5).map((lot) => `«${lot.productName || 'Tovar'}» (${lot.number || `#${lot.id}`}, ${lot.onHand} dona, ${lot.daysWithoutSale} kun)`);
  const more = lots.length - shown.length;
  return more > 0 ? `${shown.join('; ')} va yana ${more} ta` : shown.join('; ');
}

/**
 * Haftalik ish (dushanba 09:00 cron va admin «hozir yuborish»): ochiq so'rovi yo'q partiyalar optovik bo'yicha; shu
 * hafta xabar olgan optovik — qayta yozilmaydi; kabinet egasiga `lot_stale_weekly` (SMS yo'q).
 */
function notifyWeek(): Schemas['StaleLotsNotifyResultDto'] {
  const now = mockNow();
  const weekStart = mondayOf(tashkentDate(now));
  const notices = noticesOf();
  let wholesalers = 0;
  let total = 0;
  for (const wholesaler of db.inbound.wholesalers) {
    const lots = mockStaleLots(wholesaler).filter((lot) => !lot.returnRequest);
    if (!lots.length || notices.some((item) => item.wholesalerId === wholesaler.id && item.weekStart === weekStart)) continue;
    const createdAt = new Date(now).toISOString();
    lots.forEach((lot) => notices.push({ weekStart, wholesalerId: wholesaler.id, lotId: lot.id, onHand: lot.onHand, days: lot.daysWithoutSale, createdAt }));
    wholesalers += 1;
    total += lots.length;
    if (!wholesaler.ownerUserId) continue;
    const quantity = lots.reduce((sum, lot) => sum + lot.onHand, 0);
    pushMockNotification({
      userId: wholesaler.ownerUserId, type: 'lot_stale_weekly', isRead: false, createdAt,
      title: `Sotilmayotgan tovar: ${lots.length} ta partiya`,
      body: `${STALE_DAYS} kundan beri sotilmagan ${lots.length} ta partiya, jami ${quantity} dona: ${listText(lots)}. Qaytarib olishni so‘rashingiz mumkin — Qoldiq → Sotilmayotgan tovar.`,
      data: {
        weekStart, staleDays: STALE_DAYS, lotCount: lots.length, quantity, listPath: '/wholesaler/stock/stale-lots',
        lots: lots.slice(0, EVENT_LINES).map((lot) => ({
          lotId: lot.id, lotNumber: lot.number, productId: lot.productId, onHand: lot.onHand, daysWithoutSale: lot.daysWithoutSale, lastSaleOn: lot.lastSaleOn,
          returnRequest: { label: 'Qaytarib olishni so‘rash', method: 'POST', path: `/wholesaler/stock/lots/${lot.id}/return-request` },
        })),
      },
    });
  }
  return { ran: true, weekStart, wholesalers, lots: total };
}

export const wholesalerAnalyticsHandlers: HttpHandler[] = [
  http.get(`${API}/wholesaler/analytics`, ({ request, cookies }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    const productParam = url.searchParams.get('productId');
    const invalid = queryProblems(url, ['from', 'to', 'productId'], (problems) => {
      if (!isDay(from)) problems.push(['from', 'from YYYY-MM-DD sana bo‘lishi kerak']);
      if (!isDay(to)) problems.push(['to', 'to YYYY-MM-DD sana bo‘lishi kerak']);
      if (productParam !== null && !isId(productParam)) problems.push(['productId', 'productId musbat son bo‘lishi kerak']);
    });
    if (invalid) return invalid;
    const start = String(from);
    const end = String(to);
    if (start > end) return fieldFailed('from', 'from to dan keyin bo‘lmasin', 'Davr noto‘g‘ri: from to dan keyin');
    if (daysBetween(start, end) + 1 > MAX_DAYS) return fieldFailed('to', `Davr ${MAX_DAYS} kundan oshmasin`);
    let productIds: string[];
    if (productParam) {
      const { error, product } = ownProduct(wholesaler, productParam);
      if (error) return error;
      productIds = [product.id];
    } else {
      productIds = db.adminProducts.filter((item) => item.shopId === wholesaler.id).map((item) => item.id);
    }
    const productId = productParam || null;
    const key = [wholesaler.id, productId ?? '*', start, end].join('|');
    return ok(cached(key, () => analyticsOf(wholesaler, productIds, productId, start, end)) satisfies Schemas['WholesalerAnalyticsDto']);
  }),

  http.get(`${API}/wholesaler/stock/stale-lots`, ({ request, cookies }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const productParam = url.searchParams.get('productId');
    const invalid = queryProblems(url, ['productId'], (problems) => {
      if (productParam !== null && !isId(productParam)) problems.push(['productId', 'productId musbat son bo‘lishi kerak']);
    });
    if (invalid) return invalid;
    // Boshqa optovik mahsuloti yoki yo'q mahsulot — bo'sh ro'yxat (egalik tekshirilmaydi).
    const items = mockStaleLots(wholesaler, productParam || null).slice(0, STALE_LIMIT).map(cabinetView);
    return ok({ staleDays: STALE_DAYS, items } satisfies Schemas['WholesalerStaleLotsDto']);
  }),

  http.post(`${API}/admin/inventory/stale-lots/notify`, ({ request, cookies }) => {
    const user = currentMockUser(request, cookies);
    if (!user) return fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan');
    if (user.role !== 'ADMIN' && user.role !== 'SUPERADMIN') return fail(403, 'FORBIDDEN', 'Bu bo‘lim admin uchun');
    return ok(notifyWeek() satisfies Schemas['StaleLotsNotifyResultDto']);
  }),
];
