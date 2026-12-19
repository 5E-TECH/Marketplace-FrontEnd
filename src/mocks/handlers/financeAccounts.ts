import { delay, http, HttpResponse, type HttpHandler } from 'msw';
import {
  AFFILIATE_FEE,
  CALL_CENTER_FEE,
  COD_ACCOUNT_ID,
  ELCHI_ACCOUNT_ID,
  HIDDEN,
  MARKUP,
  MARKUP_AFFILIATE,
  mockLedger,
  PRODUCTS,
  REFUSAL_FEE,
  TARIFF,
  TAX_PERCENT,
  VISIBLE,
  VISIBLE_TYPES,
  WHOLESALER_NAME,
  type AccountsScenario,
  type MockLedger,
  type MockLedgerAccount,
  type MockLedgerEntry,
  type MockLedgerOrder,
} from '../fixtures/financeAccounts';
import { samplePdf } from '../samplePdf';
import { addDays, API, fail, ok, tashkentDate } from '../utils';
import { currentMockUser } from './auth';
import { mockLatestWithdrawal } from './financeWithdrawals';

/**
 * Moliya hisoblari (FE-42) — taklif BE-62 (docs/api-taklif/fe-42-moliya-hisoblar.md) aynan: hisob turlari (§1),
 * hisoblar ro'yxati (§2), hisob yozuvlari (§3), kechki tekshiruv (§4), buyurtma pul izi (§5), Elchi hisob-kitobi (§6),
 * Elchi'dagi posilkalar (§7), eksport (§8). Ruxsat — `/admin/finance/*` kabi: ADMIN, FINANCE, SUPERADMIN.
 * Sahifa so'rovi backend DTO kabi (`page ≥ 1`, `1 ≤ limit ≤ 100`, enumlar) — aks holda 400, jim qisqartirilmaydi.
 * Ssenariy (`mockAccountsScenario`): `diff` | `pilot` | `late` | `missing` (yo'l yo'q — haqiqiy backend kabi 404
 * «Cannot GET») | `error` (500) | `slow`.
 */
const BASE = `${API}/admin/finance`;
const VIEW = ['ADMIN', 'FINANCE', 'SUPERADMIN'];
const SCENARIOS: readonly AccountsScenario[] = ['diff', 'pilot', 'late'];

function guard(request: Request, cookies: Record<string, string>) {
  const user = currentMockUser(request, cookies);
  if (!user) return fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan');
  if (!VIEW.includes(user.role)) return fail(403, 'FORBIDDEN', 'Bu amal moliya uchun');
  return null;
}

/** Ruxsat, ssenariy xatosi va «yo'l yo'q» (haqiqiy backend 404 shakli: `Cannot GET /api/v1/...`). */
async function gate(request: Request, cookies: Record<string, string>): Promise<Response | null> {
  const denied = guard(request, cookies);
  if (denied) return denied;
  const scenario = cookies.mockAccountsScenario;
  if (scenario === 'slow') await delay('infinite');
  if (scenario === 'error') return fail(500, 'INTERNAL_ERROR', 'Server javob bermadi');
  if (scenario === 'missing') {
    const path = new URL(request.url).pathname;
    return HttpResponse.json({ statusCode: 404, message: `Cannot GET ${path}`, errorCode: 'NOT_FOUND' }, { status: 404 });
  }
  return null;
}

const ledgerOf = (cookies: Record<string, string>) => mockLedger(SCENARIOS.find((item) => item === cookies.mockAccountsScenario) ?? null);

function pageParams(url: URL, defaultLimit = 20): { page: number; limit: number } | Response {
  const read = (key: string, fallback: number) => {
    const raw = url.searchParams.get(key);
    if (raw === null) return fallback;
    return /^\d+$/.test(raw) ? Number(raw) : NaN;
  };
  const page = read('page', 1);
  const limit = read('limit', defaultLimit);
  if (!Number.isInteger(page) || page < 1) return fail(400, 'VALIDATION_ERROR', 'page ≥ 1 bo‘lishi kerak', undefined, { details: [{ field: 'page', message: 'page ≥ 1' }] });
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) return fail(400, 'VALIDATION_ERROR', 'limit 1–100 bo‘lishi kerak', undefined, { details: [{ field: 'limit', message: 'limit 1–100' }] });
  return { page, limit };
}

function enumParam<T extends string>(url: URL, key: string, values: readonly T[]): T | undefined | Response {
  const raw = url.searchParams.get(key);
  if (raw === null || raw === '') return undefined;
  return values.includes(raw as T) ? (raw as T) : fail(400, 'VALIDATION_ERROR', `${key}: ${values.join(', ')}`, undefined, { details: [{ field: key, message: `${key}: ${values.join(', ')}` }] });
}

const slice = <T,>(items: readonly T[], page: number, limit: number) => ({
  items: items.slice((page - 1) * limit, page * limit), total: items.length, page, limit, totalPages: Math.max(1, Math.ceil(items.length / limit)),
});

const bucketOf = (entry: MockLedgerEntry) => (entry.state === 'REVERSED' ? entry.stateBeforeReversal ?? 'HOLD' : entry.state);
const viewOf = (entry: MockLedgerEntry) => (entry.reversesEntryId ? 'REVERSED' : bucketOf(entry));
const newestFirst = (a: MockLedgerEntry, b: MockLedgerEntry) => b.createdAt.localeCompare(a.createdAt) || Number(b.id) - Number(a.id);

// ── Hisob qatori (§2) ──

function accountRow(ledger: MockLedger, account: MockLedgerAccount) {
  const entries = ledger.entries.filter((entry) => entry.accountId === account.id);
  const balance = ledger.cache.get(account.id) ?? { hold: 0, available: 0 };
  return {
    id: account.id,
    type: account.type,
    ownerId: account.ownerId,
    ownerName: account.ownerName,
    streamCode: account.streamCode,
    productName: account.productName,
    cardMask: account.cardMask,
    cardSystem: account.cardSystem,
    hold: balance.hold,
    available: balance.available,
    entries: entries.length,
    lastEntryAt: entries.reduce<string | null>((last, entry) => (!last || entry.createdAt > last ? entry.createdAt : last), null),
    lastWithdrawal: account.type === 'AFFILIATE' && entries.length ? mockLatestWithdrawal(account.ownerId) : null,
    openOrders: account.openOrders,
  };
}

const visibleAccounts = (ledger: MockLedger) => ledger.accounts.filter((account) => account.type !== 'COD_CLEARING');
const groupOf = (account: MockLedgerAccount) => (account.type === 'AFFILIATE' ? 'SELLERS' : account.type === 'WHOLESALER' ? 'WHOLESALERS' : 'PLATFORM');

// ── Kechki tekshiruv (§4) — `finance.balance-check.latest` shakli ──

function balanceCheck(ledger: MockLedger) {
  if (!ledger.check) return null;
  const accounts = ledger.accounts.map((account) => {
    const entries = ledger.entries.filter((entry) => entry.accountId === account.id);
    const sum = (bucket: 'HOLD' | 'AVAILABLE') => entries.filter((entry) => bucketOf(entry) === bucket).reduce((total, entry) => total + entry.amount, 0);
    const balance = ledger.cache.get(account.id) ?? { hold: 0, available: 0 };
    return {
      accountId: account.id, type: account.type, ownerId: account.ownerId, hold: balance.hold, holdSum: sum('HOLD'), available: balance.available,
      availableSum: sum('AVAILABLE'), reversedSum: entries.filter((entry) => entry.state === 'REVERSED').reduce((total, entry) => total + entry.amount, 0),
    };
  });
  const diffAbsTotal = accounts.reduce((total, row) => total + Math.abs(row.hold - row.holdSum) + Math.abs(row.available - row.availableSum), 0);
  return {
    id: ledger.check.id, startedAt: ledger.check.startedAt, finishedAt: ledger.check.finishedAt, ok: diffAbsTotal === 0, diffAbsTotal,
    details: { accounts, unbalancedJournals: [], grossMismatch: [], openRemittances: [] },
  };
}

// ── Buyurtma pul izi (§5) ──

function orderStatus(order: MockLedgerOrder) {
  if (order.collectingSince) return 'PICKING';
  if (order.returnedAt) return 'RETURN_REQUESTED';
  if (order.refusedAt) return order.remittedAt ? 'RETURNED_GRADED' : 'REFUSED';
  if (order.remittedAt) return 'SETTLED';
  return 'DELIVERED';
}

function trail(ledger: MockLedger, order: MockLedgerOrder) {
  const product = PRODUCTS[order.product];
  const seller = ledger.accounts.find((account) => account.type === 'AFFILIATE' && account.ownerId === order.sellerId);
  const delivered = Boolean(order.deliveredAt);
  const collected = delivered ? product.goods + (order.markup ? MARKUP : 0) + VISIBLE[order.point] : 0;
  const entries = ledger.entries
    .filter((entry) => entry.orderId === order.id && entry.accountId !== COD_ACCOUNT_ID)
    .sort((a, b) => Number(a.id) - Number(b.id))
    .map((entry) => {
      const account = ledger.accounts.find((item) => item.id === entry.accountId);
      return {
        id: entry.id, journalKind: entry.journalKind, account: account?.type ?? 'PLATFORM_SERVICE', ownerName: account?.ownerName ?? null,
        streamCode: account?.type === 'AFFILIATE' ? order.stream : null, lineKind: entry.lineKind, amount: entry.amount, state: entry.state,
        stateBeforeReversal: entry.stateBeforeReversal, reversesEntryId: entry.reversesEntryId, createdAt: entry.createdAt, availableAt: entry.availableAt,
        reversedAt: entry.reversedAt,
      };
    });
  const touched = [...new Set(ledger.entries.filter((entry) => entry.orderId === order.id).map((entry) => entry.accountId))]
    .map((id) => ledger.accounts.find((account) => account.id === id))
    .filter((account): account is MockLedgerAccount => Boolean(account) && (account?.type === 'AFFILIATE' || account?.type === 'WHOLESALER'));
  return {
    order: {
      id: order.id, number: order.number, status: orderStatus(order), productName: product.name, goodsAmount: product.goods, markup: order.markup ? MARKUP : 0,
      deliveryFee: VISIBLE[order.point], sellerName: seller?.ownerName ?? null, streamCode: order.stream, wholesalerName: WHOLESALER_NAME, deliveryMode: 'PARTIAL',
      deliveryPoint: order.point, weightGrams: product.weight, createdAt: order.createdAt, deliveredAt: order.deliveredAt, refusedAt: order.refusedAt,
      returnedAt: order.returnedAt, remittedAt: order.remittedAt, statusAt: order.collectingSince ?? order.returnedAt ?? order.remittedAt ?? order.deliveredAt ?? order.refusedAt,
    },
    cash: order.collectingSince
      ? null
      : {
        collected, elchiFee: delivered ? TARIFF[order.point] : 0, visibleDelivery: delivered ? VISIBLE[order.point] : 0, hiddenDelivery: delivered ? HIDDEN : 0,
        refusalFee: order.refusedAt ? REFUSAL_FEE : 0, remittance: delivered ? collected - TARIFF[order.point] : -REFUSAL_FEE,
      },
    entries,
    duplicates: order.duplicateAt ? [{ at: order.duplicateAt, eventId: `elchi:sold:${order.id}` }] : [],
    balances: touched.map((account) => ({ accountId: account.id, account: account.type, ownerName: account.ownerName, available: ledger.cache.get(account.id)?.available ?? 0 })),
    receipt: delivered ? { number: order.id === '1071' ? 'CH-0161' : `CH-${order.id.padStart(4, '0')}`, amount: collected, issuedAt: order.deliveredAt ?? '', issuer: 'virtual kassa', fiscalSign: null } : null,
  };
}

// ── Elchi hisob-kitobi (§6, §7) ──

function parcels(ledger: MockLedger) {
  const today = ledger.today;
  return ledger.orders
    .filter((order) => !order.remittedAt && !order.collectingSince && (order.deliveredAt || order.refusedAt))
    .map((order) => {
      const product = PRODUCTS[order.product];
      const finishedAt = order.deliveredAt ?? order.refusedAt ?? '';
      const ageDays = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${tashkentDate(Date.parse(finishedAt))}T00:00:00Z`)) / 86_400_000);
      const delivered = Boolean(order.deliveredAt);
      const collected = delivered ? product.goods + (order.markup ? MARKUP : 0) + VISIBLE[order.point] : 0;
      const elchiFee = delivered ? TARIFF[order.point] : 0;
      const refusalFee = delivered ? 0 : REFUSAL_FEE;
      const expected = collected - elchiFee - refusalFee - (order.paid ?? 0);
      return {
        orderId: order.id, orderNumber: order.number, productName: product.name, productId: product.id, deliveryPoint: order.point,
        kind: delivered ? 'DELIVERED' : 'REFUSED', finishedAt, ageDays, collected, elchiFee, refusalFee, expected, paid: order.paid,
        state: ageDays >= 2 ? 'LATE' : order.paid ? 'PARTIAL' : 'PENDING',
      };
    })
    .sort((a, b) => a.finishedAt.localeCompare(b.finishedAt) || Number(a.orderId) - Number(b.orderId));
}

function elchiAccount(ledger: MockLedger) {
  const rows = parcels(ledger);
  const sum = (list: typeof rows, key: 'collected' | 'elchiFee' | 'refusalFee' | 'expected') => list.reduce((total, row) => total + row[key], 0);
  const bucket = (age: 0 | 1 | 2) => {
    const list = rows.filter((row) => (age === 2 ? row.ageDays >= 2 : row.ageDays === age));
    return {
      bucket: age, finishedOn: addDays(ledger.today, -age), delivered: list.filter((row) => row.kind === 'DELIVERED').length,
      refused: list.filter((row) => row.kind === 'REFUSED').length, collected: sum(list, 'collected'), elchiFee: sum(list, 'elchiFee'),
      refusalFee: sum(list, 'refusalFee'), expected: sum(list, 'expected'),
    };
  };
  const elchi = ledger.cache.get(ELCHI_ACCOUNT_ID) ?? { hold: 0, available: 0 };
  const held = ledger.entries.filter((entry) => entry.accountId === ELCHI_ACCOUNT_ID && entry.state === 'HOLD');
  const settled = ledger.orders.filter((order) => order.deliveredAt && order.remittedAt);
  return {
    asOf: new Date(ledger.now).toISOString(),
    atElchi: {
      amount: sum(rows, 'expected'), parcels: rows.length, delivered: rows.filter((row) => row.kind === 'DELIVERED').length, refused: rows.filter((row) => row.kind === 'REFUSED').length,
      collected: sum(rows, 'collected'), elchiFee: sum(rows, 'elchiFee'), refusalFee: sum(rows, 'refusalFee'),
    },
    byAge: [bucket(0), bucket(1), bucket(2)],
    account: {
      id: ELCHI_ACCOUNT_ID, hold: elchi.hold, available: elchi.available,
      hiddenOrders: held.filter((entry) => entry.lineKind === 'HIDDEN_DELIVERY').length, hiddenAmount: held.filter((entry) => entry.lineKind === 'HIDDEN_DELIVERY').reduce((total, entry) => total + entry.amount, 0),
      refusalOrders: held.filter((entry) => entry.lineKind === 'REFUSAL_FEE').length, refusalAmount: held.filter((entry) => entry.lineKind === 'REFUSAL_FEE').reduce((total, entry) => total + entry.amount, 0),
      perOrder: HIDDEN,
    },
    remitted: settled.length ? { since: ledger.pilotStart, orders: settled.length } : null,
  };
}

/** API shakli: ichki maydonlarsiz (`accountId` — yo'l parametri, `productId` — filtr). */
function entryDto(entry: MockLedgerEntry): Omit<MockLedgerEntry, 'accountId'> {
  const copy: Partial<MockLedgerEntry> = { ...entry };
  delete copy.accountId;
  return copy as Omit<MockLedgerEntry, 'accountId'>;
}

function parcelDto<T extends { productId: string }>(row: T): Omit<T, 'productId'> {
  const copy: Partial<T> = { ...row };
  delete copy.productId;
  return copy as Omit<T, 'productId'>;
}

const csv = (name: string, lines: string[]) =>
  new HttpResponse(`\uFEFF${lines.join('\r\n')}\r\n`, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"` } });
const pdf = (name: string, lines: string[]) =>
  new Response(samplePdf(lines).buffer as ArrayBuffer, { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${name}"` } });

export const financeAccountsHandlers: HttpHandler[] = [
  // §1 Hisob turlari
  http.get(`${BASE}/accounts/summary`, async ({ request, cookies }) => {
    const blocked = await gate(request, cookies);
    if (blocked) return blocked;
    const ledger = ledgerOf(cookies);
    const accounts = visibleAccounts(ledger);
    const withEntries = (list: MockLedgerAccount[]) => list.filter((account) => ledger.entries.some((entry) => entry.accountId === account.id)).length;
    const heldOrders = (ids: Set<string>) => new Set(ledger.entries.filter((entry) => ids.has(entry.accountId) && entry.state === 'HOLD' && entry.journalKind === 'ORDER_DELIVERED').map((entry) => entry.orderId)).size;
    const availableOrders = (ids: Set<string>) => new Set(ledger.entries.filter((entry) => ids.has(entry.accountId) && entry.state === 'AVAILABLE' && entry.journalKind === 'ORDER_DELIVERED').map((entry) => entry.orderId)).size;
    const allIds = new Set(accounts.map((account) => account.id));
    const basis = {
      AFFILIATE: { fee: AFFILIATE_FEE, feeWithMarkup: AFFILIATE_FEE + MARKUP_AFFILIATE },
      WHOLESALER: { prices: [{ name: PRODUCTS.Q.short, amount: PRODUCTS.Q.base }, { name: PRODUCTS.T.short, amount: PRODUCTS.T.base }] },
      CALL_CENTER: { fee: CALL_CENTER_FEE },
      ELCHI: { fee: HIDDEN },
      TAX: { percent: TAX_PERCENT },
      PLATFORM_SERVICE: { refusalFee: REFUSAL_FEE },
    } as const;
    return ok({
      asOf: new Date(ledger.now).toISOString(),
      accounts: accounts.length,
      withEntries: withEntries(accounts),
      heldOrders: heldOrders(allIds),
      availableOrders: availableOrders(allIds),
      types: VISIBLE_TYPES.map((type) => {
        const list = accounts.filter((account) => account.type === type);
        const ids = new Set(list.map((account) => account.id));
        return {
          type, accounts: list.length, withEntries: withEntries(list),
          hold: list.reduce((total, account) => total + (ledger.cache.get(account.id)?.hold ?? 0), 0),
          available: list.reduce((total, account) => total + (ledger.cache.get(account.id)?.available ?? 0), 0),
          heldOrders: heldOrders(ids), availableOrders: availableOrders(ids),
          ownerName: list.length === 1 ? list[0].ownerName : null,
          basis: basis[type as keyof typeof basis] ?? null,
        };
      }),
    });
  }),

  // §8 Eksport (ro'yxat yo'lidan oldin — `/accounts/export` `:id` ga tushmasin)
  http.get(`${BASE}/accounts/export`, async ({ request, cookies }) => {
    const blocked = await gate(request, cookies);
    if (blocked) return blocked;
    const format = enumParam(new URL(request.url), 'format', ['csv', 'pdf'] as const);
    if (format instanceof Response) return format;
    const ledger = ledgerOf(cookies);
    const rows = visibleAccounts(ledger).map((account) => accountRow(ledger, account));
    const name = `hisoblar_${ledger.today}.${format ?? 'csv'}`;
    if (format === 'pdf') return pdf(name, ['Hisoblar', `${rows.length} hisob`]);
    return csv(name, ['Hisob;Turi;Egasi;Ushlab turilgan;Mavjud;Yozuvlar', ...rows.map((row) => [row.id, row.type, row.ownerName ?? '', row.hold, row.available, row.entries].join(';'))]);
  }),

  // §2 Hisoblar ro'yxati
  http.get(`${BASE}/accounts`, async ({ request, cookies }) => {
    const blocked = await gate(request, cookies);
    if (blocked) return blocked;
    const url = new URL(request.url);
    const paging = pageParams(url);
    if (paging instanceof Response) return paging;
    const group = enumParam(url, 'group', ['SELLERS', 'WHOLESALERS', 'PLATFORM'] as const);
    if (group instanceof Response) return group;
    const entries = enumParam(url, 'entries', ['WITH', 'WITHOUT'] as const);
    if (entries instanceof Response) return entries;
    const sort = enumParam(url, 'sort', ['available', '-available'] as const);
    if (sort instanceof Response) return sort;
    const search = (url.searchParams.get('search') ?? '').trim().toLocaleLowerCase('uz');
    if (search.length > 64) return fail(400, 'VALIDATION_ERROR', 'search 64 belgidan oshmasin', undefined, { details: [{ field: 'search', message: 'search ≤ 64' }] });
    const ledger = ledgerOf(cookies);
    const rows = visibleAccounts(ledger)
      .filter((account) => !search || account.ownerId.toLocaleLowerCase('uz') === search || [account.ownerName, account.streamCode, account.cardMask?.slice(-4)].some((value) => value?.toLocaleLowerCase('uz').includes(search)))
      .map((account) => ({ account, row: accountRow(ledger, account) }));
    const inGroup = rows.filter(({ account }) => groupOf(account) === (group ?? 'SELLERS'));
    const filtered = inGroup.filter(({ row }) => !entries || (entries === 'WITH' ? row.entries > 0 : row.entries === 0));
    const direction = sort === 'available' ? 1 : -1;
    filtered.sort((a, b) => direction * (a.row.available - b.row.available) || b.row.hold - a.row.hold || String(a.row.ownerName).localeCompare(String(b.row.ownerName)) || Number(a.row.id) - Number(b.row.id));
    const items = filtered.map(({ row }) => row);
    return ok({
      ...slice(items, paging.page, paging.limit),
      counts: {
        SELLERS: rows.filter(({ account }) => groupOf(account) === 'SELLERS').length,
        WHOLESALERS: rows.filter(({ account }) => groupOf(account) === 'WHOLESALERS').length,
        PLATFORM: rows.filter(({ account }) => groupOf(account) === 'PLATFORM').length,
        WITH: inGroup.filter(({ row }) => row.entries > 0).length,
        WITHOUT: inGroup.filter(({ row }) => row.entries === 0).length,
      },
      totals: { hold: items.reduce((total, row) => total + row.hold, 0), available: items.reduce((total, row) => total + row.available, 0) },
    });
  }),

  // §8 Hisob yozuvlari eksporti
  http.get(`${BASE}/accounts/:id/entries/export`, async ({ request, cookies, params }) => {
    const blocked = await gate(request, cookies);
    if (blocked) return blocked;
    const ledger = ledgerOf(cookies);
    const account = visibleAccounts(ledger).find((item) => item.id === String(params.id));
    if (!account) return fail(404, 'ACCOUNT_NOT_FOUND', 'Hisob topilmadi');
    const rows = ledger.entries.filter((entry) => entry.accountId === account.id).sort(newestFirst);
    return csv(`yozuvlar_${account.id}_${ledger.today}.csv`, ['Yozuv;Buyurtma;Asos;Summa;Holat;Yozilgan;Mavjud bo‘ldi;Teskari', ...rows.map((entry) => [entry.id, entry.orderNumber ?? '', entry.lineKind, entry.amount, viewOf(entry), entry.createdAt, entry.availableAt ?? '', entry.reversedAt ?? ''].join(';'))]);
  }),

  // §3 Hisob yozuvlari
  http.get(`${BASE}/accounts/:id/entries`, async ({ request, cookies, params }) => {
    const blocked = await gate(request, cookies);
    if (blocked) return blocked;
    const url = new URL(request.url);
    const paging = pageParams(url);
    if (paging instanceof Response) return paging;
    const view = enumParam(url, 'view', ['HOLD', 'AVAILABLE', 'REVERSED'] as const);
    if (view instanceof Response) return view;
    const ledger = ledgerOf(cookies);
    const account = visibleAccounts(ledger).find((item) => item.id === String(params.id));
    if (!account) return fail(404, 'ACCOUNT_NOT_FOUND', 'Hisob topilmadi');
    const all = ledger.entries.filter((entry) => entry.accountId === account.id).sort(newestFirst);
    const count = (value: string) => all.filter((entry) => viewOf(entry) === value).length;
    const sum = (value: string) => all.filter((entry) => viewOf(entry) === value).reduce((total, entry) => total + entry.amount, 0);
    const breakdown = new Map<string, { bucket: 'HOLD' | 'AVAILABLE'; amount: number; count: number }>();
    for (const entry of all) {
      const key = `${bucketOf(entry)}:${entry.amount}`;
      const row = breakdown.get(key) ?? { bucket: bucketOf(entry), amount: entry.amount, count: 0 };
      row.count += 1;
      breakdown.set(key, row);
    }
    const listed = view ? all.filter((entry) => viewOf(entry) === view) : all;
    return ok({
      account: accountRow(ledger, account),
      counts: { ALL: all.length, HOLD: count('HOLD'), AVAILABLE: count('AVAILABLE'), REVERSED: count('REVERSED') },
      sums: { HOLD: sum('HOLD'), AVAILABLE: sum('AVAILABLE'), REVERSED: sum('REVERSED') },
      breakdown: [...breakdown.values()],
      ...slice(listed.map(entryDto), paging.page, paging.limit),
    });
  }),

  // §4 Kechki tekshiruv
  http.get(`${BASE}/balance-check`, async ({ request, cookies }) => {
    const blocked = await gate(request, cookies);
    if (blocked) return blocked;
    return ok(balanceCheck(ledgerOf(cookies)));
  }),

  // §5 Buyurtma pul izi
  http.get(`${BASE}/orders/:number/trail`, async ({ request, cookies, params }) => {
    const blocked = await gate(request, cookies);
    if (blocked) return blocked;
    const raw = String(params.number).trim().toUpperCase();
    const id = raw.replace(/^L-/, '');
    if (!/^\d{1,12}$/.test(id)) return fail(400, 'VALIDATION_ERROR', 'Buyurtma raqami: L-1071 yoki 1071', undefined, { details: [{ field: 'number', message: 'L-1071 yoki 1071' }] });
    const ledger = ledgerOf(cookies);
    const order = ledger.orders.find((item) => item.id === id);
    if (!order) return fail(404, 'ORDER_NOT_FOUND', 'Buyurtma topilmadi');
    return ok(trail(ledger, order));
  }),

  // §8 Elchi eksporti
  http.get(`${BASE}/elchi-account/export`, async ({ request, cookies }) => {
    const blocked = await gate(request, cookies);
    if (blocked) return blocked;
    const format = enumParam(new URL(request.url), 'format', ['csv', 'pdf'] as const);
    if (format instanceof Response) return format;
    const ledger = ledgerOf(cookies);
    const rows = parcels(ledger);
    const name = `elchi_hisob_${ledger.today}.${format ?? 'csv'}`;
    if (format === 'pdf') return pdf(name, ['Elchi’dagi pul', `${rows.length} posilka`]);
    return csv(name, ['Buyurtma;Trek;Yakunlandi;Yoshi;Yig‘ilgan;Elchi haqi;Rad to‘lovi;Kutiladi', ...rows.map((row) => [row.orderNumber, `EL-${row.orderId}`, row.finishedAt, row.ageDays, row.collected, row.elchiFee, row.refusalFee, row.expected].join(';'))]);
  }),

  // §8 Oylik akt-sverka (PDF): `month` — YYYY-MM, kelajak oy — 400.
  http.get(`${BASE}/elchi-account/act`, async ({ request, cookies }) => {
    const blocked = await gate(request, cookies);
    if (blocked) return blocked;
    const month = new URL(request.url).searchParams.get('month') ?? '';
    const ledger = ledgerOf(cookies);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month > ledger.today.slice(0, 7)) {
      return fail(400, 'VALIDATION_ERROR', 'month — YYYY-MM, kelajak emas', undefined, { details: [{ field: 'month', message: 'YYYY-MM' }] });
    }
    const settled = ledger.orders.filter((order) => order.remittedAt && order.remittedAt.slice(0, 7) <= month);
    return pdf(`elchi_akt_${month}.pdf`, ['Elchi bilan akt-sverka', month, `${settled.length} buyurtma`]);
  }),

  // §6 Elchi hisob-kitobi
  http.get(`${BASE}/elchi-account`, async ({ request, cookies }) => {
    const blocked = await gate(request, cookies);
    if (blocked) return blocked;
    return ok(elchiAccount(ledgerOf(cookies)));
  }),

  // §7 Elchi'dagi posilkalar
  http.get(`${BASE}/elchi-account/parcels`, async ({ request, cookies }) => {
    const blocked = await gate(request, cookies);
    if (blocked) return blocked;
    const url = new URL(request.url);
    const paging = pageParams(url, 10);
    if (paging instanceof Response) return paging;
    const tab = enumParam(url, 'tab', ['DELIVERED', 'REFUSED', 'LATE'] as const);
    if (tab instanceof Response) return tab;
    const finishedOn = url.searchParams.get('finishedOn');
    if (finishedOn && !/^\d{4}-\d{2}-\d{2}$/.test(finishedOn)) return fail(400, 'VALIDATION_ERROR', 'finishedOn — YYYY-MM-DD', undefined, { details: [{ field: 'finishedOn', message: 'YYYY-MM-DD' }] });
    const productId = url.searchParams.get('productId');
    const search = (url.searchParams.get('search') ?? '').trim().toUpperCase();
    const ledger = ledgerOf(cookies);
    const all = parcels(ledger)
      .filter((row) => !productId || row.productId === productId)
      .filter((row) => !finishedOn || tashkentDate(Date.parse(row.finishedAt)) === finishedOn)
      .filter((row) => !search || [row.orderNumber, row.orderId, `EL-${row.orderId}`].some((value) => value.toUpperCase() === search || value.toUpperCase().includes(search)));
    const ofTab = (value: string | undefined) => all.filter((row) => !value || (value === 'LATE' ? row.state === 'LATE' : row.kind === value));
    return ok({
      ...slice(ofTab(tab).map(parcelDto), paging.page, paging.limit),
      counts: { ALL: all.length, DELIVERED: ofTab('DELIVERED').length, REFUSED: ofTab('REFUSED').length, LATE: ofTab('LATE').length },
      products: [{ id: PRODUCTS.Q.id, name: PRODUCTS.Q.name }, { id: PRODUCTS.T.id, name: PRODUCTS.T.name }],
    });
  }),
];
