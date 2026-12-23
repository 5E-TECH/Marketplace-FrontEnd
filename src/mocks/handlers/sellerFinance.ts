import { http } from 'msw';
import type {
  BalanceMovement,
  BalanceMovementState,
  PayoutCard,
  PayoutCardInfo,
  SellerBalance,
  Withdrawal,
} from '../../features/sellerFinance/model/sellerFinanceTypes';
import {
  feeMovement,
  scenarioSeed,
  sellerFinanceScenarioOf,
  withdrawalMovement,
  withdrawalOf,
  type SellerFinanceScenario,
} from '../fixtures/sellerFinance';
import type { MockAccount } from '../fixtures/users';
import { addDays, API, fail, ok, pageOf, seeded, tashkentDate } from '../utils';
import { currentMockUser } from './auth';
import { baseSellerStatsDaily, sellerStatsDaily, statsTotals } from './affiliate';
import { mockRepeatShareMovements } from './repeatPurchase';
import { mockSellerRegisteredAt, mockSellerSelfEmployed } from './sellerProfile';

/**
 * Sotuvchi balansi va pul yechish (FE-07): BE-23 `affiliate/balance`, `affiliate/withdrawals`, BE-32 `affiliate/payout-card`
 * — backend qoidalari va matnlari aynan (`withdrawal.service.ts`); taklif — `affiliate/balance/movements`, kvitansiya.
 *
 * Balans statistikaning o'sha qatorlaridan (`sellerStatsDaily`): ushlab turilgan = Σ `incomeHold`, mavjud =
 * Σ `incomeAvailable` − to'langan so'rovlar. Namunalar — `mockSellerFinance` cookie (fixtures/sellerFinance.ts).
 * Karta: `mockPayoutCard=pilot` — kartani ulash o'chiq (`enabled: false`, sessiya 503), `provider-error` — 502.
 */

const MIN_AMOUNT = 50_000;
const TAX_PERCENT = 1;
const TWO_APPROVAL_ABOVE = 5_000_000;
const DAY = 86_400_000;

/** Mock soati: e2e dizayn lahzasini qo'yadi (14.01.2027, 14:37) — «bugun so'rov bor» shu soat bo'yicha. */
let nowOverride: number | null = null;
const mockNow = () => nowOverride ?? Date.now();

export function setMockSellerFinanceNow(value: number | null): void {
  nowOverride = value;
}

interface FinanceState {
  withdrawals: Withdrawal[];
  card: PayoutCard | null;
  /** Namuna haq yozuvlari; jonli mockda — statistikadan har safar quriladi. */
  movements: BalanceMovement[] | null;
}

const states = new Map<string, FinanceState>();
/** Karta sessiyalari: ref → hisob kaliti (provayder sahifasi shu ref bilan kartani bog'laydi). */
const sessions = new Map<string, { key: string; expiresAt: number }>();
let sequence = 0;

export function resetMockSellerFinance(): void {
  states.clear();
  sessions.clear();
  nowOverride = null;
  sequence = 0;
}

const keyOf = (user: MockAccount, scenario: SellerFinanceScenario | null) => `${user.id}:${scenario ?? 'live'}`;

function seedState(user: MockAccount, scenario: SellerFinanceScenario | null): FinanceState {
  if (scenario) {
    const seed = scenarioSeed(scenario);
    return { withdrawals: seed.withdrawals.map((item) => withdrawalOf(item, user.id)), card: seed.card, movements: seed.movements };
  }
  const now = mockNow();
  // Jasur — Uzcard 7731; Sevara — JShShIR rad etilgan, kecha 50 000 lik so'rovi shu sabab rad etilgan (sotuvchi-pul-yechish 2-bo'lim).
  if (user.id === 'U-0001') {
    return { withdrawals: [], card: { mask: '8600 **** **** 7731', system: 'UZCARD', holderName: 'JASUR TOSHMATOV', boundAt: new Date(now - 9 * DAY).toISOString() }, movements: null };
  }
  if (user.id === 'U-0010') {
    const createdAt = new Date(now - DAY).toISOString();
    return {
      withdrawals: [withdrawalOf({ id: 'wd-2001', amount: 50_000, status: 'REJECTED', createdAt, cardMask: '8600 **** **** 9046', rejectReason: 'JShShIR tasdiqlanmagan' }, user.id)],
      card: { mask: '8600 **** **** 9046', system: 'UZCARD', holderName: null, boundAt: new Date(now - 30 * DAY).toISOString() },
      movements: null,
    };
  }
  return { withdrawals: [], card: null, movements: null };
}

function stateOf(user: MockAccount, cookies: Record<string, string>): FinanceState {
  const key = keyOf(user, sellerFinanceScenarioOf(cookies));
  const existing = states.get(key);
  if (existing) return existing;
  const created = seedState(user, sellerFinanceScenarioOf(cookies));
  states.set(key, created);
  return created;
}

/** Haq yozuvlari: namunada — fiksatsiya; jonli mockda — statistikaning har yetkazilgan buyurtmasi (65 000). */
function feeMovements(user: MockAccount, cookies: Record<string, string>, state: FinanceState): BalanceMovement[] {
  if (state.movements) return state.movements;
  const today = tashkentDate(mockNow());
  const start = tashkentDate(new Date(mockSellerRegisteredAt(user)));
  const items: BalanceMovement[] = [];
  for (const row of baseSellerStatsDaily(user, cookies, start, today)) {
    for (let index = 0; index < row.delivered; index += 1) {
      const lead = `L-${1000 + seeded(`${row.key}:lead:${index}`, 0, 8999)}`;
      const at = new Date(Date.parse(`${row.key}T${String(9 + index * 2).padStart(2, '0')}:${String(seeded(`${row.key}:m:${index}`, 0, 59)).padStart(2, '0')}:00+05:00`)).toISOString();
      // Elchi odatda ertasi kuni o'tkazadi; o'tkazilgan sana kelajakda bo'lmaydi.
      const released = row.incomeHold > 0 ? null : new Date(Math.min(Date.parse(`${addDays(row.key, 1)}T16:05:00+05:00`), mockNow())).toISOString();
      items.push({ ...feeMovement(lead, at, 'k7m2qa', released), id: `mv-${row.key}-${index}` });
    }
  }
  // FE-83: takroriy xarid ulushi — o'sha hisobdagi haq yozuvi (vaqti bo'yicha qo'shiladi)
  const repeat = mockRepeatShareMovements(user, cookies);
  const own = items.reverse();
  return repeat.length ? [...own, ...repeat].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)) : own;
}

const isActive = (item: Withdrawal) => item.status === 'REQUESTED' || item.status === 'APPROVED' || item.status === 'PAYING';

/** Backend `balance()` bilan bir xil: band summa, yechish mumkin, blok sababi (maqom → bugungi so'rov → eng kam). */
function balanceOf(user: MockAccount, cookies: Record<string, string>): SellerBalance {
  const state = stateOf(user, cookies);
  const fees = feeMovements(user, cookies, state);
  const hold = fees.filter((item) => item.state === 'HOLD').reduce((sum, item) => sum + item.amount, 0);
  const income = fees.filter((item) => item.state !== 'HOLD' && item.kind !== 'WITHDRAWAL').reduce((sum, item) => sum + item.amount, 0);
  const paid = state.withdrawals.filter((item) => item.status === 'PAID').reduce((sum, item) => sum + item.amount, 0);
  const available = income - paid;
  const reserved = state.withdrawals.filter(isActive).reduce((sum, item) => sum + item.amount, 0);
  const withdrawable = Math.max(0, available - reserved);
  const selfEmployed = mockSellerSelfEmployed(user);
  const today = tashkentDate(mockNow());
  const todayRequested = state.withdrawals.some((item) => item.status !== 'REJECTED' && item.status !== 'FAILED' && tashkentDate(new Date(item.createdAt)) === today);
  const blockReason = !selfEmployed ? 'NOT_SELF_EMPLOYED' : todayRequested ? 'DAILY_LIMIT' : withdrawable < MIN_AMOUNT ? 'BELOW_MIN' : null;
  return { hold, available, reserved, withdrawable, minAmount: MIN_AMOUNT, taxPercent: TAX_PERCENT, twoApprovalAbove: TWO_APPROVAL_ABOVE, selfEmployed, blockReason };
}

/** Statistikadagi jami daromad — test va konsol uchun: balans + yechilgan bilan teng bo'lishi kerak. */
export function mockSellerIncome(user: MockAccount, cookies: Record<string, string>): number {
  const start = tashkentDate(new Date(mockSellerRegisteredAt(user)));
  const all = statsTotals(sellerStatsDaily(user, cookies, start, tashkentDate(mockNow())));
  return all.incomeHold + all.incomeAvailable;
}

/** FE-43 (taklif §3, daromad ma'lumotnomasi): sotuvchining so'rovlari — `GET /affiliate/withdrawals` bilan bir manba. */
export function mockSellerWithdrawals(user: MockAccount, cookies: Record<string, string>): readonly Withdrawal[] {
  return stateOf(user, cookies).withdrawals;
}

export const mockSellerNow = () => mockNow();

const sellerOnly = (request: Request, cookies: Record<string, string>) => {
  const user = currentMockUser(request, cookies);
  if (!user) return { error: fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan') };
  if (user.role !== 'AFFILIATE') return { error: fail(403, 'FORBIDDEN', 'Bu bo‘lim sotuvchi uchun') };
  return { user };
};

const MOVEMENT_STATES: readonly BalanceMovementState[] = ['HOLD', 'AVAILABLE', 'REVERSED', 'REVIEW', 'CANCELLED'];

function cardInfo(state: FinanceState, cookies: Record<string, string>): PayoutCardInfo {
  return { enabled: cookies.mockPayoutCard !== 'pilot', card: state.card };
}

/** Provayder sahifasi kartani bog'ladi (`card.bound` webhook o'rni): bizda faqat niqob — to'liq raqam saqlanmaydi (BE-32 TC3). */
export function bindMockPayoutCard(ref: string, pan: string): PayoutCard | null {
  const session = sessions.get(ref);
  const digits = pan.replace(/\D/g, '');
  if (!session || session.expiresAt < mockNow() || digits.length !== 16) return null;
  const bin = digits.slice(0, 4);
  const system = bin === '9860' ? 'HUMO' : bin === '8600' || bin === '5614' ? 'UZCARD' : null;
  if (!system) return null;
  const card: PayoutCard = { mask: `${bin} **** **** ${digits.slice(-4)}`, system, holderName: null, boundAt: new Date(mockNow()).toISOString() };
  const state = states.get(session.key);
  if (state) state.card = card;
  sessions.delete(ref);
  return card;
}

/** Dev'da provayder sahifasi yo'q (`provayder.invalid`) — 4 soniyadan keyin Humo karta o'zi bog'lanadi. */
const AUTO_BIND = typeof window !== 'undefined';

export const sellerFinanceHandlers = [
  http.get(`${API}/affiliate/balance`, ({ request, cookies }) => {
    const { user, error } = sellerOnly(request, cookies);
    return error ?? ok(balanceOf(user, cookies));
  }),

  http.get(`${API}/affiliate/withdrawals`, ({ request, cookies }) => {
    const { user, error } = sellerOnly(request, cookies);
    if (error) return error;
    const url = new URL(request.url);
    const status = url.searchParams.get('status');
    const items = stateOf(user, cookies).withdrawals
      .filter((item) => !status || item.status === status)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return ok(pageOf(items, url));
  }),

  // Tekshiruv tartibi va matnlari — backend `create` bilan aynan (hammasi 400 BUSINESS_RULE_VIOLATION).
  http.post(`${API}/affiliate/withdrawals`, async ({ request, cookies }) => {
    const { user, error } = sellerOnly(request, cookies);
    if (error) return error;
    const body = (await request.json().catch(() => ({}))) as { amount?: unknown };
    const amount = body.amount;
    if (typeof amount !== 'number' || !Number.isInteger(amount) || amount <= 0) return fail(400, 'VALIDATION_ERROR', 'amount: butun so‘m bo‘lishi kerak');
    const balance = balanceOf(user, cookies);
    if (amount < MIN_AMOUNT) return fail(400, 'BUSINESS_RULE_VIOLATION', `Eng kam so‘rov — ${MIN_AMOUNT} so‘m (so‘ralgani ${amount})`);
    if (!balance.selfEmployed) return fail(400, 'BUSINESS_RULE_VIOLATION', 'O‘zini o‘zi band qilganlik maqomi tasdiqlanmagan — to‘lov qilinmaydi (T01:471)');
    if (balance.blockReason === 'DAILY_LIMIT') return fail(400, 'BUSINESS_RULE_VIOLATION', 'Bugun so‘rov yuborilgan: kuniga bitta so‘rov');
    if (amount > balance.withdrawable) return fail(400, 'BUSINESS_RULE_VIOLATION', `Yechish mumkin bo‘lgan summa ${balance.withdrawable} so‘m — so‘ralgani ${amount}`);
    const state = stateOf(user, cookies);
    const enabled = cardInfo(state, cookies).enabled;
    sequence += 1;
    const created = withdrawalOf(
      { id: `wd-${9000 + sequence}`, amount, status: 'REQUESTED', createdAt: new Date(mockNow()).toISOString(), cardMask: enabled ? state.card?.mask ?? null : null, requiredApprovals: amount > TWO_APPROVAL_ABOVE ? 2 : 1 },
      user.id,
    );
    state.withdrawals.unshift(created);
    return ok(created, 201);
  }),

  http.get(`${API}/affiliate/withdrawals/:id/receipt`, ({ request, cookies, params }) => {
    const { user, error } = sellerOnly(request, cookies);
    if (error) return error;
    const withdrawal = stateOf(user, cookies).withdrawals.find((item) => item.id === params.id);
    if (!withdrawal || withdrawal.status !== 'PAID') return fail(404, 'NOT_FOUND', 'Kvitansiya topilmadi');
    return new Response(new Blob(['%PDF-1.4\n% kvitansiya\n'], { type: 'application/pdf' }), {
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="kvitansiya_${withdrawal.id}.pdf"` },
    });
  }),

  // Taklif §2: yozuvlar, yangisi birinchi; pul yechish yozuvi — to'langan so'rovdan.
  http.get(`${API}/affiliate/balance/movements`, ({ request, cookies }) => {
    const { user, error } = sellerOnly(request, cookies);
    if (error) return error;
    const url = new URL(request.url);
    const state = stateOf(user, cookies);
    const stateFilter = url.searchParams.get('state') as BalanceMovementState | null;
    const stream = url.searchParams.get('streamCode');
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    if (stateFilter && !MOVEMENT_STATES.includes(stateFilter)) return fail(400, 'VALIDATION_ERROR', 'state noto‘g‘ri');
    const all = [...feeMovements(user, cookies, state), ...state.withdrawals.filter((item) => item.status === 'PAID').map(withdrawalMovement)]
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    const items = all.filter((item) => {
      const day = tashkentDate(new Date(item.at));
      return (!stateFilter || item.state === stateFilter) && (!stream || item.streamCode === stream) && (!from || day >= from) && (!to || day <= to);
    });
    return ok(pageOf(items, url, 10));
  }),

  http.get(`${API}/affiliate/payout-card`, ({ request, cookies }) => {
    const { user, error } = sellerOnly(request, cookies);
    return error ?? ok(cardInfo(stateOf(user, cookies), cookies));
  }),

  http.post(`${API}/affiliate/payout-card/session`, ({ request, cookies }) => {
    const { user, error } = sellerOnly(request, cookies);
    if (error) return error;
    if (cookies.mockPayoutCard === 'pilot') return fail(503, 'PAYOUT_NOT_CONFIGURED', 'Kartani ulash hali yoqilmagan — pul moliya tomonidan o‘tkaziladi');
    if (cookies.mockPayoutCard === 'provider-error') return fail(502, 'PAYOUT_FAILED', 'Karta sahifasini ochib bo‘lmadi — birozdan so‘ng urinib ko‘ring');
    sequence += 1;
    const ref = `ref${(4096 + sequence).toString(16)}`;
    const key = keyOf(user, sellerFinanceScenarioOf(cookies));
    stateOf(user, cookies);
    const expiresAt = mockNow() + 15 * 60_000;
    sessions.set(ref, { key, expiresAt });
    if (AUTO_BIND) setTimeout(() => bindMockPayoutCard(ref, '9860 1234 5678 6672'), 4_000);
    return ok({ url: `https://provayder.invalid/karta/${ref}`, expiresAt: new Date(expiresAt).toISOString() }, 201);
  }),
];
