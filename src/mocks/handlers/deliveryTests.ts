import { http, type HttpHandler } from 'msw';
import type { DeliveryMode } from '../../features/adminProducts/model/adminProductTypes';
import type { DeliveryTest, DeliveryTestArm, DeliveryTestArmKey, DeliveryTestReport, DeliveryTestState } from '../../features/deliveryTests/model/deliveryTestTypes';
import { compareMeans, compareProportions } from '../deliveryTestStats';
import { API, fail, ok } from '../utils';
import { mockActiveStreamIds } from './adminSellers';
import { extraFields, guard, rejected } from './staff';

/**
 * Yetkazish rejimi A/B sinovi (FE-79) — backend BE-102 (dev 5d1d54a) bilan bir xil: `GET /admin/delivery-tests`
 * (`productId` — `@Query`, boshqa parametr e'tiborsiz; noto'g'ri — 400 «productId noto‘g‘ri»), `POST` (ValidationPipe:
 * `forbidNonWhitelisted`, `IsLeadBigintId`, `IsEnum`, `IsDateString`; servis: rejimlar har xil, tugash boshlanishdan va
 * hozirdan keyin — 400, davri kesishgan sinov — 409 `DELIVERY_TEST_OVERLAP`), `GET /{id}`, `GET /{id}/report`,
 * `POST /{id}/stop` (yopilgan — 409 `DELIVERY_TEST_CLOSED`). `:id` — `ParseLeadIdPipe` (400), yo'q — 404 «Sinov topilmadi».
 * Holat vaqtdan: SCHEDULED → RUNNING → FINISHED yoki STOPPED. Sahifalar: faol sahifalar ID tartibida A, B, A, …
 * Hisobot sonlari (lid, tasdiq, yetkazish, platforma natijasi) — seed (mockda lidlar sinov muhri bilan yozilmaydi):
 * yangi sinovda 0. Statistika — backend formulasi (`deliveryTestStats`).
 * Ssenariy cookie `mockDeliveryTests`: `error` — ro'yxat 500, `reportError` — hisobot 500, `forbidden` — 403.
 */

const MODES: readonly DeliveryMode[] = ['SEPARATE', 'PARTIAL', 'FREE'];
const BIGINT = /^[1-9]\d{0,18}$/;
const ISO = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}(:?\d{2})?)?)?$/;
const DAY = 86_400_000;
const CREATE_FIELDS = ['productId', 'modeA', 'modeB', 'startsAt', 'endsAt'] as const;

/** Guruh yig'indilari (backend SQL: lid, tasdiq, yetkazilgan, rad, natija yig'indisi va kvadratlari yig'indisi). */
interface ArmSums {
  leads: number;
  confirmed: number;
  delivered: number;
  refused: number;
  sum: number;
  sumSquares: number;
}

interface MockTest {
  id: string;
  productId: string;
  modeA: DeliveryMode;
  modeB: DeliveryMode;
  startsAt: string;
  endsAt: string;
  stoppedAt: string | null;
  createdAt: string;
  createdBy: string | null;
  stoppedBy: string | null;
  /** `delivery_test_page`: sahifa → guruh. Seedda — `null`, birinchi so'rovda faol sahifalardan. */
  pages: Array<{ streamId: string; arm: DeliveryTestArmKey }> | null;
  sums: Record<DeliveryTestArmKey, ArmSums>;
}

const ZERO: ArmSums = { leads: 0, confirmed: 0, delivered: 0, refused: 0, sum: 0, sumSquares: 0 };
/** Har yetkazilgan lid natijasi bir xil (`value`) — yig'indi va kvadratlar yig'indisi shundan. */
const sums = (leads: number, confirmed: number, delivered: number, refused: number, value: number): ArmSums => ({
  leads, confirmed, delivered, refused, sum: delivered * value, sumSquares: delivered * value * value,
});

const tashkentMidnight = (at: number) => {
  const day = new Date(at + 5 * 3_600_000).toISOString().slice(0, 10);
  return Date.parse(`${day}T00:00:00+05:00`);
};

let tests: MockTest[] = [];
let nextId = 4;

/**
 * Seed (hozirga nisbatan): #3 — Simsiz quloqchinlar, Qisman va Bepul, ishlayapti (tasdiq % farqi ishonchli, qolgani
 * yetarli emas; backend TC2 sonlari: 250/500 va 200/500); #2 — Elektr choynak, Alohida va Qisman, tugagan, kam lid
 * («yetarli emas»); #1 — Oshxona tarozisi, muddatidan oldin to'xtatilgan, lidsiz.
 */
export function resetMockDeliveryTests(now = Date.now()): void {
  const midnight = tashkentMidnight(now);
  const at = (days: number) => new Date(midnight + days * DAY).toISOString();
  tests = [
    {
      id: '3', productId: '501', modeA: 'PARTIAL', modeB: 'FREE', startsAt: at(-10), endsAt: at(18), stoppedAt: null, createdAt: new Date(midnight - 10 * DAY - 3_600_000).toISOString(),
      createdBy: '900000007', stoppedBy: null, pages: null,
      sums: { A: sums(500, 250, 180, 40, 20_000), B: sums(500, 200, 140, 45, 23_000) },
    },
    {
      id: '2', productId: '503', modeA: 'SEPARATE', modeB: 'PARTIAL', startsAt: at(-45), endsAt: at(-15), stoppedAt: null, createdAt: new Date(midnight - 46 * DAY).toISOString(),
      createdBy: '900000007', stoppedBy: null, pages: [{ streamId: '9201', arm: 'A' }, { streamId: '9202', arm: 'B' }, { streamId: '9203', arm: 'A' }],
      sums: { A: sums(40, 17, 11, 4, 18_000), B: sums(38, 15, 10, 3, 21_000) },
    },
    {
      id: '1', productId: '502', modeA: 'PARTIAL', modeB: 'FREE', startsAt: at(-70), endsAt: at(-40), stoppedAt: at(-65), createdAt: new Date(midnight - 71 * DAY).toISOString(),
      createdBy: '900000008', stoppedBy: '900000008', pages: [{ streamId: '9101', arm: 'A' }, { streamId: '9102', arm: 'B' }],
      sums: { A: ZERO, B: ZERO },
    },
  ];
  nextId = 4;
}
resetMockDeliveryTests();

const scenario = (cookies: Record<string, string>) => cookies.mockDeliveryTests ?? '';

function stateOf(test: MockTest, now: number): DeliveryTestState {
  if (test.stoppedAt) return 'STOPPED';
  if (now >= Date.parse(test.endsAt)) return 'FINISHED';
  if (now < Date.parse(test.startsAt)) return 'SCHEDULED';
  return 'RUNNING';
}

function pagesOf(test: MockTest) {
  if (!test.pages) test.pages = mockActiveStreamIds(test.productId).map((streamId, index) => ({ streamId, arm: index % 2 === 0 ? 'A' : 'B' }));
  return { a: test.pages.filter((page) => page.arm === 'A').length, b: test.pages.filter((page) => page.arm === 'B').length };
}

function view(test: MockTest, now = Date.now()): DeliveryTest {
  const pages = pagesOf(test);
  return {
    id: test.id, productId: test.productId, modeA: test.modeA, modeB: test.modeB, startsAt: test.startsAt, endsAt: test.endsAt,
    stoppedAt: test.stoppedAt, state: stateOf(test, now), pagesA: pages.a, pagesB: pages.b, createdAt: test.createdAt,
  };
}

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part * 1000) / whole) / 10 : null);

function armRow(test: MockTest, arm: DeliveryTestArmKey, pages: number): DeliveryTestArm {
  const row = test.sums[arm];
  return {
    arm, mode: arm === 'A' ? test.modeA : test.modeB, pages, leads: row.leads, confirmed: row.confirmed,
    confirmRate: pct(row.confirmed, row.leads), delivered: row.delivered, refused: row.refused,
    saleRate: pct(row.delivered, row.delivered + row.refused), platformResult: row.sum,
    platformResultPerLead: row.leads ? Math.round(row.sum / row.leads) : null,
  };
}

export const DELIVERY_TEST_NOTE_MOCK = 'Ulushlar — ikki proporsiya z-testi (p-qiymat umumiy ulush bilan, 95% oraliq farq uchun); platforma natijasi — bir lidga o‘rtachalar farqi (Welch). p < 0.05 — ishonchli, aks holda «yetarli emas».';

function report(test: MockTest, now = Date.now()): DeliveryTestReport {
  const dto = view(test, now);
  const a = armRow(test, 'A', dto.pagesA);
  const b = armRow(test, 'B', dto.pagesB);
  const A = test.sums.A;
  const B = test.sums.B;
  return {
    test: dto,
    arms: [a, b],
    comparison: {
      confirmRate: compareProportions(a.confirmed, a.leads, b.confirmed, b.leads),
      saleRate: compareProportions(a.delivered, a.delivered + a.refused, b.delivered, b.delivered + b.refused),
      platformResultPerLead: compareMeans({ n: A.leads, sum: A.sum, sumSquares: A.sumSquares }, { n: B.leads, sum: B.sum, sumSquares: B.sumSquares }),
    },
    balanced: Math.abs(dto.pagesA - dto.pagesB) <= 1,
    generatedAt: new Date(now).toISOString(),
    note: DELIVERY_TEST_NOTE_MOCK,
  };
}

/** `ParseLeadIdPipe` (400) va «Sinov topilmadi» (404). */
function findTest(raw: unknown): { test: MockTest; error?: undefined } | { error: Response; test?: undefined } {
  const id = typeof raw === 'string' ? raw : '';
  if (!BIGINT.test(id)) return { error: fail(400, 'VALIDATION_ERROR', 'id musbat son bo‘lishi kerak') };
  const test = tests.find((item) => item.id === id);
  return test ? { test } : { error: fail(404, 'NOT_FOUND', 'Sinov topilmadi') };
}

const validIso = (value: unknown) => typeof value === 'string' && ISO.test(value) && !Number.isNaN(Date.parse(value));

/** Mock uchun ochiq: mahsulot bo'yicha sinovlar (e2e tekshiruvlari). */
export const mockDeliveryTestsOf = (productId?: string) => tests.filter((test) => !productId || test.productId === productId).map((test) => view(test));

export const deliveryTestsHandlers: HttpHandler[] = [
  http.get(`${API}/admin/delivery-tests`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (scenario(cookies) === 'forbidden') return fail(403, 'FORBIDDEN', 'Bu amal uchun ruxsat yetarli emas');
    if (scenario(cookies) === 'error') return fail(500, 'INTERNAL_ERROR', 'Ichki xato');
    const productId = new URL(request.url).searchParams.get('productId');
    if (productId !== null && !BIGINT.test(productId)) return rejected([{ field: 'productId', error: 'productId noto‘g‘ri' }]);
    const now = Date.now();
    const items = tests
      .filter((test) => productId === null || test.productId === productId)
      .sort((a, b) => Number(b.id) - Number(a.id))
      .slice(0, 200)
      .map((test) => view(test, now));
    return ok({ items });
  }),

  http.post(`${API}/admin/delivery-tests`, async ({ request, cookies }) => {
    const { denied, actor } = guard(request, cookies);
    if (denied) return denied;
    const raw = (await request.json().catch(() => ({}))) as unknown;
    const body = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
    const errors = [
      ...extraFields(Object.keys(body), CREATE_FIELDS),
      ...(typeof body.productId === 'string' && BIGINT.test(body.productId) ? [] : [{ field: 'productId', error: 'productId musbat son bo‘lishi kerak' }]),
      ...(['modeA', 'modeB'] as const).filter((field) => !MODES.includes(body[field] as DeliveryMode))
        .map((field) => ({ field, error: `${field} must be one of the following values: ${MODES.join(', ')}` })),
      ...(['startsAt', 'endsAt'] as const).filter((field) => !validIso(body[field]))
        .map((field) => ({ field, error: `${field} must be a valid ISO 8601 date string` })),
    ];
    if (errors.length) return rejected(errors);
    const productId = String(body.productId);
    const modeA = body.modeA as DeliveryMode;
    const modeB = body.modeB as DeliveryMode;
    if (modeA === modeB) return rejected([{ field: 'Ikki', error: 'Ikki rejim har xil bo‘lishi kerak' }]);
    const now = Date.now();
    const requested = Date.parse(String(body.startsAt));
    const startsAt = requested < now ? now : requested;
    const endsAt = Date.parse(String(body.endsAt));
    if (endsAt <= startsAt) return rejected([{ field: 'endsAt', error: 'endsAt boshlanishdan (va hozirdan) keyin bo‘lishi kerak' }]);
    const overlap = tests.find((test) => test.productId === productId && !test.stoppedAt && Date.parse(test.startsAt) < endsAt && Date.parse(test.endsAt) > startsAt);
    if (overlap) return fail(409, 'DELIVERY_TEST_OVERLAP', `Bu mahsulotda davri kesishadigan sinov bor (#${overlap.id})`);
    const test: MockTest = {
      id: String(nextId), productId, modeA, modeB, startsAt: new Date(startsAt).toISOString(), endsAt: new Date(endsAt).toISOString(),
      stoppedAt: null, createdAt: new Date(now).toISOString(), createdBy: actor.id, stoppedBy: null, pages: null, sums: { A: ZERO, B: ZERO },
    };
    nextId += 1;
    pagesOf(test);
    tests.unshift(test);
    // Backend `@Post()` — HttpCode yo'q, NestJS sukuti 201.
    return ok(view(test, now), 201);
  }),

  http.get(`${API}/admin/delivery-tests/:id`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const { test, error } = findTest(params.id);
    return error ?? ok(view(test));
  }),

  http.get(`${API}/admin/delivery-tests/:id/report`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (scenario(cookies) === 'reportError') return fail(500, 'INTERNAL_ERROR', 'Ichki xato');
    const { test, error } = findTest(params.id);
    return error ?? ok(report(test));
  }),

  http.post(`${API}/admin/delivery-tests/:id/stop`, ({ request, cookies, params }) => {
    const { denied, actor } = guard(request, cookies);
    if (denied) return denied;
    const { test, error } = findTest(params.id);
    if (error) return error;
    const now = Date.now();
    const state = stateOf(test, now);
    if (state === 'STOPPED' || state === 'FINISHED') return fail(409, 'DELIVERY_TEST_CLOSED', 'Sinov allaqachon tugagan');
    test.stoppedAt = new Date(now).toISOString();
    test.stoppedBy = actor.id;
    return ok(view(test, now));
  }),
];
