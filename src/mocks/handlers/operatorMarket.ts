import { http } from 'msw';
import type {
  IndependentOperator,
  OperatorApplication,
  OperatorApplicationDetails,
  OperatorApplicationStatus,
  OperatorEarnings,
  OperatorMovement,
  OperatorRejectReason,
  OperatorWithdrawal,
  OperatorWithdrawalBlockReason,
} from '../../features/operatorMarket/model/operatorMarketTypes';
import { OPERATOR_APPLICATION_STATUSES, OPERATOR_REJECT_REASONS } from '../../features/operatorMarket/model/operatorMarketTypes';
import { withdrawalNet, withdrawalTax } from '../../features/sellerFinance/lib/withdrawalMath';
import {
  INDEPENDENT_OPERATOR_SEEDS,
  MOCK_OPERATOR_CONTRACT,
  MOCK_OPERATOR_CONTRACT_VERSION,
  MOCK_OPERATOR_FEE,
} from '../fixtures/operatorMarket';
import { findMockUser, findMockUserById, isIndependentMockOperator, mockTokenFor, registerMockOperator, type MockAccount } from '../fixtures/users';
import { currentLegalRow, mockNowOf } from '../legalStore';
import { mockNow } from '../mockClock';
import { API, fail, ok, tashkentDate } from '../utils';
import { currentMockUser, sessionCookie } from './auth';
import { consumeRegistrationToken, registrationDigitsOf } from './sellerAuth';
import { extraFields, guard, rejected } from './staff';

/**
 * YaTT operator bozori (FE-57) — taklif docs/api-taklif/fe-57-yatt-operator.md bo'yicha (backendda hali yo'q):
 * - `POST /auth/register/operator` — SMS tokeni, ariza maydonlari, shartnoma va rozilik versiyasi → foydalanuvchi
 *   (`OPERATOR_LEAD`, `operatorKind: INDEPENDENT`), PENDING ariza va sessiya;
 * - `GET /operator/independent/me`, `PUT /operator/independent/application`, `POST /operator/independent/contract`;
 * - ish joyi (`/operator/*`) tasdiqsiz va eski shartnoma bilan — 403 (`OPERATOR_NOT_APPROVED`, `OPERATOR_CONTRACT_OUTDATED`);
 * - admin: `GET /admin/operator-applications`, `GET …/:id`, `POST …/:id/approve`, `POST …/:id/reject`;
 * - operator haqi: `GET /operator/earnings`, `GET /operator/earnings/movements`, `GET|POST /operator/withdrawals` —
 *   sotuvchi balansi bilan bir xil ta'riflar va qoidalar (kuniga 1 ta, kamida 50 000, YaTT — soliq ushlanmaydi).
 * Tekshiruvlar backend uslubida: `forbidNonWhitelisted` (ortiqcha maydon — 400), maydon xatolari `details` da.
 */

const MIN_AMOUNT = 50_000;
const TWO_APPROVAL_ABOVE = 5_000_000;
/** YaTT o'zi soliq to'laydi — platforma ushlab qolmaydi (taklif §7). */
const TAX_PERCENT = 0;
const HOUR = 3_600_000;
const ADMIN_NAME = 'Nodira Karimova';
const FINANCE_NAME = 'Gulnora Saidova';
const PRODUCTS = ['Massajyor «Relax Pro»', 'Smart soat X8', 'Termos 1 l', 'Fen-cho‘tka 3 in 1', 'Simsiz quloqchin Air 3'];

interface MockApplicationRow {
  id: string;
  userId: string;
  status: OperatorApplicationStatus;
  details: OperatorApplicationDetails;
  submittedAt: string;
  resubmissions: number;
  decidedAt: string | null;
  decidedBy: string | null;
  rejectReason: OperatorRejectReason | null;
  rejectComment: string | null;
  contractVersion: string;
  contractAcceptedAt: string;
}

interface MockFeeRow {
  id: string;
  kind: 'FEE' | 'REVERSAL';
  state: 'HOLD' | 'AVAILABLE' | 'REVERSED';
  amount: number;
  at: string;
  orderNumber: string;
  productName: string;
}

interface MockMarketState {
  applications: MockApplicationRow[];
  fees: Map<string, MockFeeRow[]>;
  withdrawals: Map<string, OperatorWithdrawal[]>;
  sequence: number;
}

let state: MockMarketState | null = null;

export function resetMockOperatorMarket(): void {
  state = null;
}

const iso = (time: number) => new Date(time).toISOString();

function seedFees(userId: string, base: number): MockFeeRow[] {
  const at = (hoursAgo: number) => iso(base - hoursAgo * HOUR);
  const fee = (index: number, hoursAgo: number, rowState: MockFeeRow['state']): MockFeeRow => ({
    id: `OF-${userId.slice(2)}-${index.toString()}`, kind: 'FEE', state: rowState, amount: MOCK_OPERATOR_FEE, at: at(hoursAgo),
    orderNumber: `L-${(1400 + index * 7).toString()}`, productName: PRODUCTS[index % PRODUCTS.length],
  });
  if (userId === 'U-5701') {
    // 14 ta o'tkazilgan haq (30–4 kun oldin), 3 tasi ushlab turilgan (0–2 kun), 1 tasi qaytgan buyurtma — teskari yozilgan.
    const available = Array.from({ length: 14 }, (_, index) => fee(index + 1, (30 - index * 2) * 24 + 3, 'AVAILABLE'));
    const hold = [fee(15, 50, 'HOLD'), fee(16, 26, 'HOLD'), fee(17, 5, 'HOLD')];
    const reversed = fee(18, 10 * 24, 'REVERSED');
    const reversal: MockFeeRow = { ...reversed, id: `${reversed.id}-R`, kind: 'REVERSAL', state: 'REVERSED', amount: -MOCK_OPERATOR_FEE, at: at(6 * 24) };
    return [...available, ...hold, reversed, reversal];
  }
  if (userId === 'U-5705') return Array.from({ length: 4 }, (_, index) => fee(index + 1, (20 - index * 3) * 24, 'AVAILABLE'));
  return [];
}

function seedWithdrawals(userId: string, base: number, accountLast4: string): OperatorWithdrawal[] {
  if (userId !== 'U-5701') return [];
  const createdAt = iso(base - 14 * 24 * HOUR);
  return [{
    id: 'owd-5001', amount: 60_000, taxAmount: 0, netAmount: 60_000, status: 'PAID', requiredApprovals: 1,
    approvals: [{ approvedBy: FINANCE_NAME, approvedAt: iso(base - (14 * 24 - 3) * HOUR) }], rejectReason: null, failReason: null,
    createdAt, paidAt: iso(base - (14 * 24 - 20) * HOUR), accountLast4,
  }];
}

/** Namuna vaqtlari birinchi so'rovda «hozir» dan hisoblanadi — e2e `setMockNow` dan keyin ham to'g'ri. */
function current(): MockMarketState {
  if (state) return state;
  const base = mockNow();
  const next: MockMarketState = { applications: [], fees: new Map(), withdrawals: new Map(), sequence: 0 };
  for (const seed of INDEPENDENT_OPERATOR_SEEDS) {
    const submittedAt = iso(base - seed.submittedHoursAgo * HOUR);
    next.applications.push({
      id: `OA-${seed.id.slice(2)}`, userId: seed.id, status: seed.status,
      details: { lastName: seed.lastName, firstName: seed.firstName, ...seed.details },
      submittedAt, resubmissions: 0,
      decidedAt: seed.decidedHoursAgo === null ? null : iso(base - seed.decidedHoursAgo * HOUR),
      decidedBy: seed.decidedHoursAgo === null ? null : ADMIN_NAME,
      rejectReason: seed.rejectReason, rejectComment: seed.rejectComment,
      contractVersion: seed.contractVersion, contractAcceptedAt: submittedAt,
    });
    next.fees.set(seed.id, seedFees(seed.id, base));
    next.withdrawals.set(seed.id, seedWithdrawals(seed.id, base, seed.details.bankAccount.slice(-4)));
  }
  state = next;
  return next;
}

const applicationOf = (userId: string) => current().applications.find((item) => item.userId === userId) ?? null;

/**
 * Lid taqsimoti (FE-56) uchun: YaTT operator bozorda lid ola oladimi — ariza tasdiqlangan, shartnoma amaldagi, hisob
 * bloklanmagan. YaTT operator bo'lmasa (shtatdagi) — `null`. Bozordan chiqish — taqsimot mockida (`leaveMockMarket`).
 */
export function mockMarketAvailability(userId: string): 'ACTIVE' | 'NOT_APPROVED' | 'CONTRACT_OUTDATED' | 'BLOCKED' | null {
  const row = applicationOf(userId);
  if (!row) return null;
  if (findMockUserById(userId)?.isBlocked) return 'BLOCKED';
  if (row.status !== 'APPROVED') return 'NOT_APPROVED';
  return row.contractVersion === MOCK_OPERATOR_CONTRACT_VERSION ? 'ACTIVE' : 'CONTRACT_OUTDATED';
}

/** YaTT operatorlar ro'yxati (ID va ism) — taqsimot mocki katalog va o'z operatorini shu yerdan oladi. */
export const mockIndependentOperatorIds = (): string[] => current().applications.map((item) => item.userId);

/** Bozorga qabul qilingan sana (ariza tasdiqlangan vaqt) — operatorlar katalogi uchun. */
export const mockMarketSince = (userId: string): string | null => applicationOf(userId)?.decidedAt ?? null;

function meView(account: MockAccount, row: MockApplicationRow): IndependentOperator {
  return {
    id: account.id, name: account.name, phone: account.phone, status: row.status, details: { ...row.details },
    submittedAt: row.submittedAt, decidedAt: row.decidedAt, rejectReason: row.rejectReason, rejectComment: row.rejectComment,
    contractVersion: row.contractVersion, contractAcceptedAt: row.contractAcceptedAt,
    contractCurrent: row.contractVersion === MOCK_OPERATOR_CONTRACT_VERSION,
  };
}

function applicationView(row: MockApplicationRow): OperatorApplication {
  const account = findMockUserById(row.userId);
  return {
    id: row.id, userId: row.userId, name: account?.name ?? `${row.details.lastName} ${row.details.firstName}`, phone: account?.phone ?? '',
    status: row.status, details: { ...row.details }, submittedAt: row.submittedAt, resubmissions: row.resubmissions,
    decidedAt: row.decidedAt, decidedBy: row.decidedBy, rejectReason: row.rejectReason, rejectComment: row.rejectComment,
    contractVersion: row.contractVersion,
  };
}

// ── Tekshiruvlar ──

const DETAIL_FIELDS = ['lastName', 'firstName', 'pinfl', 'tin', 'certificateNumber', 'certificateDate', 'bankName', 'bankMfo', 'bankAccount'] as const;
const DIGITS: Partial<Record<(typeof DETAIL_FIELDS)[number], number>> = { pinfl: 14, tin: 9, bankMfo: 5, bankAccount: 20 };
const MAX_LENGTH: Partial<Record<(typeof DETAIL_FIELDS)[number], number>> = { lastName: 60, firstName: 60, certificateNumber: 30, bankName: 120 };

/** Ariza maydonlari (backend DTO `@Matches`, `@MaxLength`, `@IsDateString`): xato bo'lmasa — bo'sh ro'yxat. */
function detailErrors(body: Record<string, unknown>, now: number): Array<{ field: string; error: string }> {
  const errors: Array<{ field: string; error: string }> = [];
  for (const field of DETAIL_FIELDS) {
    const value = body[field];
    if (typeof value !== 'string' || !value.trim()) {
      errors.push({ field, error: `${field} should not be empty` });
      continue;
    }
    const digits = DIGITS[field];
    const max = MAX_LENGTH[field];
    if (digits && !new RegExp(`^\\d{${digits.toString()}}$`).test(value)) errors.push({ field, error: `${field} must be ${digits.toString()} digits` });
    if (max && value.trim().length > max) errors.push({ field, error: `${field} must be shorter than or equal to ${max.toString()} characters` });
    if (field === 'certificateDate') {
      const valid = /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(Date.parse(`${value}T00:00:00Z`)).toISOString().startsWith(value);
      if (!valid) errors.push({ field, error: 'certificateDate must be a valid ISO 8601 date string' });
      else if (value > tashkentDate(now)) errors.push({ field, error: 'certificateDate must not be in the future' });
    }
  }
  return errors;
}

const detailsOf = (body: Record<string, unknown>): OperatorApplicationDetails => ({
  lastName: String(body.lastName).trim(), firstName: String(body.firstName).trim(), pinfl: String(body.pinfl), tin: String(body.tin),
  certificateNumber: String(body.certificateNumber).trim(), certificateDate: String(body.certificateDate), bankName: String(body.bankName).trim(),
  bankMfo: String(body.bankMfo), bankAccount: String(body.bankAccount),
});

const pinflTaken = (pinfl: string, userId: string | null) => current().applications.some((item) => item.details.pinfl === pinfl && item.userId !== userId);
const pinflConflict = () => fail(409, 'PINFL_TAKEN', 'Bu JShShIR bilan operator arizasi allaqachon bor', undefined, { details: [{ field: 'pinfl', error: 'Bu JShShIR bilan ariza bor' }] });

async function bodyOf(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => ({}));
  return typeof body === 'object' && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
}

/** Sahifa so'rovi (`page` ≥ 1, `limit` 1–100) va ruxsat etilgan parametrlar; xato — 400. */
function pageQuery(url: URL, allowed: readonly string[]): { page: number; limit: number } | Response {
  const extra = extraFields(url.searchParams.keys(), allowed);
  if (extra.length) return rejected(extra);
  const errors: Array<{ field: string; error: string }> = [];
  const page = Number(url.searchParams.get('page') ?? 1);
  const limit = Number(url.searchParams.get('limit') ?? 20);
  if (!Number.isInteger(page) || page < 1) errors.push({ field: 'page', error: 'page must not be less than 1' });
  if (!Number.isInteger(limit) || limit < 1) errors.push({ field: 'limit', error: 'limit must not be less than 1' });
  else if (limit > 100) errors.push({ field: 'limit', error: 'limit must not be greater than 100' });
  return errors.length ? rejected(errors) : { page, limit };
}

function paged<T>(items: readonly T[], { page, limit }: { page: number; limit: number }) {
  return { items: items.slice((page - 1) * limit, page * limit), total: items.length, page, limit, totalPages: Math.max(1, Math.ceil(items.length / limit)) };
}

// ── Kim so'rayapti ──

type Independent = { account: MockAccount; row: MockApplicationRow; denied?: undefined } | { denied: Response };

/** YaTT operatorning o'zi: kirmagan — 401, boshqa rol — 403, shtatdagi operator — 403 `NOT_INDEPENDENT_OPERATOR`. */
function independentOf(request: Request, cookies: Record<string, string>): Independent {
  const account = currentMockUser(request, cookies);
  if (!account) return { denied: fail(401, 'UNAUTHENTICATED', 'Token bekor qilingan, qayta tizimga kiring') };
  if (account.role !== 'OPERATOR_LEAD') return { denied: fail(403, 'FORBIDDEN', 'Bu amal uchun ruxsat yetarli emas') };
  const row = isIndependentMockOperator(account) ? applicationOf(account.id) : null;
  if (!row) return { denied: fail(403, 'NOT_INDEPENDENT_OPERATOR', 'Bu bo‘lim faqat YaTT operator uchun') };
  return { account, row };
}

// ── Haq va pul yechish ──

const PENDING_WITHDRAWAL = ['REQUESTED', 'APPROVED', 'PAYING'];

function earningsOf(account: MockAccount, row: MockApplicationRow): OperatorEarnings {
  const fees = current().fees.get(account.id) ?? [];
  const withdrawals = current().withdrawals.get(account.id) ?? [];
  const sum = (items: readonly { amount: number }[]) => items.reduce((total, item) => total + item.amount, 0);
  const feeRows = fees.filter((item) => item.kind === 'FEE');
  const hold = sum(feeRows.filter((item) => item.state === 'HOLD'));
  const paid = sum(withdrawals.filter((item) => item.status === 'PAID'));
  const reserved = sum(withdrawals.filter((item) => PENDING_WITHDRAWAL.includes(item.status)));
  const available = sum(fees.filter((item) => item.state !== 'HOLD')) - paid;
  const withdrawable = Math.max(0, available - reserved);
  const today = tashkentDate(mockNow());
  const requestedToday = withdrawals.some((item) => item.status !== 'REJECTED' && item.status !== 'FAILED' && tashkentDate(Date.parse(item.createdAt)) === today);
  const blockReason: OperatorWithdrawalBlockReason | null = row.status !== 'APPROVED'
    ? 'NOT_APPROVED'
    : requestedToday ? 'DAILY_LIMIT' : withdrawable < MIN_AMOUNT ? 'BELOW_MIN' : null;
  return {
    hold, available, reserved, withdrawable, minAmount: MIN_AMOUNT, taxPercent: TAX_PERCENT, twoApprovalAbove: TWO_APPROVAL_ABOVE, blockReason,
    accrued: sum(fees), paid, soldOrders: feeRows.filter((item) => item.state !== 'REVERSED').length, feePerSale: MOCK_OPERATOR_FEE,
    payout: { bankName: row.details.bankName, bankMfo: row.details.bankMfo, accountLast4: row.details.bankAccount.slice(-4) },
  };
}

function movementsOf(account: MockAccount): OperatorMovement[] {
  const fees: OperatorMovement[] = (current().fees.get(account.id) ?? []).map((item) => ({
    id: item.id, kind: item.kind, state: item.state, amount: item.amount, at: item.at, orderNumber: item.orderNumber, productName: item.productName, withdrawalId: null,
  }));
  const paid: OperatorMovement[] = (current().withdrawals.get(account.id) ?? []).filter((item) => item.status === 'PAID').map((item) => ({
    id: `${item.id}-M`, kind: 'WITHDRAWAL', state: 'PAID', amount: -item.amount, at: item.paidAt ?? item.createdAt, orderNumber: null, productName: null, withdrawalId: item.id,
  }));
  return [...fees, ...paid].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** Sotuvchi so'rovi bilan bir xil rad etish (400 `BUSINESS_RULE_VIOLATION`), sabab kodi — `reason` (taklif §9). */
const ruleViolation = (reason: string, message: string) => fail(400, 'BUSINESS_RULE_VIOLATION', message, undefined, { reason });

// ── Handlerlar ──

const ADMIN_ROLES = ['ADMIN', 'SUPERADMIN'];
const notFound = () => fail(404, 'NOT_FOUND', 'Ariza topilmadi');

export const operatorMarketHandlers = [
  // Shartnoma matni — boshqa huquqiy hujjatlar bilan bir yo'lda (`legalDocumentsHandlers` dan oldin).
  http.get(`${API}/legal/documents/operator-contract`, () => ok(MOCK_OPERATOR_CONTRACT)),

  http.post(`${API}/auth/register/operator`, async ({ request, cookies }) => {
    const body = await bodyOf(request);
    const now = mockNow();
    const allowed = [...DETAIL_FIELDS, 'registrationToken', 'contractVersion', 'consentVersion'];
    const problems = [...detailErrors(body, now), ...extraFields(Object.keys(body), allowed)];
    if (problems.length) return rejected(problems);
    const digits = registrationDigitsOf(body.registrationToken);
    if (!digits) return fail(410, 'REGISTRATION_EXPIRED', 'Ro‘yxat muddati o‘tdi — SMS kodni qaytadan oling');
    if (typeof body.contractVersion !== 'string' || !body.contractVersion || typeof body.consentVersion !== 'string' || !body.consentVersion) {
      return fail(400, 'OFFER_NOT_ACCEPTED', 'Shartnoma va rozilik qabul qilinmagan');
    }
    const consent = currentLegalRow('personal-data-consent', mockNowOf(cookies));
    if (!consent?.sections.length) return fail(409, 'OFFER_NOT_ACCEPTED', 'Rozilik matni hali e’lon qilinmagan — operator ro‘yxati ochilmagan');
    if (body.contractVersion !== MOCK_OPERATOR_CONTRACT_VERSION || body.consentVersion !== consent.version) {
      return fail(400, 'OFFER_NOT_ACCEPTED', 'Operator shartnomasi va rozilikning joriy versiyasini qabul qiling');
    }
    if (findMockUser(digits)) return fail(409, 'PHONE_ALREADY_REGISTERED', 'Bu raqam bilan hisob bor');
    const details = detailsOf(body);
    if (pinflTaken(details.pinfl, null)) return pinflConflict();
    consumeRegistrationToken(body.registrationToken as string);
    const account = registerMockOperator(digits, `${details.lastName} ${details.firstName}`);
    const at = iso(now);
    const market = current();
    market.sequence += 1;
    market.applications.push({
      id: `OA-${(6000 + market.sequence).toString()}`, userId: account.id, status: 'PENDING', details, submittedAt: at, resubmissions: 0,
      decidedAt: null, decidedBy: null, rejectReason: null, rejectComment: null, contractVersion: body.contractVersion, contractAcceptedAt: at,
    });
    market.fees.set(account.id, []);
    market.withdrawals.set(account.id, []);
    return ok({ accessToken: mockTokenFor(account) }, 201, { 'Set-Cookie': sessionCookie(account) });
  }),

  http.get(`${API}/operator/independent/me`, ({ request, cookies }) => {
    const who = independentOf(request, cookies);
    if (who.denied) return who.denied;
    return ok(meView(who.account, who.row));
  }),

  http.put(`${API}/operator/independent/application`, async ({ request, cookies }) => {
    const who = independentOf(request, cookies);
    if (who.denied) return who.denied;
    const body = await bodyOf(request);
    const problems = [...detailErrors(body, mockNow()), ...extraFields(Object.keys(body), DETAIL_FIELDS)];
    if (problems.length) return rejected(problems);
    const { account, row } = who;
    if (row.status !== 'REJECTED') return fail(409, 'APPLICATION_NOT_EDITABLE', 'Ariza tekshiruvda yoki tasdiqlangan — o‘zgartirib bo‘lmaydi');
    const details = detailsOf(body);
    if (pinflTaken(details.pinfl, account.id)) return pinflConflict();
    Object.assign(row, {
      details, status: 'PENDING', submittedAt: iso(mockNow()), resubmissions: row.resubmissions + 1,
      decidedAt: null, decidedBy: null, rejectReason: null, rejectComment: null,
    } satisfies Partial<MockApplicationRow>);
    account.name = `${details.lastName} ${details.firstName}`;
    return ok(meView(account, row));
  }),

  http.post(`${API}/operator/independent/contract`, async ({ request, cookies }) => {
    const who = independentOf(request, cookies);
    if (who.denied) return who.denied;
    const body = await bodyOf(request);
    const problems = [
      ...(typeof body.contractVersion === 'string' && body.contractVersion ? [] : [{ field: 'contractVersion', error: 'contractVersion should not be empty' }]),
      ...extraFields(Object.keys(body), ['contractVersion']),
    ];
    if (problems.length) return rejected(problems);
    if (body.contractVersion !== MOCK_OPERATOR_CONTRACT_VERSION) return fail(400, 'OFFER_NOT_ACCEPTED', 'Shartnomaning joriy versiyasini qabul qiling');
    who.row.contractVersion = MOCK_OPERATOR_CONTRACT_VERSION;
    who.row.contractAcceptedAt = iso(mockNow());
    return ok(meView(who.account, who.row));
  }),

  // Ish joyi: YaTT operator tasdiqlanmaguncha va shartnomaning amaldagi versiyasini qabul qilmaguncha — 403 (taklif §3).
  // Boshqa foydalanuvchi so'rovi keyingi handlerlarga o'tadi.
  http.all(`${API}/operator/*`, ({ request, cookies }) => {
    const path = new URL(request.url).pathname;
    if (path.includes('/operator/independent/')) return undefined;
    const account = currentMockUser(request, cookies);
    if (!account || !isIndependentMockOperator(account)) return undefined;
    const row = applicationOf(account.id);
    if (!row || row.status !== 'APPROVED') return fail(403, 'OPERATOR_NOT_APPROVED', 'Arizangiz hali tasdiqlanmagan — ish joyi yopiq');
    if (row.contractVersion !== MOCK_OPERATOR_CONTRACT_VERSION) return fail(403, 'OPERATOR_CONTRACT_OUTDATED', 'Shartnomaning yangi versiyasini qabul qiling');
    return undefined;
  }),

  http.get(`${API}/operator/earnings`, ({ request, cookies }) => {
    const who = independentOf(request, cookies);
    if (who.denied) return who.denied;
    return ok(earningsOf(who.account, who.row));
  }),

  http.get(`${API}/operator/earnings/movements`, ({ request, cookies }) => {
    const who = independentOf(request, cookies);
    if (who.denied) return who.denied;
    const query = pageQuery(new URL(request.url), ['page', 'limit']);
    if (query instanceof Response) return query;
    return ok(paged(movementsOf(who.account), query));
  }),

  http.get(`${API}/operator/withdrawals`, ({ request, cookies }) => {
    const who = independentOf(request, cookies);
    if (who.denied) return who.denied;
    const query = pageQuery(new URL(request.url), ['page', 'limit']);
    if (query instanceof Response) return query;
    const items = [...(current().withdrawals.get(who.account.id) ?? [])].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return ok(paged(items, query));
  }),

  // Tekshiruv tartibi — sotuvchi so'rovi bilan bir xil: summa → kunlik → yechsa bo'ladigani.
  http.post(`${API}/operator/withdrawals`, async ({ request, cookies }) => {
    const who = independentOf(request, cookies);
    if (who.denied) return who.denied;
    const body = await bodyOf(request);
    const amount = body.amount;
    const problems = [
      ...(typeof amount === 'number' && Number.isInteger(amount) && amount > 0 ? [] : [{ field: 'amount', error: 'amount must be a positive integer' }]),
      ...extraFields(Object.keys(body), ['amount']),
    ];
    if (problems.length) return rejected(problems);
    const value = amount as number;
    const earnings = earningsOf(who.account, who.row);
    if (value < MIN_AMOUNT) return ruleViolation('WITHDRAWAL_BELOW_MIN', `Eng kam so‘rov — ${MIN_AMOUNT.toString()} so‘m (so‘ralgani ${value.toString()})`);
    if (earnings.blockReason === 'DAILY_LIMIT') return ruleViolation('WITHDRAWAL_DAILY_LIMIT', 'Bugun so‘rov yuborilgan: kuniga bitta so‘rov');
    if (value > earnings.withdrawable) {
      return ruleViolation('WITHDRAWAL_OVER_AVAILABLE', `Yechish mumkin bo‘lgan summa ${earnings.withdrawable.toString()} so‘m — so‘ralgani ${value.toString()}`);
    }
    const market = current();
    market.sequence += 1;
    const created: OperatorWithdrawal = {
      id: `owd-${(5100 + market.sequence).toString()}`, amount: value, taxAmount: withdrawalTax(value, TAX_PERCENT), netAmount: withdrawalNet(value, TAX_PERCENT),
      status: 'REQUESTED', requiredApprovals: value > TWO_APPROVAL_ABOVE ? 2 : 1, approvals: [], rejectReason: null, failReason: null,
      createdAt: iso(mockNow()), paidAt: null, accountLast4: who.row.details.bankAccount.slice(-4),
    };
    market.withdrawals.set(who.account.id, [created, ...(market.withdrawals.get(who.account.id) ?? [])]);
    return ok(created, 201);
  }),

  // ── Admin: «Operator bozori» (taklif §6) ──

  http.get(`${API}/admin/operator-applications`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies, ADMIN_ROLES);
    if (denied) return denied;
    const url = new URL(request.url);
    const query = pageQuery(url, ['status', 'page', 'limit']);
    if (query instanceof Response) return query;
    const status = url.searchParams.get('status');
    if (status !== null && !(OPERATOR_APPLICATION_STATUSES as readonly string[]).includes(status)) {
      return rejected([{ field: 'status', error: `status must be one of the following values: ${OPERATOR_APPLICATION_STATUSES.join(', ')}` }]);
    }
    const all = current().applications;
    const counts = Object.fromEntries(OPERATOR_APPLICATION_STATUSES.map((item) => [item, all.filter((row) => row.status === item).length]));
    // Navbat — eng eskisi birinchi; qaror qilinganlar — oxirgi qaror birinchi.
    const items = all
      .filter((row) => !status || row.status === status)
      .sort((a, b) => (a.status === 'PENDING' && b.status === 'PENDING'
        ? Date.parse(a.submittedAt) - Date.parse(b.submittedAt)
        : Date.parse(b.decidedAt ?? b.submittedAt) - Date.parse(a.decidedAt ?? a.submittedAt)))
      .map(applicationView);
    return ok({ ...paged(items, query), counts });
  }),

  http.get(`${API}/admin/operator-applications/:id`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies, ADMIN_ROLES);
    if (denied) return denied;
    const row = current().applications.find((item) => item.id === params.id);
    return row ? ok(applicationView(row)) : notFound();
  }),

  http.post(`${API}/admin/operator-applications/:id/approve`, async ({ request, cookies, params }) => {
    const { denied, actor } = guard(request, cookies, ADMIN_ROLES);
    if (denied) return denied;
    const extra = extraFields(Object.keys(await bodyOf(request)), []);
    if (extra.length) return rejected(extra);
    const row = current().applications.find((item) => item.id === params.id);
    if (!row) return notFound();
    if (row.status !== 'PENDING') return fail(409, 'APPLICATION_NOT_PENDING', 'Ariza allaqachon ko‘rib chiqilgan');
    Object.assign(row, { status: 'APPROVED', decidedAt: iso(mockNow()), decidedBy: actor.name, rejectReason: null, rejectComment: null } satisfies Partial<MockApplicationRow>);
    return ok(applicationView(row));
  }),

  http.post(`${API}/admin/operator-applications/:id/reject`, async ({ request, cookies, params }) => {
    const { denied, actor } = guard(request, cookies, ADMIN_ROLES);
    if (denied) return denied;
    const body = await bodyOf(request);
    const reason = body.reason;
    const comment = typeof body.comment === 'string' ? body.comment.trim() : '';
    const problems = [
      ...((OPERATOR_REJECT_REASONS as readonly unknown[]).includes(reason) ? [] : [{ field: 'reason', error: `reason must be one of the following values: ${OPERATOR_REJECT_REASONS.join(', ')}` }]),
      ...(comment ? [] : [{ field: 'comment', error: 'comment should not be empty' }]),
      ...(comment.length > 500 ? [{ field: 'comment', error: 'comment must be shorter than or equal to 500 characters' }] : []),
      ...extraFields(Object.keys(body), ['reason', 'comment']),
    ];
    if (problems.length) return rejected(problems);
    const row = current().applications.find((item) => item.id === params.id);
    if (!row) return notFound();
    if (row.status !== 'PENDING') return fail(409, 'APPLICATION_NOT_PENDING', 'Ariza allaqachon ko‘rib chiqilgan');
    Object.assign(row, {
      status: 'REJECTED', decidedAt: iso(mockNow()), decidedBy: actor.name, rejectReason: reason as OperatorRejectReason, rejectComment: comment,
    } satisfies Partial<MockApplicationRow>);
    return ok(applicationView(row));
  }),
];
