import { http, type HttpHandler } from 'msw';
import type { ElchiForecast, ForecastRegion, ForecastSend } from '../../features/elchiForecast/model/forecastTypes';
import { REGION_TREE } from '../fixtures/regions';
import { API, addDays, fail, ok, pageOf, seeded, tashkentDate } from '../utils';
import { extraFields, guard, rejected } from './staff';

/**
 * Elchi quvvat prognozi (FE-79, ELC-7) — TAKLIF (backendda yo'q, BE-101; docs/api-taklif/fe-79-ab-test-elchi-prognoz.md).
 * Mock taklif qilingan shartnomani bajaradi: `GET /admin/integration/elchi-forecast?days=1..14` (sukut 7; boshqa
 * parametr — 400 `forbidNonWhitelisted`), `GET …/sends?page&limit` (yangisi oldin, `limit` ≤ 100),
 * `POST …/send` (tana bo'sh; navbatdagi yuborish bor — 409 `FORECAST_SEND_PENDING`). ADMIN, SUPERADMIN.
 * Jadval: har kuni 18:00 (Toshkent) — oxirgi 14 kun yuborilgan; 18:00 dan keyin bugungisi ham.
 * Ssenariy cookie `mockElchiForecast`: `failed` — kechagi yuborish 3 urinishda xato; `missing` — hamma yo'l 404
 * (backendda hali yo'q); `error` — prognoz 500.
 */

const SCHEDULE = '18:00';
const RECIPIENTS = 2;
const HISTORY_DAYS = 14;
const MAX_DAYS = 14;
/** Viloyat «hajmi» (posilka kuniga): poytaxt va katta viloyatlar ko'proq. */
const WEIGHT: Record<string, number> = { '1726': 46, '1727': 28, '1730': 26, '1718': 24, '1703': 22, '1714': 20, '1706': 16, '1710': 15 };
const FAILED_ERROR = 'Elchi javob bermadi (504 Gateway Timeout) — 3 urinish';

let sends: ForecastSend[] = [];
let manualId = 1;

const at = (day: string, clock: string) => new Date(`${day}T${clock}:00+05:00`).toISOString();

/** Viloyatlar × kunlar: kun va viloyat bo'yicha barqaror son (har ochilganda bir xil). */
function regionsFor(from: string, days: number): ForecastRegion[] {
  const dates = Array.from({ length: days }, (_, index) => addDays(from, index));
  return REGION_TREE.map((region) => {
    const base = WEIGHT[region.satoCode] ?? 9;
    const parcels = dates.map((day) => {
      const weekend = new Date(`${day}T00:00:00Z`).getUTCDay() === 0;
      const value = base + seeded(`${region.satoCode}:${day}`, -3, 6);
      return Math.max(0, weekend ? Math.round(value * 0.6) : value);
    });
    return { regionCode: region.satoCode, name: region.name, parcels, total: parcels.reduce((sum, value) => sum + value, 0) };
  }).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

function scheduledSend(day: string, status: ForecastSend['status'] = 'SENT'): ForecastSend {
  const regions = regionsFor(addDays(day, 1), 7);
  const failed = status === 'FAILED';
  return {
    id: `S-${day}`, day, forecastFrom: addDays(day, 1), days: 7, status, trigger: 'SCHEDULE', createdAt: at(day, SCHEDULE),
    sentAt: failed ? null : at(day, '18:01'), attempts: failed ? 3 : 1, total: regions.reduce((sum, region) => sum + region.total, 0),
    regions: regions.length, error: failed ? FAILED_ERROR : null, actorName: null,
  };
}

/** Oxirgi 14 kun jadval yuborishlari (bugungisi — 18:00 o'tgan bo'lsa). */
export function resetMockElchiForecast(now = Date.now()): void {
  const today = tashkentDate(now);
  const clock = new Date(now + 5 * 3_600_000).toISOString().slice(11, 16);
  const last = clock >= SCHEDULE ? today : addDays(today, -1);
  sends = Array.from({ length: HISTORY_DAYS }, (_, index) => scheduledSend(addDays(last, -index)));
  manualId = 1;
}
resetMockElchiForecast();

const scenario = (cookies: Record<string, string>) => cookies.mockElchiForecast ?? '';

/** `failed` ssenariysi: eng oxirgi jadval yuborishi — xato (qo'lda qayta yuborilgunicha). */
function journal(cookies: Record<string, string>): ForecastSend[] {
  if (scenario(cookies) !== 'failed') return sends;
  const manual = sends.filter((send) => send.trigger === 'MANUAL');
  const scheduled = sends.filter((send) => send.trigger === 'SCHEDULE');
  const [latest, ...rest] = scheduled;
  return [...manual, ...(latest ? [{ ...latest, status: 'FAILED' as const, sentAt: null, attempts: 3, error: FAILED_ERROR }] : []), ...rest]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

const missing = () => fail(404, 'NOT_FOUND', 'Cannot GET');

export const elchiForecastHandlers: HttpHandler[] = [
  http.get(`${API}/admin/integration/elchi-forecast`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (scenario(cookies) === 'missing') return missing();
    if (scenario(cookies) === 'error') return fail(500, 'INTERNAL_ERROR', 'Ichki xato');
    const url = new URL(request.url);
    const raw = url.searchParams.get('days');
    const errors = [
      ...extraFields(url.searchParams.keys(), ['days']),
      ...(raw !== null && !(/^\d+$/.test(raw) && Number(raw) >= 1 && Number(raw) <= MAX_DAYS) ? [{ field: 'days', error: `days 1 dan ${MAX_DAYS.toString()} gacha butun son` }] : []),
    ];
    if (errors.length) return rejected(errors);
    const days = raw === null ? 7 : Number(raw);
    const now = Date.now();
    const from = addDays(tashkentDate(now), 1);
    const regions = regionsFor(from, days);
    const dates = Array.from({ length: days }, (_, index) => addDays(from, index));
    const totals = dates.map((_, index) => regions.reduce((sum, region) => sum + region.parcels[index], 0));
    const body: ElchiForecast = {
      generatedAt: at(tashkentDate(now), '06:00'),
      dates,
      regions,
      totals,
      total: totals.reduce((sum, value) => sum + value, 0),
      schedule: { time: SCHEDULE, recipients: RECIPIENTS },
      lastSend: journal(cookies)[0] ?? null,
    };
    return ok(body);
  }),

  http.get(`${API}/admin/integration/elchi-forecast/sends`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (scenario(cookies) === 'missing') return missing();
    const url = new URL(request.url);
    const errors = extraFields(url.searchParams.keys(), ['page', 'limit']);
    for (const [field, max] of [['page', null], ['limit', 100]] as const) {
      const value = url.searchParams.get(field);
      if (value !== null && !(/^\d+$/.test(value) && Number(value) >= 1 && (max === null || Number(value) <= max))) {
        errors.push({ field, error: max === null ? `${field} must not be less than 1` : `${field} must not be greater than ${max.toString()}` });
      }
    }
    if (errors.length) return rejected(errors);
    const page = pageOf(journal(cookies), url, 20);
    return ok({ items: page.items, total: page.total, page: page.page, limit: page.limit });
  }),

  http.post(`${API}/admin/integration/elchi-forecast/send`, async ({ request, cookies }) => {
    const { denied, actor } = guard(request, cookies);
    if (denied) return denied;
    if (scenario(cookies) === 'missing') return fail(404, 'NOT_FOUND', 'Cannot POST');
    const raw = (await request.json().catch(() => ({}))) as unknown;
    const body = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
    const errors = extraFields(Object.keys(body), []);
    if (errors.length) return rejected(errors);
    if (journal(cookies)[0]?.status === 'PENDING') return fail(409, 'FORECAST_SEND_PENDING', 'Prognoz yuborilmoqda — tugashini kuting');
    const now = Date.now();
    const today = tashkentDate(now);
    const regions = regionsFor(addDays(today, 1), 7);
    const send: ForecastSend = {
      id: `M-${(manualId++).toString()}`, day: today, forecastFrom: addDays(today, 1), days: 7, status: 'SENT', trigger: 'MANUAL',
      createdAt: new Date(now).toISOString(), sentAt: new Date(now + 1000).toISOString(), attempts: 1,
      total: regions.reduce((sum, region) => sum + region.total, 0), regions: regions.length, error: null, actorName: actor.name,
    };
    sends = [send, ...sends];
    return ok(send);
  }),
];
