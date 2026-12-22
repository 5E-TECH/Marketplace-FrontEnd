import { http, type HttpHandler } from 'msw';
import type { ElchiForecast, ForecastDay, ForecastDispatch, ForecastDispatchPage } from '../../features/elchiForecast/model/forecastTypes';
import { REGION_TREE } from '../fixtures/regions';
import { API, addDays, fail, ok, seeded, tashkentDate } from '../utils';
import { guard } from './staff';

/**
 * Elchi quvvat prognozi (FE-79, ELC-7) — backend BE-101 (dev 1c296dd: `AdminElchiForecastController`,
 * `checkout-service/elchi-forecast.service.ts`) nusxasi. ADMIN, SUPERADMIN (boshqa rol — 403, tokensiz — 401).
 * - `GET /admin/elchi-forecast` — query DTO yo'q (har qanday parametr e'tiborsiz). Ertadan `DAYS` kun; viloyatlar SOATO
 *   tartibida, har kunda bir xil ro'yxat. Ertangi kun: `pending` (CONFIRMED, PICKING, PACKED) + o'rtacha; keyingi
 *   kunlar — faqat o'rtacha. O'rtacha = oxirgi 4 hafta haftaning shu kunidagi yangi buyurtmalar / 4 (2 xona),
 *   prognozga yuqoriga yaxlitlanib qo'shiladi.
 * - `GET /admin/elchi-forecast/dispatches?page&limit` — `@Type(() => Number) @IsInt @Min(1)` (+ `limit @Max(100)`),
 *   `forbidNonWhitelisted`; xabarlar class-validator tartibida. `page` ≤ 1 000 000 ga qisiladi; `totalPages` —
 *   `ceil(total / limit)` (bo'sh tarixda 0). Kunga bitta qator, yangisi tepada.
 * - Kunlik yuborish: server har kuni 18:00 dan (Toshkent) keyingi birinchi tekshiruvda kunning qatorini yaratadi va
 *   prognozni muzlatadi. Sukut kanal `off` (EQ-06 gacha) — qator `SKIPPED`, Elchi'ga yuborilmaydi.
 * - Taklif (backendda yo'q): `POST /admin/elchi-forecast/dispatches/{date}/retry` — faqat `FAILED` kun (§2.3).
 * Ssenariy cookie `mockElchiForecast`: `sent` — kanal `stub`, hammasi `SENT`; `failed` — oxirgi kun 4 urinishda xato
 * (adminlarga xabar); `retry` — oxirgi kun 2 urinish xato, keyingisi 15 daqiqada; `empty` — tarix bo'sh;
 * `noNames` — Elchi geo keshi javob bermadi (`regionName: null`); `missing` — hamma yo'l 404 (eski backend);
 * `error` — prognoz 500.
 */

const DAYS = 3;
const WEEKS = 4;
const SEND_TIME = '18:00';
const METHOD = 'PENDING_PLUS_WEEKDAY_AVG_4W';
const HISTORY_DAYS = 14;
const MAX_ATTEMPTS = 4;
const RETRY_MINUTES = 15;
const MAX_PAGE = 1_000_000;
const CHANNEL_ERROR = 'Elchi javob bermadi (504 Gateway Timeout)';
/** Viloyat «hajmi» (kuniga yangi buyurtma): poytaxt va katta viloyatlar ko'proq; Sirdaryo va Qoraqalpog'istonda buyurtma yo'q. */
const WEIGHT: Record<string, number> = { '1726': 9, '1727': 6, '1730': 6, '1718': 5, '1703': 5, '1714': 4, '1706': 3, '1710': 3, '1708': 2, '1712': 2, '1722': 2, '1733': 2 };
const REGIONS = REGION_TREE.filter((region) => region.satoCode in WEIGHT).map((region) => ({ code: region.satoCode, name: region.name }))
  .sort((a, b) => a.code.localeCompare(b.code));

/** Qo'lda qayta yuborilgan qatorlar (taklif) — ssenariy qatorlari ustidan. */
let retried = new Map<string, ForecastDispatch>();

const at = (day: string, clock: string) => new Date(`${day}T${clock}:00+05:00`).toISOString();
const minutes = (iso: string, count: number) => new Date(Date.parse(iso) + count * 60_000).toISOString();

/** Toshkent kunidagi yangi (bekor qilinmagan) lid buyurtmalari — kun va viloyat bo'yicha barqaror son. */
function ordersOn(day: string, code: string): number {
  const base = WEIGHT[code] ?? 0;
  const sunday = new Date(`${day}T00:00:00Z`).getUTCDay() === 0;
  return Math.max(0, Math.round((base + seeded(`${code}:${day}`, -2, 3)) * (sunday ? 0.5 : 1)));
}

/** Backend `compute`: `now` Toshkent kuni uchun prognoz (ertadan `DAYS` kun). */
export function computeMockForecast(now: number, names = true): ElchiForecast {
  const today = tashkentDate(now);
  const dates = Array.from({ length: DAYS }, (_, index) => addDays(today, index + 1));
  const days: ForecastDay[] = dates.map((date, index) => {
    const regions = REGIONS.map((region) => {
      let sum = 0;
      for (let week = 1; week <= WEEKS; week += 1) sum += ordersOn(addDays(date, -7 * week), region.code);
      const pending = index === 0 ? seeded(`${region.code}:pending:${today}`, 0, (WEIGHT[region.code] ?? 0) + 1) : 0;
      return { regionSoato: region.code, regionName: names ? region.name : null, pending, average: Math.round((sum / WEEKS) * 100) / 100, forecast: pending + Math.ceil(sum / WEEKS) };
    });
    return { date, total: regions.reduce((sum, region) => sum + region.forecast, 0), regions };
  });
  return { key: `elchi-forecast:${today}`, asOfDate: today, generatedAt: new Date(now).toISOString(), method: METHOD, weeks: WEEKS, days };
}

/** Kunning qatori: 18:00 dagi tekshiruvda yaratiladi (prognoz muzlatiladi); kanal holatiga qarab. */
function dispatchOn(day: string, scenario: string): ForecastDispatch {
  const createdAt = at(day, SEND_TIME);
  const forecast = computeMockForecast(Date.parse(createdAt), scenario !== 'noNames');
  const enabled = ['sent', 'failed', 'retry'].includes(scenario);
  return {
    date: day, status: enabled ? 'SENT' : 'SKIPPED', channel: enabled ? 'stub' : 'off', attempts: enabled ? 1 : 0, lastError: null,
    lastAttemptAt: enabled ? createdAt : null, nextAttemptAt: null, sentAt: enabled ? createdAt : null, reference: null, alertedAt: null,
    nextDayTotal: forecast.days[0]?.total ?? 0, forecast, createdAt,
  };
}

const scenarioOf = (cookies: Record<string, string>) => cookies.mockElchiForecast ?? '';

/** Tarix (yangisi tepada): oxirgi 14 kun; bugungisi — 18:00 o'tgan bo'lsa. */
function journal(cookies: Record<string, string>, now = Date.now()): ForecastDispatch[] {
  const scenario = scenarioOf(cookies);
  if (scenario === 'empty') return [];
  const today = tashkentDate(now);
  const clock = new Date(now + 5 * 3_600_000).toISOString().slice(11, 16);
  const last = clock >= SEND_TIME ? today : addDays(today, -1);
  const rows = Array.from({ length: HISTORY_DAYS }, (_, index) => dispatchOn(addDays(last, -index), scenario));
  const [latest] = rows;
  if (scenario === 'failed') {
    const lastAttemptAt = minutes(latest.createdAt, RETRY_MINUTES * (MAX_ATTEMPTS - 1));
    rows[0] = { ...latest, status: 'FAILED', attempts: MAX_ATTEMPTS, lastError: CHANNEL_ERROR, lastAttemptAt, sentAt: null, alertedAt: lastAttemptAt };
  }
  if (scenario === 'retry') {
    const lastAttemptAt = minutes(latest.createdAt, RETRY_MINUTES);
    rows[0] = { ...latest, status: 'PENDING', attempts: 2, lastError: CHANNEL_ERROR, lastAttemptAt, sentAt: null, nextAttemptAt: minutes(lastAttemptAt, RETRY_MINUTES) };
  }
  return rows.map((row) => retried.get(row.date) ?? row);
}

export function resetMockElchiForecast(): void {
  retried = new Map();
}

/** class-validator xabarlari (backend kabi): `message: string[]`, `details: [{field, error}]`. */
const invalid = (errors: ReadonlyArray<{ field: string; error: string }>) =>
  fail(400, 'VALIDATION_ERROR', errors.map((item) => item.error), undefined, { details: errors.map((item) => ({ ...item })) });

/**
 * `@Type(() => Number) @IsInt() @Min(1) [@Max(100)]`: qiymat `Number()` bilan o'giriladi (bo'sh — 0, takrorlangan
 * parametr — NaN); xabarlar teskari tartibda (Max, Min, IsInt).
 */
function intErrors(url: URL, field: string, max?: number) {
  const values = url.searchParams.getAll(field);
  if (!values.length) return [];
  const value = values.length > 1 ? Number.NaN : Number(values[0]);
  const errors: Array<{ field: string; error: string }> = [];
  if (max !== undefined && !(value <= max)) errors.push({ field, error: `${field} must not be greater than ${max.toString()}` });
  if (!(value >= 1)) errors.push({ field, error: `${field} must not be less than 1` });
  if (!Number.isInteger(value)) errors.push({ field, error: `${field} must be an integer number` });
  return errors;
}

const positive = (raw: string | null, fallback: number, max: number) => {
  const value = Math.trunc(Number(raw));
  return Number.isFinite(value) && value >= 1 ? Math.min(value, max) : fallback;
};

export const elchiForecastHandlers: HttpHandler[] = [
  http.get(`${API}/admin/elchi-forecast`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const scenario = scenarioOf(cookies);
    if (scenario === 'missing') return fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/admin/elchi-forecast');
    if (scenario === 'error') return fail(500, 'INTERNAL_ERROR', 'Ichki xato');
    return ok(computeMockForecast(Date.now(), scenario !== 'noNames'));
  }),

  http.get(`${API}/admin/elchi-forecast/dispatches`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (scenarioOf(cookies) === 'missing') return fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/admin/elchi-forecast/dispatches');
    const url = new URL(request.url);
    const extra = [...new Set(url.searchParams.keys())].filter((key) => !['page', 'limit'].includes(key)).map((field) => ({ field, error: `property ${field} should not exist` }));
    const errors = [...extra, ...intErrors(url, 'page'), ...intErrors(url, 'limit', 100)];
    if (errors.length) return invalid(errors);
    const page = positive(url.searchParams.get('page'), 1, MAX_PAGE);
    const limit = positive(url.searchParams.get('limit'), 20, 100);
    const rows = journal(cookies);
    const body: ForecastDispatchPage = { items: rows.slice((page - 1) * limit, page * limit), total: rows.length, page, limit, totalPages: Math.ceil(rows.length / limit) };
    return ok(body);
  }),

  // Taklif (§2.3): yuborilmagan kunni qo'lda qayta yuborish — bitta qo'shimcha urinish, javob — yangilangan qator.
  http.post(`${API}/admin/elchi-forecast/dispatches/:date/retry`, async ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (scenarioOf(cookies) === 'missing') return fail(404, 'NOT_FOUND', `Cannot POST /api/v1/admin/elchi-forecast/dispatches/${String(params.date)}/retry`);
    const body = (await request.json().catch(() => ({}))) as unknown;
    const keys = body && typeof body === 'object' && !Array.isArray(body) ? Object.keys(body) : [];
    if (keys.length) return invalid(keys.map((field) => ({ field, error: `property ${field} should not exist` })));
    const date = String(params.date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail(400, 'VALIDATION_ERROR', 'Kun YYYY-MM-DD bo‘lishi kerak');
    const row = journal(cookies).find((item) => item.date === date);
    if (!row) return fail(404, 'NOT_FOUND', 'Bu kun uchun yuborish yo‘q');
    if (row.status !== 'FAILED') return fail(409, 'ELCHI_FORECAST_NOT_FAILED', 'Faqat yuborilmagan (urinishlari tugagan) kunni qayta yuborish mumkin');
    const now = new Date().toISOString();
    const updated: ForecastDispatch = { ...row, status: 'SENT', attempts: row.attempts + 1, lastAttemptAt: now, sentAt: now, nextAttemptAt: null };
    retried.set(date, updated);
    return ok(updated);
  }),
];
