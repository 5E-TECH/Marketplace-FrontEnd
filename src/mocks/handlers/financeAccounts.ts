import { delay, http, HttpResponse, type HttpHandler } from 'msw';
import {
  ACCOUNT_TYPE_ORDER,
  COD_ACCOUNT_ID,
  ELCHI_ACCOUNT_ID,
  HIDDEN,
  MARKUP,
  mockLedger,
  PRODUCTS,
  REFUSAL_FEE,
  TARIFF,
  VISIBLE,
  WHOLESALER_NAME,
  type AccountsScenario,
  type MockAccountType,
  type MockLedger,
  type MockLedgerAccount,
  type MockLedgerEntry,
  type MockLedgerOrder,
} from '../fixtures/financeAccounts';
import { db } from '../db';
import type { MockRemittance } from '../fixtures/financeReconciliation';
import { samplePdf } from '../samplePdf';
import { addDays, API, fail, ok, tashkentDate } from '../utils';
import { currentMockUser } from './auth';
import { mockRemittanceDays } from './financeReconciliation';

/**
 * Moliya hisoblari (FE-42) — backend b0e9ab7 BE-62 aynan (`admin-finance-accounts.controller.ts`,
 * `finance-accounts.service.ts`, `elchi-account.service.ts`):
 *  - `GET accounts` — 7 tur (`FinanceAccountType` tartibida, kesh), `totals.zeroSum`, oxirgi kechki tekshiruv, `type`
 *    WHOLESALER/AFFILIATE bo'lsa egalar sahifasi (balans kamayishi, keyin ID);
 *  - `GET accounts/{type}/{ownerId|-}/entries` — yozuvlar (yangisi birinchi) va jonli MOL-1 (`verification`, filtrsiz);
 *  - `GET elchi-account`, `elchi-account/parcels`, `elchi-account/tariff-gaps`.
 * Rollar — faqat FINANCE va SUPERADMIN (ADMIN ham 403). Noma'lum parametr — 400 «property X should not exist»,
 * class-validator xatolari massiv `message` + `details`; servis xatolari — matn `message`.
 * Taklif (backendda yo'q, `docs/api-taklif/fe-42`): pul izi (§5), eksportlar va oylik akt (§8).
 * Mock dunyosida sotuvchi ID si `U-0102` (boshqa mocklar bilan bir xil) — ega ID si sifatida raqam bilan birga qabul qilinadi.
 * Ssenariy (`mockAccountsScenario`): `diff` | `pilot` | `late` | `missing` (taklif yo'llari 404) | `error` (500) | `slow`.
 */
const BASE = `${API}/admin/finance`;
const VIEW = ['FINANCE', 'SUPERADMIN'];
const SCENARIOS: readonly AccountsScenario[] = ['diff', 'pilot', 'late'];
const OWNER_TYPES: readonly MockAccountType[] = ['WHOLESALER', 'AFFILIATE'];
const STATES: readonly string[] = ['HOLD', 'AVAILABLE', 'REVERSED'];
// BE-118 (`STORAGE_FEE`) va BE-120 (`EARLY_PAYMENT`) jurnallari backend ro'yxatida bor; mock ularni yozmaydi.
const JOURNAL_KINDS = ['ORDER_DELIVERED', 'ORDER_REFUSED', 'ORDER_REVERSAL', 'ELCHI_SETTLEMENT', 'WITHDRAWAL_PAID', 'WHOLESALER_PAID', 'STORAGE_FEE', 'EARLY_PAYMENT'];
const LINE_KINDS = ['WHOLESALER_BASE', 'AFFILIATE_FEE', 'AFFILIATE_MARKUP', 'CALL_CENTER_FEE', 'PLATFORM_SERVICE', 'PLATFORM_MARKUP', 'HIDDEN_DELIVERY', 'REFUSAL_FEE',
  'COD_RECEIVABLE', 'ELCHI_KEPT', 'DELIVERY_ROUNDING', 'WITHDRAWAL', 'WITHDRAWAL_TAX', 'WITHDRAWAL_NET', 'WHOLESALER_PAYOUT', 'STORAGE_FEE', 'EARLY_PAYMENT',
  'EARLY_PAYMENT_FEE'];
const BUCKETS = [
  { bucket: 'D0_2', minDays: 0, maxDays: 2 },
  { bucket: 'D3_7', minDays: 3, maxDays: 7 },
  { bucket: 'D8_PLUS', minDays: 8, maxDays: null },
] as const;
type BucketKey = (typeof BUCKETS)[number]['bucket'];
/** Sverka: yakunlangan kundan 2 kun o'tsa — kechikkan (`LATE_AFTER_DAYS`). */
const LATE_AFTER_DAYS = 2;
const OWNER_ID = /^\d{1,19}$/;
const MOCK_OWNER_ID = /^(\d{1,19}|U-\d{4})$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const SYSTEM_OWNER = '-';
const STALE_MS = 26 * 3_600_000;
const TYPE_INVALID = 'Hisob turi noto‘g‘ri';
const OWNER_INVALID = 'ownerId: tizim hisobi uchun «-», optovik/sotuvchi uchun raqam';
const OWNER_TYPE_REQUIRED = 'ownerId faqat WHOLESALER yoki AFFILIATE bilan';

function guard(request: Request, cookies: Record<string, string>) {
  const user = currentMockUser(request, cookies);
  if (!user) return fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan');
  if (!VIEW.includes(user.role)) return fail(403, 'FORBIDDEN', 'Bu amal uchun ruxsat yetarli emas');
  return null;
}

/** Ruxsat va ssenariy xatosi (sekin / 500). */
async function gate(request: Request, cookies: Record<string, string>): Promise<Response | null> {
  const denied = guard(request, cookies);
  if (denied) return denied;
  const scenario = cookies.mockAccountsScenario;
  if (scenario === 'slow') await delay('infinite');
  if (scenario === 'error') return fail(500, 'INTERNAL_ERROR', 'Server javob bermadi');
  return null;
}

/** Taklif yo'llari: `missing` ssenariysida haqiqiy backend kabi 404 «Cannot GET». */
async function proposalGate(request: Request, cookies: Record<string, string>): Promise<Response | null> {
  const blocked = await gate(request, cookies);
  if (blocked) return blocked;
  if (cookies.mockAccountsScenario === 'missing') {
    const path = new URL(request.url).pathname;
    return HttpResponse.json({ statusCode: 404, message: `Cannot GET ${path}`, errorCode: 'NOT_FOUND' }, { status: 404 });
  }
  return null;
}

/** e2e (FE-82): Elchi puli kelgan posilkalar (buyurtma ID → o'tkazma vaqti) — mock bazaga bog'langan, `resetMockDb` dan keyin bo'sh. */
const remitted = new WeakMap<object, Map<string, string>>();

function ledgerOf(cookies: Record<string, string>): MockLedger {
  const ledger = mockLedger(SCENARIOS.find((item) => item === cookies.mockAccountsScenario) ?? null);
  const overlay = remitted.get(db.reconciliation);
  if (overlay) {
    for (const order of ledger.orders) order.remittedAt = overlay.get(order.id) ?? order.remittedAt;
  }
  return ledger;
}

// ── So'rov tekshiruvi (gateway ValidationPipe: whitelist + forbidNonWhitelisted) ──

type Rule = (value: string, key: string) => string | null;
const integer = (min: number, max?: number): Rule => (value, key) => {
  if (!/^-?\d+$/.test(value)) return `${key} must be an integer number`;
  if (Number(value) < min) return `${key} must not be less than ${min}`;
  if (max !== undefined && Number(value) > max) return `${key} must not be greater than ${max}`;
  return null;
};
const oneOf = (values: readonly string[]): Rule => (value, key) => (values.includes(value) ? null : `${key} must be one of the following values: ${values.join(', ')}`);
const matches = (pattern: RegExp): Rule => (value, key) => (pattern.test(value) ? null : `${key} must match ${String(pattern)} regular expression`);
const maxLength = (max: number): Rule => (value, key) => (value.length <= max ? null : `${key} must be shorter than or equal to ${max} characters`);
const PAGING: Record<string, Rule> = { page: integer(1), limit: integer(1, 100) };

function validate(url: URL, rules: Record<string, Rule>): Response | null {
  const errors: Array<{ field: string; error: string }> = [];
  for (const key of new Set(url.searchParams.keys())) {
    if (!(key in rules)) errors.push({ field: key, error: `property ${key} should not exist` });
  }
  for (const [key, rule] of Object.entries(rules)) {
    const value = url.searchParams.get(key);
    const error = value === null ? null : rule(value, key);
    if (error) errors.push({ field: key, error });
  }
  if (!errors.length) return null;
  return fail(400, 'VALIDATION_ERROR', '', undefined, { message: errors.map((item) => item.error), details: errors });
}

/** Servis xatosi (`BadRequestException` matn bilan). */
const badRequest = (message: string) => fail(400, 'VALIDATION_ERROR', message);

function paging(url: URL, defaultLimit = 20) {
  const page = Number(url.searchParams.get('page') ?? 1);
  const limit = Number(url.searchParams.get('limit') ?? defaultLimit);
  return { page, limit, offset: (page - 1) * limit };
}

const pageOf = <T,>(items: readonly T[], p: { page: number; limit: number; offset: number }) => ({
  items: items.slice(p.offset, p.offset + p.limit), total: items.length, page: p.page, limit: p.limit, totalPages: Math.ceil(items.length / p.limit),
});

const byId = (a: string, b: string) => a.length - b.length || a.localeCompare(b);

// ── Kechki tekshiruv va hisob qatori ──

interface AccountDiffRow {
  accountId: string;
  type: MockAccountType;
  ownerId: string | null;
  hold: number;
  holdSum: number;
  available: number;
  availableSum: number;
  reversedSum: number;
  diff: number;
}

interface Check {
  dto: {
    id: string; startedAt: string; finishedAt: string; ok: boolean; diffAbsTotal: number; stale: boolean; accountDiffCount: number;
    accountDiffs: AccountDiffRow[]; unbalancedJournalCount: number; grossMismatchCount: number; openRemittanceCount: number;
  };
  startedAt: string;
}

function entriesOf(ledger: MockLedger, accountId: string) {
  return ledger.entries.filter((entry) => entry.accountId === accountId);
}

function sums(entries: readonly MockLedgerEntry[]) {
  const sum = (state: string) => entries.filter((entry) => entry.state === state).reduce((total, entry) => total + entry.amount, 0);
  return { holdSum: sum('HOLD'), availableSum: sum('AVAILABLE'), reversedSum: sum('REVERSED') };
}

/** Oxirgi kechki tekshiruv: farqi bor hisoblar (`details.accounts`), farq kamayishi bo'yicha. */
function latestCheck(ledger: MockLedger): Check | null {
  if (!ledger.check) return null;
  const listed = ledger.accounts.flatMap((account): AccountDiffRow[] => {
    const cache = ledger.cache.get(account.id) ?? { hold: 0, available: 0 };
    const { holdSum, availableSum, reversedSum } = sums(entriesOf(ledger, account.id));
    const diff = Math.abs(cache.hold - holdSum) + Math.abs(cache.available - availableSum) + Math.abs(reversedSum);
    return diff ? [{ accountId: account.id, type: account.type, ownerId: account.ownerId || null, hold: cache.hold, holdSum, available: cache.available, availableSum, reversedSum, diff }] : [];
  });
  listed.sort((a, b) => b.diff - a.diff || byId(a.accountId, b.accountId));
  const diffAbsTotal = listed.reduce((total, row) => total + row.diff, 0);
  const finishedAt = ledger.check.finishedAt;
  return {
    startedAt: ledger.check.startedAt,
    dto: {
      id: ledger.check.id, startedAt: ledger.check.startedAt, finishedAt, ok: diffAbsTotal === 0, diffAbsTotal,
      stale: ledger.now - Date.parse(finishedAt) > STALE_MS, accountDiffCount: listed.length, accountDiffs: listed.slice(0, 100),
      unbalancedJournalCount: 0, grossMismatchCount: 0, openRemittanceCount: 0,
    },
  };
}

/** `-Σ ko'zgu` — qaytarish bilan bekor qilingan asl yozuvlar (asl ishorasi bilan). */
const reversedOf = (entries: readonly MockLedgerEntry[]) => 0 - entries.filter((entry) => entry.reversesEntryId).reduce((total, entry) => total + entry.amount, 0);

function accountDto(ledger: MockLedger, account: MockLedgerAccount | null, type: MockAccountType, owner: string, check: Check | null) {
  const cache = account ? ledger.cache.get(account.id) ?? { hold: 0, available: 0 } : { hold: 0, available: 0 };
  let nightlyDiff: number | null = null;
  if (check && account) {
    const listed = check.dto.accountDiffs.find((row) => row.accountId === account.id);
    if (listed) nightlyDiff = listed.diff;
    else if (account.createdAt < check.startedAt) nightlyDiff = 0;
  }
  return {
    accountId: account?.id ?? null, type, ownerId: owner === '' ? null : owner, hold: cache.hold, available: cache.available,
    balance: cache.hold + cache.available, reversed: account ? reversedOf(entriesOf(ledger, account.id)) : 0, feeHeld: 0, nightlyDiff,
    createdAt: account?.createdAt ?? null,
  };
}

function overview(ledger: MockLedger, type: MockAccountType | null, ownerId: string | null, p: ReturnType<typeof paging>) {
  const check = latestCheck(ledger);
  const types = ACCOUNT_TYPE_ORDER.map((item) => {
    const list = ledger.accounts.filter((account) => account.type === item);
    const hold = list.reduce((total, account) => total + (ledger.cache.get(account.id)?.hold ?? 0), 0);
    const available = list.reduce((total, account) => total + (ledger.cache.get(account.id)?.available ?? 0), 0);
    const ownerScoped = OWNER_TYPES.includes(item);
    return {
      type: item, ownerScoped, technical: item === 'COD_CLEARING', accountId: ownerScoped ? null : list.find((account) => account.ownerId === '')?.id ?? null,
      accountCount: list.length, hold, available, balance: hold + available,
      reversed: list.reduce((total, account) => total + reversedOf(entriesOf(ledger, account.id)), 0), feeHeld: 0,
      nightlyDiff: check ? check.dto.accountDiffs.filter((row) => row.type === item).reduce((total, row) => total + row.diff, 0) : null,
    };
  });
  const sum = (key: 'hold' | 'available' | 'balance' | 'reversed') => types.reduce((total, row) => total + row[key], 0);
  let owners = null;
  if (type && OWNER_TYPES.includes(type)) {
    const rows = ledger.accounts
      .filter((account) => account.type === type && (ownerId === null || account.ownerId === ownerId))
      .map((account) => accountDto(ledger, account, type, account.ownerId, check))
      .sort((a, b) => b.balance - a.balance || byId(a.accountId ?? '', b.accountId ?? ''));
    owners = pageOf(rows, p);
  }
  return {
    generatedAt: new Date(ledger.now).toISOString(), types,
    totals: { hold: sum('hold'), available: sum('available'), balance: sum('balance'), reversed: sum('reversed'), zeroSum: sum('balance') === 0 && sum('reversed') === 0 },
    check: check?.dto ?? null, owners,
  };
}

// ── Yozuvlar ──

const newestFirst = (a: MockLedgerEntry, b: MockLedgerEntry) => b.createdAt.localeCompare(a.createdAt) || byId(b.id, a.id);

function entryDto(entry: MockLedgerEntry): Omit<MockLedgerEntry, 'accountId'> {
  const copy: Partial<MockLedgerEntry> = { ...entry };
  delete copy.accountId;
  return copy as Omit<MockLedgerEntry, 'accountId'>;
}

/** Aniq qidiruv → jurnallar: buyurtma ID si yoki raqami (hamma jurnallari) yoki WITHDRAWAL_PAID / WHOLESALER_PAID / STORAGE_FEE / EARLY_PAYMENT manbasi. */
const REFERENCE_JOURNALS: readonly string[] = ['WITHDRAWAL_PAID', 'WHOLESALER_PAID', 'STORAGE_FEE', 'EARLY_PAYMENT'];
function searchJournals(ledger: MockLedger, search: string): Set<string> {
  const orderIds = new Set(ledger.entries.filter((entry) => entry.orderNumber === search && entry.orderId).map((entry) => entry.orderId));
  return new Set(ledger.entries
    .filter((entry) => (entry.orderId !== null && (entry.orderId === search || orderIds.has(entry.orderId)))
      || (REFERENCE_JOURNALS.includes(entry.journalKind) && entry.referenceId === search))
    .map((entry) => entry.journalId));
}

/** Path egasi: `parseAccountOwner` (tizim hisobi — «-», optovik/sotuvchi — raqam; mock dunyosida `U-0102` ham). */
function parseOwner(type: string, ownerId: string): string | Response {
  if (!ACCOUNT_TYPE_ORDER.includes(type as MockAccountType)) return badRequest(TYPE_INVALID);
  if (OWNER_TYPES.includes(type as MockAccountType)) return MOCK_OWNER_ID.test(ownerId) ? ownerId : badRequest(OWNER_INVALID);
  return ownerId === SYSTEM_OWNER ? '' : badRequest(OWNER_INVALID);
}

// ── Elchi hisobi ──

interface Parcel {
  order: MockLedgerOrder;
  finishedAt: string;
  finishedOn: string;
  ageDays: number;
  lateDays: number | null;
  bucket: BucketKey;
  expected: number;
  paid: number;
  remaining: number;
  collected: number;
  fee: number;
  state: 'NOT_REPORTED' | 'PENDING' | 'PARTIAL';
}

const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);

/** Elchi'dan puli kelmagan, qaytarilmagan yetkazilgan posilkalar (sverka taxtasi, hamma yoshda), eskisi birinchi. */
function parcels(ledger: MockLedger): Parcel[] {
  return ledger.orders
    .filter((order) => order.deliveredAt && !order.remittedAt && !order.returnedAt)
    .map((order): Parcel => {
      const finishedAt = order.deliveredAt ?? '';
      const finishedOn = tashkentDate(Date.parse(finishedAt));
      const ageDays = Math.max(0, dayDiff(ledger.today, finishedOn));
      const lateDays = ageDays > LATE_AFTER_DAYS ? ageDays : null;
      const collected = PRODUCTS[order.product].goods + (order.markup ? MARKUP : 0) + VISIBLE[order.point];
      const fee = TARIFF[order.point];
      const expected = collected - fee;
      const paid = order.paid ?? 0;
      return {
        order, finishedAt, finishedOn, ageDays, lateDays, bucket: lateDays === null ? 'D0_2' : lateDays <= 7 ? 'D3_7' : 'D8_PLUS', expected, paid,
        remaining: expected - paid, collected, fee, state: paid > 0 ? 'PARTIAL' : finishedOn === ledger.today ? 'NOT_REPORTED' : 'PENDING',
      };
    })
    .filter((row) => row.remaining > 0)
    .sort((a, b) => a.finishedAt.localeCompare(b.finishedAt) || byId(a.order.id, b.order.id));
}

function parcelDto(row: Parcel) {
  return {
    orderId: row.order.id, orderNumber: row.order.number, shipmentId: `EL-${row.order.id}`, productName: PRODUCTS[row.order.product].name,
    deliveryMode: row.order.point, state: row.state, remittanceItemId: row.state === 'NOT_REPORTED' ? null : String(5000 + Number(row.order.id)),
    finishedAt: row.finishedAt, finishedOn: row.finishedOn, ageDays: row.ageDays, bucket: row.bucket, sverkaDay: addDays(row.finishedOn, 1),
    lateDays: row.lateDays, expectedAmount: row.expected, paidAmount: row.paid, remaining: row.remaining, systemCollected: row.collected, systemElchiFee: row.fee,
  };
}

function elchiBalance(ledger: MockLedger) {
  const account = ledger.accounts.find((item) => item.id === ELCHI_ACCOUNT_ID) ?? null;
  const entries = account ? entriesOf(ledger, account.id) : [];
  const cache = account ? ledger.cache.get(account.id) ?? { hold: 0, available: 0 } : { hold: 0, available: 0 };
  const groups = new Map<string, { lineKind: string; state: string; journals: Set<string>; amount: number }>();
  for (const entry of entries.filter((item) => !item.reversesEntryId)) {
    const key = `${entry.lineKind}:${entry.state}`;
    const group = groups.get(key) ?? { lineKind: entry.lineKind, state: entry.state, journals: new Set<string>(), amount: 0 };
    group.journals.add(entry.journalId);
    group.amount += entry.amount;
    groups.set(key, group);
  }
  const lines = [...groups.values()]
    .map((group) => ({ lineKind: group.lineKind, state: group.state, orders: group.journals.size, amount: group.amount }))
    .sort((a, b) => LINE_KINDS.indexOf(a.lineKind) - LINE_KINDS.indexOf(b.lineKind) || STATES.indexOf(a.state) - STATES.indexOf(b.state));
  const { holdSum, availableSum, reversedSum } = sums(entries);
  return {
    accountId: account?.id ?? null, hold: cache.hold, available: cache.available, reversed: reversedOf(entries), balance: cache.hold + cache.available, lines,
    ok: holdSum === cache.hold && availableSum === cache.available && reversedSum === 0,
  };
}

function elchiAccount(ledger: MockLedger, cookies: Record<string, string>, from: string, to: string) {
  const rows = parcels(ledger);
  const money = (list: readonly Parcel[]) => ({ count: list.length, amount: list.reduce((total, row) => total + row.remaining, 0) });
  const late = rows.filter((row) => row.lateDays !== null);
  const notYetDue = rows.filter((row) => row.state === 'NOT_REPORTED' && addDays(row.finishedOn, 1) > ledger.today);
  const cod = ledger.cache.get(COD_ACCOUNT_ID) ?? { hold: 0, available: 0 };
  const hiddenDeliveryHold = ledger.entries
    .filter((entry) => entry.accountId === ELCHI_ACCOUNT_ID && !entry.reversesEntryId && entry.lineKind === 'HIDDEN_DELIVERY' && entry.state === 'HOLD')
    .reduce((total, entry) => total + entry.amount, 0);
  const codHold = 0 - cod.hold;
  const expected = codHold - hiddenDeliveryHold;
  const outstanding = money(rows).amount;
  const partial = rows.filter((row) => row.paid > 0);
  const partialPaid = { count: partial.length, amount: partial.reduce((total, row) => total + row.paid, 0) };
  return {
    generatedAt: new Date(ledger.now).toISOString(),
    today: ledger.today,
    awaiting: {
      ...money(rows),
      buckets: BUCKETS.map((item) => ({ ...item, late: item.minDays > LATE_AFTER_DAYS, ...money(rows.filter((row) => row.bucket === item.bucket)) })),
      late: money(late),
      notYetDue: money(notYetDue),
    },
    ledger: {
      codHold, hiddenDeliveryHold, expected, orders: rows.length, outstanding, partialPaid, mismatch: { count: 0, expected: 0, paid: 0 },
      resolved: { count: 0, expected: 0, paid: 0 }, other: { count: 0, amount: 0 }, unexplained: expected - (outstanding + partialPaid.amount),
    },
    balance: elchiBalance(ledger),
    transfers: { from, to, days: ledger.entries.length ? mockRemittanceDays(cookies, from, to) : [] },
  };
}

/** Kun oynasi: `to` — bugun, `from` — `to` − 29; `validRange` (from ≤ to, ≤ 366 kun). */
function elchiWindow(url: URL, today: string): [string, string] | Response {
  const to = url.searchParams.get('to') ?? today;
  const from = url.searchParams.get('from') ?? addDays(to, -29);
  if (from > to) return badRequest('from > to');
  if (dayDiff(to, from) + 1 > 366) return badRequest('Davr 366 kundan oshmasin');
  return [from, to];
}

// ── Pul izi (taklif §5) ──

function orderStatus(order: MockLedgerOrder) {
  if (order.collectingSince) return 'PICKING';
  if (order.returnedAt) return 'RETURN_REQUESTED';
  if (order.refusedAt) return order.remittedAt ? 'RETURNED_GRADED' : 'REFUSED';
  if (order.remittedAt) return 'SETTLED';
  return 'DELIVERED';
}

function trail(ledger: MockLedger, order: MockLedgerOrder) {
  const product = PRODUCTS[order.product];
  const accountOf = (id: string) => ledger.accounts.find((account) => account.id === id) ?? null;
  const seller = ledger.accounts.find((account) => account.type === 'AFFILIATE' && account.ownerId === order.sellerId);
  const delivered = Boolean(order.deliveredAt);
  const collected = delivered ? product.goods + (order.markup ? MARKUP : 0) + VISIBLE[order.point] : 0;
  const entries = ledger.entries
    .filter((entry) => entry.orderId === order.id && entry.accountId !== COD_ACCOUNT_ID)
    .sort((a, b) => byId(a.id, b.id))
    .map((entry) => {
      const account = accountOf(entry.accountId);
      return {
        id: entry.id, journalKind: entry.journalKind, account: account?.type ?? 'PLATFORM_SERVICE', ownerId: account?.ownerId || null, ownerName: account?.ownerName ?? null,
        streamCode: account?.type === 'AFFILIATE' ? order.stream : null, lineKind: entry.lineKind, amount: entry.amount, state: entry.state,
        reversesEntryId: entry.reversesEntryId, createdAt: entry.createdAt, availableAt: entry.availableAt, reversedAt: entry.reversedAt,
      };
    });
  const touched = [...new Set(ledger.entries.filter((entry) => entry.orderId === order.id).map((entry) => entry.accountId))]
    .map(accountOf)
    .filter((account): account is MockLedgerAccount => account !== null && OWNER_TYPES.includes(account.type));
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
    balances: touched.map((account) => ({ account: account.type, ownerId: account.ownerId, ownerName: account.ownerName, available: ledger.cache.get(account.id)?.available ?? 0 })),
    receipt: delivered ? { number: order.id === '1071' ? 'CH-0161' : `CH-${order.id.padStart(4, '0')}`, amount: collected, issuedAt: order.deliveredAt ?? '', issuer: 'virtual kassa', fiscalSign: null } : null,
  };
}

const csv = (name: string, lines: string[]) =>
  new HttpResponse(`\uFEFF${lines.join('\r\n')}\r\n`, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"` } });
const pdf = (name: string, lines: string[]) =>
  new Response(samplePdf(lines).buffer as ArrayBuffer, { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${name}"` } });
const FORMAT: Record<string, Rule> = { format: oneOf(['csv', 'pdf']) };

export const financeAccountsHandlers: HttpHandler[] = [
  // Taklif §8: hisoblar eksporti (backendda yo'q)
  http.get(`${BASE}/accounts/export`, async ({ request, cookies }) => {
    const blocked = await proposalGate(request, cookies);
    if (blocked) return blocked;
    const url = new URL(request.url);
    const invalid = validate(url, FORMAT);
    if (invalid) return invalid;
    const ledger = ledgerOf(cookies);
    const rows = ledger.accounts.filter((account) => account.type !== 'COD_CLEARING');
    const format = url.searchParams.get('format') ?? 'csv';
    const name = `hisoblar_${ledger.today}.${format}`;
    if (format === 'pdf') return pdf(name, ['Hisoblar', `${rows.length} hisob`]);
    return csv(name, ['Hisob;Turi;Egasi;Ushlab turilgan;Mavjud', ...rows.map((account) => {
      const cache = ledger.cache.get(account.id) ?? { hold: 0, available: 0 };
      return [account.id, account.type, account.ownerId || '-', cache.hold, cache.available].join(';');
    })]);
  }),

  // BE-62: hisob turlari, egalar sahifasi, kechki tekshiruv
  http.get(`${BASE}/accounts`, async ({ request, cookies }) => {
    const blocked = await gate(request, cookies);
    if (blocked) return blocked;
    const url = new URL(request.url);
    const invalid = validate(url, { ...PAGING, type: oneOf(ACCOUNT_TYPE_ORDER), ownerId: (value, key) => (MOCK_OWNER_ID.test(value) ? null : matches(OWNER_ID)(value, key)) });
    if (invalid) return invalid;
    const type = (url.searchParams.get('type') as MockAccountType | null) ?? null;
    const ownerId = url.searchParams.get('ownerId');
    if (ownerId !== null && !(type && OWNER_TYPES.includes(type))) return badRequest(OWNER_TYPE_REQUIRED);
    return ok(overview(ledgerOf(cookies), type, ownerId, paging(url)));
  }),

  // Taklif §8: hisob yozuvlari eksporti (backendda yo'q)
  http.get(`${BASE}/accounts/:type/:ownerId/entries/export`, async ({ request, cookies, params }) => {
    const blocked = await proposalGate(request, cookies);
    if (blocked) return blocked;
    const owner = parseOwner(String(params.type), String(params.ownerId));
    if (owner instanceof Response) return owner;
    const ledger = ledgerOf(cookies);
    const account = ledger.accounts.find((item) => item.type === params.type && item.ownerId === owner);
    const rows = account ? entriesOf(ledger, account.id).sort(newestFirst) : [];
    return csv(`yozuvlar_${String(params.type)}_${owner || 'tizim'}_${ledger.today}.csv`, ['Yozuv;Buyurtma;Asos;Summa;Holat;Yozilgan;Mavjud bo‘ldi;Teskari',
      ...rows.map((entry) => [entry.id, entry.orderNumber ?? '', entry.lineKind, entry.amount, entry.state, entry.createdAt, entry.availableAt ?? '', entry.reversedAt ?? ''].join(';'))]);
  }),

  // BE-62: hisob yozuvlari va jonli MOL-1
  http.get(`${BASE}/accounts/:type/:ownerId/entries`, async ({ request, cookies, params }) => {
    const blocked = await gate(request, cookies);
    if (blocked) return blocked;
    const type = String(params.type);
    if (!ACCOUNT_TYPE_ORDER.includes(type as MockAccountType)) return badRequest(TYPE_INVALID);
    const url = new URL(request.url);
    const invalid = validate(url, { ...PAGING, state: oneOf(STATES), journalKind: oneOf(JOURNAL_KINDS), from: matches(DAY), to: matches(DAY), search: maxLength(64) });
    if (invalid) return invalid;
    const owner = parseOwner(type, String(params.ownerId));
    if (owner instanceof Response) return owner;
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    if (from && to && from > to) return badRequest('from > to');
    const p = paging(url);
    const ledger = ledgerOf(cookies);
    const account = ledger.accounts.find((item) => item.type === type && item.ownerId === owner) ?? null;
    if (!account) {
      return ok({
        account: accountDto(ledger, null, type as MockAccountType, owner, null),
        verification: { entries: 0, holdSum: 0, availableSum: 0, reversedSum: 0, entriesSum: 0, diff: 0, ok: true },
        ...pageOf([], p),
      });
    }
    const all = entriesOf(ledger, account.id).sort(newestFirst);
    const search = (url.searchParams.get('search') ?? '').trim();
    const journals = search ? searchJournals(ledger, search) : null;
    const state = url.searchParams.get('state');
    const journalKind = url.searchParams.get('journalKind');
    const day = (entry: MockLedgerEntry) => tashkentDate(Date.parse(entry.createdAt));
    const listed = all.filter((entry) => (!state || entry.state === state) && (!journalKind || entry.journalKind === journalKind)
      && (!from || day(entry) >= from) && (!to || day(entry) <= to) && (!journals || journals.has(entry.journalId)));
    const cache = ledger.cache.get(account.id) ?? { hold: 0, available: 0 };
    const { holdSum, availableSum, reversedSum } = sums(all);
    const diff = Math.abs(cache.hold - holdSum) + Math.abs(cache.available - availableSum) + Math.abs(reversedSum);
    return ok({
      account: accountDto(ledger, account, account.type, owner, latestCheck(ledger)),
      verification: { entries: all.length, holdSum, availableSum, reversedSum, entriesSum: all.reduce((total, entry) => total + entry.amount, 0), diff, ok: diff === 0 },
      ...pageOf(listed.map(entryDto), p),
    });
  }),

  // Taklif §5: buyurtma pul izi (backendda yo'q)
  http.get(`${BASE}/orders/:number/trail`, async ({ request, cookies, params }) => {
    const blocked = await proposalGate(request, cookies);
    if (blocked) return blocked;
    const raw = String(params.number).trim().toUpperCase();
    const id = raw.replace(/^L-/, '');
    if (!/^\d{1,12}$/.test(id)) return fail(400, 'VALIDATION_ERROR', 'Buyurtma raqami: L-1071 yoki 1071', undefined, { details: [{ field: 'number', message: 'L-1071 yoki 1071' }] });
    const ledger = ledgerOf(cookies);
    const order = ledger.orders.find((item) => item.id === id);
    if (!order) return fail(404, 'ORDER_NOT_FOUND', 'Buyurtma topilmadi');
    return ok(trail(ledger, order));
  }),

  // Taklif §8: Elchi eksporti (backendda yo'q)
  http.get(`${BASE}/elchi-account/export`, async ({ request, cookies }) => {
    const blocked = await proposalGate(request, cookies);
    if (blocked) return blocked;
    const url = new URL(request.url);
    const invalid = validate(url, { ...FORMAT, day: matches(DAY) });
    if (invalid) return invalid;
    const ledger = ledgerOf(cookies);
    const rows = parcels(ledger);
    const format = url.searchParams.get('format') ?? 'csv';
    const name = `elchi_hisob_${ledger.today}.${format}`;
    if (format === 'pdf') return pdf(name, ['Elchi’dagi pul', `${rows.length} posilka`]);
    return csv(name, ['Buyurtma;Trek;Yakunlandi;Yoshi;Yig‘ilgan;Elchi haqi;Kutiladi', ...rows.map((row) => [row.order.number, `EL-${row.order.id}`, row.finishedAt, row.ageDays, row.collected, row.fee, row.remaining].join(';'))]);
  }),

  // Taklif §8: oylik akt-sverka (PDF, backendda yo'q): `month` — YYYY-MM, kelajak oy — 400.
  http.get(`${BASE}/elchi-account/act`, async ({ request, cookies }) => {
    const blocked = await proposalGate(request, cookies);
    if (blocked) return blocked;
    const month = new URL(request.url).searchParams.get('month') ?? '';
    const ledger = ledgerOf(cookies);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month > ledger.today.slice(0, 7)) {
      return fail(400, 'VALIDATION_ERROR', 'month — YYYY-MM, kelajak emas', undefined, { details: [{ field: 'month', message: 'YYYY-MM' }] });
    }
    const settled = ledger.orders.filter((order) => order.remittedAt && order.remittedAt.slice(0, 7) <= month);
    return pdf(`elchi_akt_${month}.pdf`, ['Elchi bilan akt-sverka', month, `${settled.length} buyurtma`]);
  }),

  // BE-62: Elchi'dan puli kelmagan posilkalar
  http.get(`${BASE}/elchi-account/parcels`, async ({ request, cookies }) => {
    const blocked = await gate(request, cookies);
    if (blocked) return blocked;
    const url = new URL(request.url);
    const invalid = validate(url, { ...PAGING, bucket: oneOf(BUCKETS.map((item) => item.bucket)), search: maxLength(64) });
    if (invalid) return invalid;
    const bucket = url.searchParams.get('bucket');
    const search = (url.searchParams.get('search') ?? '').trim();
    const rows = parcels(ledgerOf(cookies))
      .filter((row) => !bucket || row.bucket === bucket)
      .filter((row) => !search || row.order.id === search || row.order.number === search || `EL-${row.order.id}` === search);
    return ok(pageOf(rows.map(parcelDto), paging(url)));
  }),

  // BE-62 Q78: tarif farqi (mock tarifida farq yo'q — bo'sh sahifa)
  http.get(`${BASE}/elchi-account/tariff-gaps`, async ({ request, cookies }) => {
    const blocked = await gate(request, cookies);
    if (blocked) return blocked;
    const url = new URL(request.url);
    const invalid = validate(url, { ...PAGING, from: matches(DAY), to: matches(DAY), state: oneOf(['MATCHED', 'OPEN']), search: maxLength(64) });
    if (invalid) return invalid;
    const ledger = ledgerOf(cookies);
    const window = elchiWindow(url, ledger.today);
    if (window instanceof Response) return window;
    return ok({
      from: window[0], to: window[1],
      summary: { orders: 0, gapAmount: 0, matched: { count: 0, amount: 0 }, open: { count: 0, amount: 0 }, unknownCount: 0, projectionMismatchCount: 0 },
      ...pageOf([], paging(url)),
    });
  }),

  // BE-62: Elchi hisobi
  http.get(`${BASE}/elchi-account`, async ({ request, cookies }) => {
    const blocked = await gate(request, cookies);
    if (blocked) return blocked;
    const url = new URL(request.url);
    const invalid = validate(url, { from: matches(DAY), to: matches(DAY) });
    if (invalid) return invalid;
    const ledger = ledgerOf(cookies);
    const window = elchiWindow(url, ledger.today);
    if (window instanceof Response) return window;
    return ok(elchiAccount(ledger, cookies, window[0], window[1]));
  }),
];

/**
 * e2e (FE-82 TC4): Elchi hozir eng eski kutilayotgan posilka pulini to'liq o'tkazdi — sverka kuniga (bugun) mos
 * (MATCHED) qator qo'shiladi, posilka «kutilmoqda» dan chiqadi (`elchi-account.awaiting`, `transfers.days`, panel kirimi).
 */
export function addMockElchiTransfer(): { orderId: string; amount: number; day: string; receivedAt: string } {
  const ledger = ledgerOf({});
  const row = parcels(ledger)[0];
  if (!row) throw new Error('Kutilayotgan posilka yo‘q');
  const store = db.reconciliation;
  const receivedAt = new Date(ledger.now).toISOString();
  const product = PRODUCTS[row.order.product];
  const remittance: MockRemittance = {
    id: String(Math.max(0, ...store.remittances.map((item) => Number(item.id) || 0)) + 1), day: ledger.today, receivedAt, orderId: row.order.id,
    shipmentId: `EL-${row.order.id}`, productName: product.name, deliveryMode: row.order.point, weightGrams: product.weight, kind: 'DELIVERED',
    finishedAt: row.finishedAt, elchiStatus: 'paid', collected: row.collected, elchiFee: row.fee, refusalFee: null, marketPaid: row.remaining,
    sysCollected: row.collected, sysFee: row.fee, sysRefusal: null, expected: row.remaining, match: 'MATCHED', resolution: null,
  };
  store.remittances.push(remittance);
  const overlay = remitted.get(store) ?? new Map<string, string>();
  overlay.set(row.order.id, receivedAt);
  remitted.set(store, overlay);
  return { orderId: row.order.id, amount: row.remaining, day: ledger.today, receivedAt };
}
