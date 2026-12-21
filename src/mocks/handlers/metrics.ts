import { http, HttpResponse, type HttpHandler } from 'msw';
import { db } from '../db';
import { allMockAccounts, findMockUserById } from '../fixtures/users';
import {
  AFFILIATE_ROWS, BALANCES, FINANCE, OFFER_RANGE, OFFER_TODAY, OPERATORS_RANGE, OPERATORS_TODAY, RANGE_TOTALS, REFUSALS_501, REGIONS_501,
  STREAMS, TODAY_TOTALS, VARIANTS, type Counts, type OperatorCounts,
} from '../fixtures/metrics';
import { API, addDays, fail, ok, tashkentDate } from '../utils';
import { mockDeskCounts } from './operator';
import { guard, invalid } from './staff';

/**
 * Ko'rsatkichlar (FE-22): BE-46 `GET /admin/metrics` (ADMIN/SUPERADMIN), BE-55 `GET /supervisor/metrics` (SUPERVISOR),
 * BE-39 `GET /admin/reports/s1-s3` (+ CSV) va taklif endpointlari — `/admin/metrics/streams`, `/admin/reports/offers/{id}/refusals|regions`,
 * `/admin/finance/affiliate-balances` (docs/api-taklif/fe-22-dashboard-hisobotlar.md). Javob shakli — backend DTO.
 */

/** e2e: sahifa soati (14.01.2027) bilan bir xil «bugun» — Node soati boshqa kunda bo'lishi mumkin. */
let todayOverride: string | null = null;
export function setMockMetricsToday(day: string | null): void {
  todayOverride = day;
}
export function resetMockMetrics(): void {
  todayOverride = null;
}
const mockToday = () => todayOverride ?? tashkentDate(Date.now());

const MAX_DAYS = 366;
const dayIndex = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);
const percent = (part: number, whole: number | null) => (whole ? Math.round((part * 100) / whole) : null);

type Scope = { kind: 'today' } | { kind: 'day' } | { kind: 'range'; factor: number };

/** Davr: bugun — dizayn sonlari, boshqa kun — bugungi × 0,9, davr — 7 kunlik × kunlar / 7. */
function scopeOf(from: string, to: string): Scope {
  const days = dayIndex(to) - dayIndex(from) + 1;
  if (days === 1) return to === mockToday() ? { kind: 'today' } : { kind: 'day' };
  return { kind: 'range', factor: days / 7 };
}

const scaleNum = (value: number, factor: number) => Math.round(value * factor);
function scale<T extends object>(counts: T, factor: number, keep: readonly string[] = ['firstCall']): T {
  if (factor === 1) return counts;
  return Object.fromEntries(Object.entries(counts).map(([key, value]) => [key, typeof value === 'number' && !keep.includes(key) ? scaleNum(value, factor) : value])) as T;
}
const factorOf = (scope: Scope) => (scope.kind === 'range' ? scope.factor : scope.kind === 'day' ? 0.9 : 1);

/** BE-46 qatori sanoqlardan (backend `row()` bilan bir xil qoidalar). */
export function leadRow(key: string, c: Counts, extra: Record<string, unknown> = {}) {
  return {
    key, clicks: c.clicks, leads: c.leads, invalid: c.invalid, duplicates: c.duplicates, validLeads: c.validLeads, noContact: c.noContact, attempts: c.attempts,
    confirmed: c.confirmed, delivered: c.delivered, refused: c.refused,
    validLeadRate: percent(c.validLeads, c.leads), approveRate: percent(c.confirmed, c.validLeads), saleRate: percent(c.delivered, c.delivered + c.refused),
    lostLeadRate: percent(c.noContact, c.validLeads), firstCallMedianMinutes: c.firstCall,
    averageCheck: c.delivered ? Math.round(c.goodsTotal / c.delivered) : null, affiliateIncome: c.income, epc: c.clicks ? Math.round(c.income / c.clicks) : null,
    // Taklif maydonlari (§2).
    inTransit: c.inTransit ?? null, inReview: c.inReview ?? null, goodsTotal: c.goodsTotal,
    ...extra,
  };
}

function operatorRow(key: string, c: OperatorCounts, extra: Record<string, unknown> = {}) {
  return {
    key, clicks: null, leads: null, invalid: null, duplicates: null, validLeads: null, noContact: null, attempts: c.attempts,
    confirmed: c.confirmed, delivered: c.delivered, refused: c.refused, validLeadRate: null, approveRate: percent(c.confirmed, c.worked),
    saleRate: percent(c.delivered, c.delivered + c.refused), lostLeadRate: null, firstCallMedianMinutes: c.firstCall, averageCheck: null,
    affiliateIncome: null, epc: null, worked: c.worked, ...extra,
  };
}

const sum = (list: readonly Counts[]): Counts => list.reduce<Counts>((total, c) => ({
  clicks: c.clicks === null ? total.clicks : (total.clicks ?? 0) + c.clicks, leads: total.leads + c.leads, invalid: total.invalid + c.invalid,
  duplicates: total.duplicates + c.duplicates, validLeads: total.validLeads + c.validLeads, noContact: total.noContact + c.noContact,
  attempts: null, confirmed: total.confirmed + c.confirmed, delivered: total.delivered + c.delivered, refused: total.refused + c.refused,
  goodsTotal: total.goodsTotal + c.goodsTotal, income: total.income + c.income, firstCall: 5,
  inTransit: (total.inTransit ?? 0) + (c.inTransit ?? 0), inReview: (total.inReview ?? 0) + (c.inReview ?? 0),
}), { clicks: 0, leads: 0, invalid: 0, duplicates: 0, validLeads: 0, noContact: 0, attempts: null, confirmed: 0, delivered: 0, refused: 0, goodsTotal: 0, income: 0, firstCall: 5 });

const sumOps = (list: readonly OperatorCounts[]): OperatorCounts => list.reduce<OperatorCounts>((total, c) => ({
  attempts: total.attempts + c.attempts, confirmed: total.confirmed + c.confirmed, worked: total.worked + c.worked,
  delivered: total.delivered + c.delivered, refused: total.refused + c.refused, firstCall: 5,
}), { attempts: 0, confirmed: 0, worked: 0, delivered: 0, refused: 0, firstCall: 5 });

/** Operator kesimi sanoqlari: davrda ishlagan operatorlar (backend ishlamaganiga qator bermaydi). */
function operatorCounts(scope: Scope): Array<{ id: string; counts: OperatorCounts }> {
  const source = scope.kind === 'range' ? OPERATORS_RANGE : OPERATORS_TODAY;
  return Object.entries(source).map(([id, counts]) => ({ id, counts: scope.kind === 'range' ? scale(counts, scope.factor) : scope.kind === 'day' ? scale(counts, 0.9) : counts }));
}

const PRODUCT_PRICE: Record<string, number> = { '501': 262_000, '502': 221_000, '503': 323_000, '504': 180_000 };
const PRODUCT_NAME: Record<string, string> = { '501': 'Simsiz quloqchinlar', '502': 'Oshxona tarozisi', '503': 'Elektr choynak', '504': 'Bolalar termos shishasi' };

/** BE-46 javobi (`PlatformMetricsDto`). */
export function platformMetrics(url: URL) {
  const from = url.searchParams.get('from') ?? '';
  const to = url.searchParams.get('to') ?? '';
  const groupBy = url.searchParams.get('groupBy') ?? 'DAY';
  const scope = scopeOf(from, to);
  const factor = factorOf(scope);
  const days = dayIndex(to) - dayIndex(from) + 1;

  if (groupBy === 'AFFILIATE') {
    const productId = url.searchParams.get('productId');
    const status = url.searchParams.get('affiliateStatus');
    const f = scope.kind === 'range' ? scope.factor : scope.kind === 'today' ? 0.48 : 0.43;
    const rows = Object.entries(AFFILIATE_ROWS)
      .filter(([, item]) => !productId || item.productId === productId)
      .filter(([id]) => {
        if (!status) return true;
        const sanction = findMockUserById(id)?.seller?.sanction?.kind ?? null;
        return status === 'ACTIVE' ? !sanction : sanction === status;
      })
      .map(([id, item]) => ({ id, item, counts: scale(item.counts, f, ['firstCall', 'inReview']) }));
    const totals = sum(rows.map((row) => row.counts));
    return {
      from, to, groupBy,
      leads: {
        rows: rows.map(({ id, item, counts }) => leadRow(id, counts, { productName: item.product, streams: item.streams })),
        totals: leadRow('TOTAL', totals),
      },
      finance: null,
    };
  }
  if (groupBy === 'OFFER') {
    const source = scope.kind === 'range' ? OFFER_RANGE : OFFER_TODAY;
    const f = scope.kind === 'range' ? scope.factor : scope.kind === 'day' ? 0.9 : 1;
    const rows = Object.entries(source).map(([id, counts]) => ({ id, counts: scale(counts, f) }));
    return {
      from, to, groupBy,
      leads: { rows: rows.map(({ id, counts }) => leadRow(id, counts, { name: PRODUCT_NAME[id], price: PRODUCT_PRICE[id] })), totals: leadRow('TOTAL', sum(rows.map((row) => row.counts))) },
      finance: null,
    };
  }
  if (groupBy === 'OPERATOR') {
    const rows = operatorCounts(scope);
    // FE-32: bugun o'z ish joyida urinish qilgan nazoratchi — backenddagidek alohida qator (jamiga ham kiradi).
    if (scope.kind === 'today') {
      for (const desk of mockDeskCounts()) rows.push({ id: desk.id, counts: { attempts: desk.attempts, confirmed: desk.confirmed, worked: desk.worked, delivered: 0, refused: 0, firstCall: desk.firstCall } });
    }
    const totals = sumOps(rows.map((row) => row.counts));
    return {
      from, to, groupBy,
      leads: { rows: rows.map(({ id, counts }) => operatorRow(id, counts)), totals: operatorRow('TOTAL', totals) },
      finance: null,
    };
  }
  // DAY: jami — namuna; kunlar qatori — jami teng bo'lingan (oxirgi kunda qoldiq).
  // `attempts` — faqat OPERATOR kesimida (BE-46 DTO).
  const base: Counts = { ...(scope.kind === 'range' ? RANGE_TOTALS : TODAY_TOTALS), attempts: null };
  const totals = scale(base, factor);
  const perDay = days > 1 ? scale(totals, 1 / days) : totals;
  const rows = Array.from({ length: days }, (_, index) => leadRow(addDays(from, index), perDay));
  const finance = { key: 'TOTAL', ...FINANCE, platformShare: scaleNum(FINANCE.platformShare, factor) };
  return {
    from, to, groupBy,
    leads: { rows, totals: leadRow('TOTAL', totals) },
    finance: { rows: rows.map((row) => ({ ...finance, key: row.key })), totals: finance },
  };
}

function checkRange(url: URL) {
  const from = url.searchParams.get('from') ?? '';
  const to = url.searchParams.get('to') ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return invalid('from', 'from va to — YYYY-MM-DD');
  const days = dayIndex(to) - dayIndex(from) + 1;
  if (days < 1) return invalid('to', 'to from dan oldin');
  if (days > MAX_DAYS) return invalid('to', 'Davr 366 kundan oshmasin');
  const groupBy = url.searchParams.get('groupBy') ?? 'DAY';
  if (!['DAY', 'AFFILIATE', 'OPERATOR', 'OFFER'].includes(groupBy)) return invalid('groupBy', 'groupBy noto‘g‘ri');
  return null;
}

/** Offer bo'yicha: rad sabablari va viloyatlar — Simsiz quloqchinlar namunasidan offer sonlari ulushida. */
function offerShare(productId: string, url: URL) {
  const scope = scopeOf(url.searchParams.get('from') ?? '', url.searchParams.get('to') ?? '');
  const source = scope.kind === 'range' ? OFFER_RANGE : OFFER_TODAY;
  const base = OFFER_RANGE['501'];
  const row = source[productId];
  const factor = scope.kind === 'range' ? scope.factor : 1;
  return row ? (row.validLeads * factor) / base.validLeads : 0;
}

// ── BE-79 operatorlar KPI fayli (`GET /admin/metrics/operators/export`) — backend `metrics-report.ts` va `report-file.ts` ──

const KPI_COLUMNS = [
  'Operator ID si', 'Operator', 'Urinishlar', 'Ishlagan yaroqli lidlar', 'Tasdiqlangan', 'Sotuv (mijoz oldi)', 'Rad etilgan', 'Tasdiq, %',
  'Sotilish, %', 'Birinchi qo‘ng‘iroq (median), daq', 'Upsell, %', 'Upsell bonusi, so‘m', 'Upsell bonusi, dona',
];
const KPI_METRICS = ['attempts', 'worked', 'confirmed', 'delivered', 'refused', 'approveRate', 'saleRate', 'firstCallMedianMinutes'] as const;
type KpiCell = string | number | null;
/** Backend `csvCell` (formula himoyasi va qo'shtirnoq). */
const kpiText = (value: string) => {
  let text = value.replace(/(^|[,;\t\r\n])([ \t"]*)(?=[=+\-@])/g, "$1$2'");
  if (/^[\t\r]/.test(text)) text = `'${text}`;
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
const kpiCell = (value: KpiCell, numeric: boolean) => {
  if (value === null) return '';
  if (numeric && typeof value === 'number') return Number.isInteger(value) ? String(value) : String(value).replace('.', ',');
  return kpiText(String(value));
};
const KPI_QUERY = ['from', 'to', 'format'];
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const realDay = (value: string) => {
  const day = new Date(`${value}T00:00:00Z`);
  return DAY_RE.test(value) && !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === value;
};

/**
 * Backend tartibi: guard (401/403, faqat ADMIN va SUPERADMIN) → DTO (`OperatorKpiExportQueryDto`: `from`, `to` —
 * `@Matches`, `format` — csv|pdf; ortiqcha parametr — 400, `message` massiv) → faqat API mijozidan (`X-Requested-With`
 * yoki `Authorization`, aks holda 403) → lead-service davr qoidasi (400, matn) → fayl (UTF-8 BOM, «;», CRLF). Upsell —
 * operator «Mening statistikam» hisobi; namunada upsell yo'q (foiz bo'sh, bonus 0).
 */
function operatorKpiExport(request: Request, cookies: Record<string, string>) {
  const { denied } = guard(request, cookies);
  if (denied) return denied;
  const url = new URL(request.url);
  const params = url.searchParams;
  const errors = [...new Set(params.keys())].filter((key) => !KPI_QUERY.includes(key)).map((field) => ({ field, error: `property ${field} should not exist` }));
  for (const field of ['from', 'to']) if (!DAY_RE.test(params.get(field) ?? '')) errors.push({ field, error: `${field} must match /^\\d{4}-\\d{2}-\\d{2}$/ regular expression` });
  const format = params.get('format') ?? 'csv';
  if (!['csv', 'pdf'].includes(format)) errors.push({ field: 'format', error: 'format must be one of the following values: csv, pdf' });
  if (errors.length) return fail(400, 'VALIDATION_ERROR', '', undefined, { message: errors.map((item) => item.error), details: errors });
  const fromClient = request.headers.get('x-requested-with')?.toLowerCase() === 'xmlhttprequest' || Boolean(request.headers.get('authorization'));
  if (!fromClient) return fail(403, 'FORBIDDEN', 'Eksport faqat panel orqali: X-Requested-With sarlavhasi kerak');
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  for (const [field, value] of [['from', from], ['to', to]] as const) if (!realDay(value)) return fail(400, 'VALIDATION_ERROR', `${field}: YYYY-MM-DD sana kerak`);
  if (from > to) return fail(400, 'VALIDATION_ERROR', 'from to dan katta');
  if (dayIndex(to) - dayIndex(from) >= MAX_DAYS) return fail(400, 'VALIDATION_ERROR', 'Davr bir yildan oshmasin');
  if (format === 'pdf') {
    return new HttpResponse('%PDF-1.4\n% namuna\n', { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="operatorlar-kpi_${from}_${to}.pdf"`, 'Cache-Control': 'private, no-store' } });
  }
  // Backend `loadPlatformMetrics(..., groupBy: OPERATOR)` — `GET /admin/metrics?groupBy=OPERATOR` bilan bitta hisob.
  const metricsUrl = new URL(url);
  metricsUrl.search = new URLSearchParams({ from, to, groupBy: 'OPERATOR' }).toString();
  const metrics = platformMetrics(metricsUrl);
  const metricCells = (row: Record<string, unknown>): KpiCell[] => KPI_METRICS.map((key) => (row[key] as KpiCell | undefined) ?? null);
  const rows: KpiCell[][] = metrics.leads.rows.map((row) => [row.key, findMockUserById(row.key)?.name || `#${row.key}`, ...metricCells(row), null, 0, 0]);
  const total: KpiCell[] = ['Jami', '', ...metricCells(metrics.leads.totals), null, 0, 0];
  const line = (cells: KpiCell[]) => cells.map((cell, index) => kpiCell(cell, index >= 2)).join(';');
  const csv = `\uFEFF${[KPI_COLUMNS.map(kpiText).join(';'), ...rows.map(line), line(total)].join('\r\n')}\r\n`;
  return new HttpResponse(csv, {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="operatorlar-kpi_${from}_${to}.csv"`, 'Cache-Control': 'private, no-store' },
  });
}

export const metricsHandlers: HttpHandler[] = [
  http.get(`${API}/admin/metrics/operators/export`, ({ request, cookies }) => operatorKpiExport(request, cookies)),

  http.get(`${API}/admin/metrics/streams`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const affiliateId = url.searchParams.get('affiliateId') ?? '';
    const today = mockToday();
    const own = STREAMS[affiliateId];
    const seller = AFFILIATE_ROWS[affiliateId];
    const list = own ?? (seller ? [{ code: findMockUserById(affiliateId)?.seller?.codes[0] ?? affiliateId.toLowerCase(), price: PRODUCT_PRICE[seller.productId] ?? 0, createdDaysAgo: 30, counts: seller.counts }] : []);
    return ok({
      rows: list.map((stream) => leadRow(stream.code, stream.counts, {
        code: stream.code, productName: seller?.product ?? null, price: stream.price,
        createdAt: stream.createdDaysAgo ? `${addDays(today, -stream.createdDaysAgo)}T09:00:00.000Z` : new Date(Date.now()).toISOString(),
      })),
    });
  }),

  http.get(`${API}/admin/metrics`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    return checkRange(url) ?? ok(platformMetrics(url));
  }),

  // BE-55 `GET /supervisor/metrics` (faqat SUPERVISOR): o'z jamoasi — DAY va OPERATOR kesimi, moliya null, `team` va
  // `operators` (jamoa ro'yxati). Operator kesimida faqat jamoa operatorlari va `name`; jamoa yoki operator yo'q — nol.
  http.get(`${API}/supervisor/metrics`, ({ request, cookies }) => {
    const { actor, denied } = guard(request, cookies, ['SUPERVISOR']);
    if (denied) return denied;
    const url = new URL(request.url);
    const groupBy = url.searchParams.get('groupBy') ?? 'DAY';
    if (!['DAY', 'OPERATOR'].includes(groupBy)) return invalid('groupBy', 'groupBy faqat DAY yoki OPERATOR');
    const error = checkRange(url);
    if (error) return error;
    const team = db.teams.find((item) => item.supervisorId === actor.id) ?? null;
    const members = team ? allMockAccounts().filter((account) => account.role === 'OPERATOR_LEAD' && !account.isDeleted && account.staff?.teamId === team.id) : [];
    const base = {
      team: team ? { id: team.id, supervisorId: actor.id, supervisorName: actor.name } : null,
      operators: members.map((account) => ({ id: account.id, name: account.name })),
      finance: null,
    };
    if (groupBy !== 'OPERATOR') return ok({ ...platformMetrics(url), ...base });
    const names = new Map(members.map((account) => [account.id, account.name]));
    const from = url.searchParams.get('from') ?? '';
    const to = url.searchParams.get('to') ?? '';
    const rows = operatorCounts(scopeOf(from, to)).filter((row) => names.has(row.id));
    const totals = rows.length ? sumOps(rows.map((row) => row.counts)) : { attempts: 0, confirmed: 0, worked: 0, delivered: 0, refused: 0, firstCall: null };
    return ok({
      from, to, groupBy, ...base,
      leads: { rows: rows.map(({ id, counts }) => operatorRow(id, counts, { name: names.get(id) ?? null })), totals: operatorRow('TOTAL', totals) },
    });
  }),

  http.get(`${API}/admin/reports/offers/:productId/refusals`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const share = offerShare(String(params.productId), new URL(request.url));
    const k = (value: number) => Math.round(value * share);
    return ok({
      validLeads: k(REFUSALS_501.validLeads), finished: k(REFUSALS_501.finished),
      outcomes: { confirmed: k(REFUSALS_501.outcomes.confirmed), refused: k(REFUSALS_501.outcomes.refused), noContact: k(REFUSALS_501.outcomes.noContact), inProgress: k(REFUSALS_501.outcomes.inProgress) },
      reasons: REFUSALS_501.reasons.map((item) => ({ reason: item.reason, count: k(item.count) })).filter((item) => item.count > 0),
      notTaken: k(REFUSALS_501.notTaken),
    });
  }),

  http.get(`${API}/admin/reports/offers/:productId/regions`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const share = offerShare(String(params.productId), new URL(request.url));
    const k = (value: number) => Math.round(value * share);
    return ok({ rows: share ? REGIONS_501.map((row) => ({ ...row, leads: k(row.leads), validLeads: k(row.validLeads), confirmed: k(row.confirmed), delivered: k(row.delivered), refused: k(row.refused) })) : [] });
  }),

  http.get(`${API}/admin/finance/affiliate-balances`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    return ok({ ...BALANCES, transferDay: mockToday(), transferReceivedAt: null, generatedAt: new Date(Date.now()).toISOString() });
  }),

  http.get(`${API}/admin/reports/s1-s3/csv`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const lines = ['Variant;Mahsulot;Tashrif;Ariza;Yaroqli;Tasdiq;Jo‘natilgan;Qabul qilingan;Qaytarilgan;Summa', ...VARIANTS.map((row) => [row.variant.toUpperCase(), 'Simsiz quloqchinlar', row.visits, row.applications, row.valid, row.confirmed, row.shipped, row.accepted, row.returned, row.amount].join(';'))];
    return new HttpResponse(`\uFEFF${lines.join('\r\n')}\r\n`, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="s1-s3-sinov.csv"' } });
  }),

  http.get(`${API}/admin/reports/s1-s3`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const productId = url.searchParams.get('productId');
    if (productId && productId !== '501') return ok({ from: url.searchParams.get('from'), to: url.searchParams.get('to'), generatedAt: new Date(Date.now()).toISOString(), rows: [], targetAcceptedPerVariant: 400, targetReached: false, note: '' });
    const total = VARIANTS.map((row) => ({ ...row, productId: null, productName: 'Hamma mahsulot', targetReached: false }));
    const perProduct = VARIANTS.map((row) => ({ ...row, productId: '501', productName: 'Simsiz quloqchinlar', targetReached: null }));
    return ok({
      from: url.searchParams.get('from'), to: url.searchParams.get('to'), generatedAt: new Date(Date.now()).toISOString(),
      rows: [...total, ...perProduct], targetAcceptedPerVariant: 400, targetReached: false,
      note: 'Sinov oldindan belgilangan posilka soniga yetguncha natijaga qarab to‘xtatilmaydi (sinov-s1-s3.md)',
    });
  }),
];
