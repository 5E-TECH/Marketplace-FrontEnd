import { delay, http, type HttpHandler } from 'msw';
import { paymentsStore } from '../fixtures/wholesalerPayments';
import { addDays, API, fail, ok, tashkentDate } from '../utils';
import { currentMockUser } from './auth';
import { mockRemittanceDays } from './financeReconciliation';
import { mockTaxSources } from './financeWithdrawals';

/**
 * Moliya paneli (FE-82) — TAKLIF, backendda yo'q (docs/api-taklif/fe-82-moliya-paneli.md, kutilayotgan BE-105):
 * `GET /admin/finance/panel?from&to` — kunlik pul oqimi (davrning har kuni, eskisi birinchi) va davrda to'langan pul
 * yechish so'rovlari. Qat'iy NestJS kabi: `from`/`to` majburiy `YYYY-MM-DD` (class-validator xatolari massiv `message` +
 * `details`), noma'lum parametr — 400 «property X should not exist», `from > to` va 366 kundan uzun davr — servis xatosi
 * (matn), rollar — faqat FINANCE va SUPERADMIN (BE-62 `accounts`, `elchi-account` kabi; ADMIN ham 403).
 *
 * Sonlar boshqa mocklardan (bir dunyo): Elchi kirimi — sverka kunlari (`mockRemittanceDays`, `elchi-account.transfers`
 * bilan bir xil: o'tkazma kelgan kunda `elchiTotal`), sotuvchilarga chiqim — to'langan so'rovlarning kartaga o'tgani
 * (`netAmount`, `paidAt` kuni), optoviklarga — to'langan akt-sverkalar (`paidAt` kuni), median muddat — BE-46
 * `withdrawalMedianHours` kabi (`percentile_cont(0.5)`, soat, 1 kasr).
 *
 * Ssenariy (`mockFinancePanel`): `missing` — haqiqiy backend kabi 404 «Cannot GET» (yo'l hali yo'q) | `error` (500) | `slow`.
 */
const PATH = '/api/v1/admin/finance/panel';
const VIEW = ['FINANCE', 'SUPERADMIN'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 366;
const KEYS = ['from', 'to'] as const;

function validate(url: URL): Response | null {
  const errors: Array<{ field: string; error: string }> = [];
  for (const key of new Set(url.searchParams.keys())) {
    if (!(KEYS as readonly string[]).includes(key)) errors.push({ field: key, error: `property ${key} should not exist` });
  }
  for (const key of KEYS) {
    const value = url.searchParams.get(key);
    if (value === null || value === '') errors.push({ field: key, error: `${key} should not be empty` });
    if (value === null || !DAY.test(value)) errors.push({ field: key, error: `${key} must match ${String(DAY)} regular expression` });
  }
  if (!errors.length) return null;
  return fail(400, 'VALIDATION_ERROR', '', undefined, { message: errors.map((item) => item.error), details: errors });
}

const dayCount = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;

/** `percentile_cont(0.5)` — juft sonda o'rtadagi ikkitasining o'rtachasi. */
function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = (sorted.length - 1) / 2;
  return (sorted[Math.floor(middle)] + sorted[Math.ceil(middle)]) / 2;
}

interface Flow {
  inflow: { elchi: number; other: number };
  outflow: { affiliatePayouts: number; wholesalerPayouts: number; other: number };
}

const emptyFlow = (): Flow => ({ inflow: { elchi: 0, other: 0 }, outflow: { affiliatePayouts: 0, wholesalerPayouts: 0, other: 0 } });
const withNet = (flow: Flow) => ({
  ...flow,
  net: flow.inflow.elchi + flow.inflow.other - (flow.outflow.affiliatePayouts + flow.outflow.wholesalerPayouts + flow.outflow.other),
});

function panel(cookies: Record<string, string>, from: string, to: string) {
  const days = new Map<string, Flow>();
  for (let day = from; day <= to; day = addDays(day, 1)) days.set(day, emptyFlow());
  const flowOf = (iso: string | null) => (iso ? days.get(tashkentDate(Date.parse(iso))) ?? null : null);

  // Elchi kirimi — `elchi-account.transfers.days` bilan bir manba (pilot boshida hisoblar yo'q — o'tkazma ham yo'q).
  const transfers = cookies.mockAccountsScenario === 'pilot' ? [] : mockRemittanceDays(cookies, from, to);
  for (const day of transfers) {
    const flow = days.get(day.day);
    if (flow && day.transferAt) flow.inflow.elchi += day.elchiTotal;
  }

  const paid = mockTaxSources().paid.filter((item) => flowOf(item.paidAt));
  for (const item of paid) {
    const flow = flowOf(item.paidAt);
    if (flow) flow.outflow.affiliatePayouts += item.netAmount;
  }
  for (const settlement of paymentsStore.settlements) {
    const flow = settlement.status === 'PAID' ? flowOf(settlement.paidAt) : null;
    if (flow) flow.outflow.wholesalerPayouts += settlement.exportedTotal ?? settlement.totalAmount;
  }

  const rows = [...days.entries()].map(([day, flow]) => ({ day, ...withNet(flow) }));
  const totals = rows.reduce<Flow>((total, row) => ({
    inflow: { elchi: total.inflow.elchi + row.inflow.elchi, other: total.inflow.other + row.inflow.other },
    outflow: {
      affiliatePayouts: total.outflow.affiliatePayouts + row.outflow.affiliatePayouts,
      wholesalerPayouts: total.outflow.wholesalerPayouts + row.outflow.wholesalerPayouts,
      other: total.outflow.other + row.outflow.other,
    },
  }), emptyFlow());
  const hours = median(paid.map((item) => (Date.parse(item.paidAt ?? '') - Date.parse(item.createdAt)) / 3_600_000));
  return {
    generatedAt: new Date().toISOString(),
    from,
    to,
    cashFlow: { rows, totals: withNet(totals) },
    withdrawals: {
      paidCount: paid.length,
      paidAmount: paid.reduce((total, item) => total + item.amount, 0),
      paidNet: paid.reduce((total, item) => total + item.netAmount, 0),
      medianHours: hours === null ? null : Math.round(hours * 10) / 10,
    },
  };
}

export const financePanelHandlers: HttpHandler[] = [
  http.get(`${API}/admin/finance/panel`, async ({ request, cookies }) => {
    // Yo'l hali yo'q: backend (22a9115) marshrutlagichi guard'dan oldin 404 beradi — sessiyasiz ham.
    if (cookies.mockFinancePanel === 'missing') return fail(404, 'NOT_FOUND', `Cannot GET ${PATH}`);
    const user = currentMockUser(request, cookies);
    if (!user) return fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan');
    if (!VIEW.includes(user.role)) return fail(403, 'FORBIDDEN', 'Bu amal uchun ruxsat yetarli emas');
    if (cookies.mockFinancePanel === 'slow') await delay('infinite');
    if (cookies.mockFinancePanel === 'error') return fail(500, 'INTERNAL_ERROR', 'Server javob bermadi');
    const url = new URL(request.url);
    const invalid = validate(url);
    if (invalid) return invalid;
    const from = url.searchParams.get('from') ?? '';
    const to = url.searchParams.get('to') ?? '';
    if (from > to) return fail(400, 'VALIDATION_ERROR', 'from > to');
    if (dayCount(from, to) > MAX_DAYS) return fail(400, 'VALIDATION_ERROR', 'Davr 366 kundan oshmasin');
    return ok(panel(cookies, from, to));
  }),
];
