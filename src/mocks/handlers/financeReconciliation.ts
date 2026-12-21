import { delay, http, HttpResponse, type HttpHandler } from 'msw';
import { db } from '../db';
import {
  at,
  mockReconciliation,
  type CheckScenario,
  type MockCheckItem,
  type MockCheckRun,
  type MockReconciliation,
  type MockRemittance,
  type ReconScenario,
} from '../fixtures/financeReconciliation';
import { samplePdf } from '../samplePdf';
import type { components } from '../../generated/api-types';
import { addDays, API, fail, ok, pageOf, tashkentDate } from '../utils';
import { currentMockUser } from './auth';

/**
 * Elchi sverkasi (FE-19): BE-46 qoidalari — kunlar (faqat o'tkazma kelgan, yangisi birinchi, davr ≤ 366 kun),
 * posilkalar (farqlilari tepada, keyin id kamayishi), farqni izoh bilan yopish (3–1000 belgi; 409 — farq yo'q yoki
 * yopilgan), Elchi bilan tekshiruv (oxirgi; ro'yxat — oxirgi TUGAGAN tekshiruvdan; ishlayotganda 409).
 * BE-25 (14-tur, backend be908a7; avval docs/api-taklif/fe-19-moliya-sverka.md): kun va qatordagi qo'shimcha
 * maydonlar, `state=PARTIAL|LATE`, kutilayotgan kunlar, kechikkanlar, kun eksporti. Kun tarkibi backend kabi: o'tkazmaga
 * kirmagan yetkazilgan posilka kunga `awaiting-<id>` qatori bo'lib qo'shiladi (Elchi ustunlari null); `system*` — faqat
 * o'tkazmadagi posilkalar, `notIncluded*` — kirmaganlar, `systemTotal` — ikkalasi; `diffCount`/`openDiff` — faqat ochiq
 * MISMATCH (qisman — `partialCount`). `page`/`limit`/`search` — backend DTO kabi (`limit` 1–100, `search` ≤ 64; aks
 * holda 400, jim qisqartirilmaydi).
 *
 * Dizayn holatlari: `mockReconScenario` = `partial` | `late` | `mixed` | `many` | `empty` | `error` | `slow`;
 * `mockElchiCheck` = `running` | `none` | `failed` | `truncated` | `unread` | `clean` | `error`.
 */
const BASE = `${API}/admin/finance/reconciliation`;
const VIEW = ['ADMIN', 'FINANCE', 'SUPERADMIN'];
const ACT = ['FINANCE', 'SUPERADMIN'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
type Schemas = components['schemas'];

/** Sahifa so'rovi (backend `page ≥ 1`, `1 ≤ limit ≤ 100`, qidiruv ≤ 64) — aks holda 400, jim qisqartirilmaydi. */
function pageQueryError(url: URL): Response | null {
  const int = (key: string, max = Infinity) => {
    const raw = url.searchParams.get(key);
    if (raw === null) return true;
    const value = Number(raw);
    return Number.isInteger(value) && value >= 1 && value <= max;
  };
  if (!int('page')) return fail(400, 'VALIDATION_ERROR', 'page 1 dan kichik bo‘lmasin', undefined, { details: [{ field: 'page', message: 'page 1 dan kichik bo‘lmasin' }] });
  if (!int('limit', 100)) return fail(400, 'VALIDATION_ERROR', 'limit 1…100', undefined, { details: [{ field: 'limit', message: 'limit 1…100' }] });
  if ((url.searchParams.get('search') ?? '').length > 64) return fail(400, 'VALIDATION_ERROR', 'search 64 belgidan oshmasin', undefined, { details: [{ field: 'search', message: 'search 64 belgidan oshmasin' }] });
  return null;
}
/** «Hozir tekshirish» dan keyin tekshiruv shuncha vaqt «ishlamoqda». */
const MANUAL_RUN_MS = 2_500;

function guard(request: Request, cookies: Record<string, string>, roles = VIEW) {
  const user = currentMockUser(request, cookies);
  if (!user) return { denied: fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan'), user: null };
  if (!roles.includes(user.role)) return { denied: fail(403, 'FORBIDDEN', 'Bu amal moliya uchun'), user: null };
  return { denied: null, user };
}

const RECON: readonly ReconScenario[] = ['partial', 'late', 'mixed', 'many', 'empty'];
const CHECK: readonly CheckScenario[] = ['running', 'none', 'failed', 'truncated', 'unread', 'clean'];
const reconOf = (cookies: Record<string, string>) => RECON.find((item) => item === cookies.mockReconScenario) ?? null;
const checkOf = (cookies: Record<string, string>) => CHECK.find((item) => item === cookies.mockElchiCheck) ?? null;

/** Ssenariy ma'lumoti — mock bazasiga bog'langan (`resetMockDb` dan keyin yangidan). */
const scenarioStores = new WeakMap<object, Map<string, MockReconciliation>>();
function storeOf(cookies: Record<string, string>): MockReconciliation {
  const recon = reconOf(cookies);
  const check = checkOf(cookies);
  if (!recon && !check) return db.reconciliation;
  const stores = scenarioStores.get(db.reconciliation) ?? new Map<string, MockReconciliation>();
  scenarioStores.set(db.reconciliation, stores);
  const key = `${recon}|${check}`;
  const existing = stores.get(key);
  if (existing) return existing;
  const created = mockReconciliation(recon, check);
  stores.set(key, created);
  return created;
}

async function broken(cookies: Record<string, string>, cookie: 'mockReconScenario' | 'mockElchiCheck') {
  if (cookies[cookie] === 'slow') await delay('infinite');
  return cookies[cookie] === 'error' ? fail(500, 'INTERNAL_ERROR', 'Server javob bermadi') : null;
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const commentOf = async (request: Request) => text(((await request.json().catch(() => ({}))) as { comment?: unknown }).comment);

// ── Posilka qatori (BE-46 `remittanceOrdersSql`) ──

const isProblem = (row: MockRemittance) => row.match === 'PARTIAL' || row.match === 'MISMATCH';
const open = (row: MockRemittance) => isProblem(row) && !row.resolution;
function stateOf(row: MockRemittance) {
  if (isProblem(row)) return row.resolution ? 'RESOLVED' : 'DIFF';
  return row.match === 'MATCHED' ? 'MATCHED' : 'PENDING';
}
/** Elchi − tizim (o'tkazma ma'nosida): yetkazilgan — kelgan − kutilgan; rad — kutilgan − ushlangan rad to'lovi. */
function diffOf(row: MockRemittance): number | null {
  if (row.kind === 'REFUSED') return row.refusalFee === null || row.sysRefusal === null || !row.receivedAt ? null : row.sysRefusal - row.refusalFee;
  return row.marketPaid === null ? null : row.marketPaid - row.expected;
}
const elchiTransfer = (row: MockRemittance) => (row.kind === 'REFUSED' ? -(row.refusalFee ?? 0) : row.marketPaid ?? 0);
const systemTransfer = (row: MockRemittance) => (row.kind === 'REFUSED' ? -row.expected : row.expected);
/**
 * Qoldiq (backend `remaining`): ochiq qisman yoki kutilayotgan YETKAZILGAN qatorda kutilgan − o'tkazilgan (≥ 0);
 * `partialRemaining` va kechikkanlar summasi shundan.
 */
function remainingOf(row: MockRemittance): number {
  const waiting = row.kind === 'DELIVERED' && ((open(row) && row.match === 'PARTIAL') || stateOf(row) === 'PENDING');
  return waiting ? Math.max(0, row.expected - (row.marketPaid ?? 0)) : 0;
}

function itemView(row: MockRemittance) {
  // BE-25: o'tkazmaga kirmagan posilka (`awaiting-<id>`) — Elchi ustunlari, holati va vaqti yo'q.
  const elchi = !row.notIncluded;
  return {
    id: elchi ? row.id : `awaiting-${row.orderId}`,
    orderId: row.orderId,
    orderNumber: `L-${row.orderId}`,
    shipmentId: row.shipmentId,
    elchiStatus: elchi ? row.elchiStatus : null,
    kind: row.kind,
    collectedFromCustomer: elchi ? row.collected : null,
    elchiFee: elchi ? row.elchiFee : null,
    marketPaidAmount: elchi ? row.marketPaid : null,
    refusalFee: elchi ? row.refusalFee : null,
    expectedAmount: row.expected,
    diff: elchi ? diffOf(row) : null,
    matchState: row.match,
    state: stateOf(row),
    receivedAt: elchi ? row.receivedAt || null : null,
    resolution: row.resolution ? { comment: row.resolution.comment, by: row.resolution.by, at: row.resolution.at, byName: row.resolution.byName } : null,
    // Backend (be908a7) dagi qo'shimcha maydonlar
    productName: row.productName,
    deliveryMode: row.deliveryMode,
    finishedAt: row.finishedAt,
    systemCollected: row.sysCollected,
    systemElchiFee: row.sysFee,
    systemRefusalFee: row.sysRefusal,
    weightGrams: row.weightGrams,
    lateDays: row.lateDays ?? null,
  } satisfies Schemas['RemittanceItemDto'];
}

/**
 * Kutilayotgan (o'tkazmaga hali kirmagan) posilka — backend kabi: `id` = `awaiting-<orderId>`, holat `PENDING`, Elchi
 * ustunlari o'rnida tizim kutgani; `marketPaidAmount`, `diff`, `receivedAt`, `elchiStatus` — null.
 */
function awaitingItemView(row: MockRemittance) {
  return {
    ...itemView(row),
    id: `awaiting-${row.orderId}`,
    elchiStatus: null,
    collectedFromCustomer: row.sysCollected,
    elchiFee: row.sysFee,
    refusalFee: row.sysRefusal,
    marketPaidAmount: null,
    diff: null,
    matchState: 'PENDING',
    state: 'PENDING' as const,
    receivedAt: null,
    resolution: null,
  } satisfies Schemas['RemittanceItemDto'];
}

const sum = (rows: readonly MockRemittance[], pick: (row: MockRemittance) => number | null) => rows.reduce((total, row) => total + (pick(row) ?? 0), 0);
const isLate = (row: MockRemittance) => Boolean(row.lateDays) && remainingOf(row) > 0;
/** Yig'indi; biror yetkazilgan posilkada fakt yo'q (null) bo'lsa — null (backend: «fakt yetishmasa null»). */
const sumOrNull = (rows: readonly MockRemittance[], pick: (row: MockRemittance) => number | null) =>
  rows.some((row) => row.kind === 'DELIVERED' && pick(row) === null) ? null : sum(rows, pick);

/** Kun (backend `daysIn`): Elchi ustunlari va `system*` — o'tkazmadagi (R) qatorlar, `notIncluded*` — kirmaganlar (U). */
function dayView(day: string, rows: MockRemittance[]) {
  const reported = rows.filter((row) => !row.notIncluded);
  const extra = rows.filter((row) => row.notIncluded);
  const mismatch = rows.filter((row) => open(row) && row.match === 'MISMATCH');
  const partial = rows.filter((row) => open(row) && row.match === 'PARTIAL');
  const late = rows.filter(isLate);
  const count = (state: string) => rows.filter((row) => stateOf(row) === state).length;
  const anyOpen = mismatch.length + partial.length > 0;
  const state = anyOpen ? 'DIFF' : count('PENDING') ? 'PENDING' : count('RESOLVED') ? 'RESOLVED' : 'MATCHED';
  const paid = reported.filter((row) => row.elchiStatus === 'paid' || row.elchiStatus === 'partly_paid').map((row) => row.receivedAt).sort();
  return {
    day,
    state,
    orders: rows.length,
    diffCount: mismatch.length,
    resolvedCount: count('RESOLVED'),
    matchedCount: count('MATCHED'),
    pendingCount: count('PENDING'),
    collected: sum(reported, (row) => row.collected),
    elchiFee: sum(reported, (row) => row.elchiFee),
    refusalFee: sum(reported, (row) => row.refusalFee),
    elchiTotal: sum(reported, elchiTransfer),
    systemTotal: sum(rows, systemTransfer),
    openDiff: sum(mismatch, diffOf),
    transferAt: paid.at(-1) ?? null,
    systemCollected: sumOrNull(reported, (row) => row.sysCollected),
    systemElchiFee: sumOrNull(reported, (row) => row.sysFee),
    systemRefusalFee: sum(reported, (row) => row.sysRefusal),
    notIncludedCount: extra.length,
    notIncludedCollected: sumOrNull(extra, (row) => row.sysCollected),
    notIncludedElchiFee: sumOrNull(extra, (row) => row.sysFee),
    notIncludedExpected: sum(extra, systemTransfer),
    partialCount: partial.length,
    partialRemaining: sum(rows, remainingOf),
    lateCount: late.length,
    lateAmount: sum(late, remainingOf),
    releasedCount: reported.filter((row) => row.kind === 'DELIVERED' && row.match === 'MATCHED').length,
  } satisfies Schemas['RemittanceDayDto'];
}

function matchesFilter(row: MockRemittance, state: string | null) {
  if (!state) return true;
  if (state === 'DIFF') return open(row) && row.match === 'MISMATCH';
  if (state === 'PARTIAL') return open(row) && row.match === 'PARTIAL';
  if (state === 'LATE') return isLate(row);
  return stateOf(row) === state;
}

const sameOrder = (search: string) => (orderId: string, extra: string[] = []) => [orderId, `L-${orderId}`, ...extra].includes(search);

// ── Elchi bilan tekshiruv ──

/** «Hozir tekshirish» bilan boshlangan tekshiruv 2.5 s dan keyin tugaydi: oxirgi natija ko'chadi, yopilgan izohlar ham. */
function settle(store: MockReconciliation, now = Date.now()) {
  const last = store.runs.at(-1);
  if (!last || last.finishedAt || store.manualStartedAt === null || now - store.manualStartedAt < MANUAL_RUN_MS) return;
  const previous = completedRun(store, store.runs.slice(0, -1));
  Object.assign(last, {
    finishedAt: new Date(now).toISOString(), checked: previous?.checked ?? 0, matched: previous?.matched ?? 0, failed: previous?.failed ?? 0,
    alertedAt: null,
  });
  if (previous) {
    store.checkItems.push(...store.checkItems.filter((item) => item.runId === previous.id).map((item): MockCheckItem => ({
      ...item, id: `${item.id}-${last.id}`, runId: last.id, resolution: item.resolution ? { ...item.resolution, carried: true } : null,
    })));
  }
  store.manualStartedAt = null;
}

function completedRun(store: MockReconciliation, runs = store.runs): MockCheckRun | null {
  return [...runs].reverse().find((run) => run.finishedAt && !run.error) ?? null;
}

function runView(store: MockReconciliation, run: MockCheckRun) {
  const items = store.checkItems.filter((item) => item.runId === run.id);
  return {
    ...run,
    diffCount: items.filter((item) => item.state === 'DIFF' && !item.resolution).length,
    resolvedCount: items.filter((item) => item.resolution).length,
  };
}

/** API `ElchiCheckItemDto` (`productName` bilan). Backend kabi: yopilgan farq — `RESOLVED`. */
const checkItemView = (item: MockCheckItem, checkedAt: string) => ({
  ...item,
  state: item.state === 'FAILED' ? 'FAILED' : item.resolution ? 'RESOLVED' : 'DIFF',
  orderNumber: `L-${item.orderId}`,
  checkedAt,
});

/** O'tkazma kunlari (`days`, yangisi birinchi) — FE-42 `elchi-account.transfers.days` ham shu (backend `daysIn`). */
export function mockRemittanceDays(cookies: Record<string, string>, from: string, to: string) {
  const byDay = new Map<string, MockRemittance[]>();
  for (const row of storeOf(cookies).remittances) {
    if (row.day < from || row.day > to) continue;
    byDay.set(row.day, [...(byDay.get(row.day) ?? []), row]);
  }
  return [...byDay.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([day, rows]) => dayView(day, rows));
}

export const financeReconciliationHandlers: HttpHandler[] = [
  http.get(`${BASE}/days`, async ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const failure = await broken(cookies, 'mockReconScenario');
    if (failure) return failure;
    const url = new URL(request.url);
    const from = url.searchParams.get('from') ?? '';
    const to = url.searchParams.get('to') ?? '';
    if (!DAY.test(from) || !DAY.test(to)) return fail(400, 'VALIDATION_ERROR', 'from va to: YYYY-MM-DD');
    if (from > to) return fail(400, 'VALIDATION_ERROR', 'from > to');
    if ((Date.parse(to) - Date.parse(from)) / 86_400_000 + 1 > 366) return fail(400, 'VALIDATION_ERROR', 'Davr 366 kundan oshmasin');
    return ok(mockRemittanceDays(cookies, from, to));
  }),

  http.get(`${BASE}/items`, async ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const failure = await broken(cookies, 'mockReconScenario');
    if (failure) return failure;
    const url = new URL(request.url);
    const day = url.searchParams.get('day');
    const state = url.searchParams.get('state');
    const search = text(url.searchParams.get('search'));
    if (day !== null && !DAY.test(day)) return fail(400, 'VALIDATION_ERROR', 'day: YYYY-MM-DD');
    if (state && !['DIFF', 'RESOLVED', 'MATCHED', 'PENDING', 'PARTIAL', 'LATE'].includes(state)) return fail(400, 'VALIDATION_ERROR', 'state noto‘g‘ri');
    const pageProblem = pageQueryError(url);
    if (pageProblem) return pageProblem;
    // Kunsiz — faqat o'tkazma qatorlari; tartib: ochiq farq, o'tkazmaga kirmaganlar, keyin yangisi (backend kabi).
    const rows = storeOf(cookies).remittances
      .filter((row) => (day ? row.day === day : !row.notIncluded) && matchesFilter(row, state) && (!search || sameOrder(search)(row.orderId, [row.shipmentId])))
      .sort((a, b) => Number(stateOf(b) === 'DIFF') - Number(stateOf(a) === 'DIFF') || Number(Boolean(b.notIncluded)) - Number(Boolean(a.notIncluded)) || Number(b.id) - Number(a.id));
    const page = pageOf(rows.map(itemView), url, 10);
    return ok({ ...page, totalPages: Math.ceil(rows.length / page.limit) });
  }),

  http.post(`${BASE}/items/:id/resolve`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies, ACT);
    if (denied) return denied;
    const comment = await commentOf(request);
    if (comment.length < 3 || comment.length > 1000) return fail(400, 'VALIDATION_ERROR', 'Izoh majburiy (3–1000 belgi)');
    const row = storeOf(cookies).remittances.find((item) => item.id === String(params.id) && !item.notIncluded);
    if (!row) return fail(404, 'NOT_FOUND', 'O‘tkazma qatori topilmadi');
    if (!isProblem(row)) return fail(409, 'CONFLICT', 'Bu qatorda farq yo‘q');
    if (row.resolution) return fail(409, 'CONFLICT', 'Farq allaqachon hal qilingan');
    row.resolution = { comment, by: user.id, byName: user.name, at: new Date().toISOString() };
    return ok(itemView(row));
  }),

  http.get(`${BASE}/elchi-check`, async ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const failure = await broken(cookies, 'mockElchiCheck');
    if (failure) return failure;
    const store = storeOf(cookies);
    settle(store);
    const run = store.runs.at(-1);
    return run ? ok(runView(store, run)) : fail(404, 'NOT_FOUND', 'Elchi tekshiruvi hali bo‘lmagan');
  }),

  http.get(`${BASE}/elchi-check/items`, async ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const failure = await broken(cookies, 'mockElchiCheck');
    if (failure) return failure;
    const store = storeOf(cookies);
    settle(store);
    const url = new URL(request.url);
    const runId = url.searchParams.get('runId');
    const state = url.searchParams.get('state');
    const search = text(url.searchParams.get('search'));
    if (state && !['DIFF', 'RESOLVED', 'FAILED'].includes(state)) return fail(400, 'VALIDATION_ERROR', 'state noto‘g‘ri');
    const run = runId ? store.runs.find((item) => item.id === runId && item.finishedAt) ?? null : completedRun(store);
    if (!run) return ok({ run: null, items: [], total: 0, page: 1, limit: 20, totalPages: 0 });
    const rows = store.checkItems
      .filter((item) => item.runId === run.id)
      .filter((item) => !state || (state === 'FAILED' ? item.state === 'FAILED' : state === 'DIFF' ? item.state === 'DIFF' && !item.resolution : Boolean(item.resolution)))
      .filter((item) => !search || sameOrder(search)(item.orderId, [item.shipmentId]))
      .sort((a, b) => Number(b.state === 'DIFF' && !b.resolution) - Number(a.state === 'DIFF' && !a.resolution) || b.id.localeCompare(a.id, undefined, { numeric: true }));
    const page = pageOf(rows.map((item) => checkItemView(item, run.finishedAt ?? run.startedAt)), url, 20);
    return ok({ run: runView(store, run), ...page, totalPages: Math.ceil(rows.length / page.limit) });
  }),

  http.post(`${BASE}/elchi-check/run`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies, ACT);
    if (denied) return denied;
    const store = storeOf(cookies);
    settle(store);
    const last = store.runs.at(-1);
    if (last && !last.finishedAt) return fail(409, 'CONFLICT', 'Elchi tekshiruvi hozir ishlamoqda');
    const now = Date.now();
    store.runs.push({
      id: String(Math.max(40, ...store.runs.map((run) => Number(run.id))) + 1), date: tashkentDate(now), trigger: 'MANUAL', startedAt: new Date(now).toISOString(),
      finishedAt: null, checked: 0, matched: 0, failed: 0, truncated: false, error: null, alertedAt: null,
    });
    store.manualStartedAt = now;
    return ok({ accepted: true }, 202);
  }),

  http.post(`${BASE}/elchi-check/items/:id/resolve`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies, ACT);
    if (denied) return denied;
    const comment = await commentOf(request);
    if (comment.length < 3 || comment.length > 1000) return fail(400, 'VALIDATION_ERROR', 'Izoh majburiy (3–1000 belgi)');
    const store = storeOf(cookies);
    const item = store.checkItems.find((row) => row.id === String(params.id));
    if (!item) return fail(404, 'NOT_FOUND', 'Tekshiruv qatori topilmadi');
    if (item.state !== 'DIFF') return fail(409, 'CONFLICT', 'Bu qatorda farq yo‘q');
    if (item.resolution) return fail(409, 'CONFLICT', 'Farq allaqachon hal qilingan');
    const newer = store.checkItems.some((row) => row.orderId === item.orderId && Number(row.runId) > Number(item.runId) && row.state === 'DIFF');
    if (newer) return fail(409, 'CONFLICT', 'Posilka qayta tekshirilgan — farqni oxirgi tekshiruv ro‘yxatidan yoping');
    item.resolution = { comment, by: user.id, byName: user.name, at: new Date().toISOString(), carried: false };
    const run = store.runs.find((row) => row.id === item.runId);
    return ok(checkItemView(item, run?.finishedAt ?? new Date().toISOString()));
  }),

  // BE-21 kunlik COD sverkasi: ertasi kuni 09:00 da hisoblanadi; farq bo'lsa moliyaga xabar.
  http.get(`${API}/admin/finance/cod-reconciliation`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies, [...VIEW, 'SUPERVISOR']);
    if (denied) return denied;
    const today = tashkentDate();
    const date = new URL(request.url).searchParams.get('date') ?? addDays(today, -1);
    if (!DAY.test(date)) return fail(400, 'VALIDATION_ERROR', 'date: YYYY-MM-DD');
    const rows = storeOf(cookies).remittances.filter((row) => row.day === date && !row.notIncluded);
    if (date >= today || !rows.length) return fail(404, 'NOT_FOUND', 'Kunlik sverka hali hisoblanmagan');
    const mismatches = rows.filter((row) => row.match === 'MISMATCH');
    return ok({
      date,
      matched: rows.filter((row) => row.match === 'MATCHED').length,
      partial: rows.filter((row) => row.match === 'PARTIAL').length,
      mismatch: mismatches.length,
      pending: rows.filter((row) => row.match === 'PENDING').length,
      expectedTotal: sum(rows, systemTransfer),
      receivedTotal: sum(rows, elchiTransfer),
      mismatches: mismatches.map((row) => ({ orderId: row.orderId, shipmentId: row.shipmentId, elchiStatus: row.elchiStatus, expected: systemTransfer(row), received: elchiTransfer(row), diff: diffOf(row) })),
      computedAt: at(addDays(date, 1), '09:00'),
      alertedAt: mismatches.length ? at(date, '17:21') : null,
    });
  }),

  // Moliya sozlamalari (`GET /admin/finance/settings`, rad to'lovi) — FE-14 `platformSettings` handlerida.

  // ── O'tkazma kutilayotgan kunlar (backend be908a7) ──
  http.get(`${BASE}/awaiting`, async ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const failure = await broken(cookies, 'mockReconScenario');
    if (failure) return failure;
    const url = new URL(request.url);
    const from = url.searchParams.get('from') ?? '';
    const to = url.searchParams.get('to') ?? '';
    if (!DAY.test(from) || !DAY.test(to) || from > to) return fail(400, 'VALIDATION_ERROR', 'from va to: YYYY-MM-DD, from ≤ to');
    if ((Date.parse(to) - Date.parse(from)) / 86_400_000 + 1 > 366) return fail(400, 'VALIDATION_ERROR', 'Davr 366 kundan oshmasin');
    return ok(storeOf(cookies).awaiting.filter((entry) => entry.day >= from && entry.day <= to).map((entry) => {
      const delivered = entry.items.filter((row) => row.kind === 'DELIVERED');
      const late = entry.items.filter(isLate);
      return {
        day: entry.day,
        finishedOn: entry.finishedOn,
        missed: entry.missed,
        orders: entry.items.length,
        delivered: delivered.length,
        refused: entry.items.filter((row) => row.kind === 'REFUSED').length,
        collected: sumOrNull(delivered, (row) => row.sysCollected),
        elchiFee: sumOrNull(delivered, (row) => row.sysFee),
        refusalFee: sum(entry.items, (row) => row.sysRefusal),
        expectedTotal: sum(entry.items, systemTransfer),
        lateCount: late.length,
        lateAmount: sum(late, remainingOf),
      } satisfies Schemas['AwaitingDayDto'];
    }));
  }),

  http.get(`${BASE}/awaiting/items`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const day = url.searchParams.get('day') ?? '';
    if (!DAY.test(day)) return fail(400, 'VALIDATION_ERROR', 'day: YYYY-MM-DD', undefined, { details: [{ field: 'day', message: 'day: YYYY-MM-DD' }] });
    const pageProblem = pageQueryError(url);
    if (pageProblem) return pageProblem;
    const search = text(url.searchParams.get('search'));
    const entry = storeOf(cookies).awaiting.find((item) => item.day === day);
    const rows = (entry?.items ?? [])
      .filter((row) => !search || sameOrder(search)(row.orderId, [row.shipmentId]))
      .sort((a, b) => a.finishedAt.localeCompare(b.finishedAt));
    const page = pageOf(rows.map(awaitingItemView), url, 10);
    return ok({ ...page, totalPages: Math.ceil(rows.length / page.limit) } satisfies Schemas['RemittanceItemPageDto']);
  }),

  // ── Kechikkanlar (backend be908a7) ──
  http.get(`${BASE}/late`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    // Hamma kun: o'tkazma kunlari va kutilayotgan kunlar (backend `/late`).
    const store = storeOf(cookies);
    const late = [...store.remittances, ...store.awaiting.flatMap((entry) => entry.items)].filter(isLate);
    return ok({ count: late.length, amount: sum(late, remainingOf) } satisfies Schemas['LateSummaryDto']);
  }),

  // ── Kun eksporti (backend be908a7) ──
  http.get(`${BASE}/days/:day/export`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const day = String(params.day);
    const url = new URL(request.url);
    const format = url.searchParams.get('format');
    const parts = (url.searchParams.get('parts') ?? '').split(',').filter(Boolean);
    if (!DAY.test(day) || (format !== 'csv' && format !== 'pdf') || !parts.length) return fail(400, 'VALIDATION_ERROR', 'day, format (csv|pdf) va parts kerak');
    if (parts.some((part) => !['items', 'totals', 'diffs'].includes(part))) return fail(400, 'VALIDATION_ERROR', 'parts: items, totals, diffs');
    if (day > tashkentDate()) return fail(400, 'VALIDATION_ERROR', 'Kelajakdagi kun eksport qilinmaydi');
    // Backend: o'tkazma kuni — kun posilkalari, kutilayotgan kun — kutilayotganlar, ma'lumotsiz kun — bo'sh bo'limlar (404 yo'q).
    const store = storeOf(cookies);
    const remitted = store.remittances.filter((row) => row.day === day);
    const rows = remitted.length ? remitted : store.awaiting.find((entry) => entry.day === day)?.items ?? [];
    const name = `sverka_${day}.${format}`;
    if (format === 'pdf') {
      return new Response(samplePdf([`Kunlik sverka ${day}`, `${rows.length} posilka`]).buffer as ArrayBuffer, {
        headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${name}"` },
      });
    }
    const lines = ['Buyurtma;Trek;Yig‘ilgan;Elchi haqi;Rad to‘lovi;O‘tkazma;Sverka', ...rows.map((row) => [`L-${row.orderId}`, row.shipmentId, row.collected, row.elchiFee ?? '', row.refusalFee ?? '', elchiTransfer(row), stateOf(row)].join(';'))];
    return new HttpResponse(`\uFEFF${lines.join('\r\n')}\r\n`, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"` } });
  }),
];

