import type { components } from '../../generated/api-types';
import { addDays, tashkentDate } from '../utils';

type Schemas = components['schemas'];

/**
 * Sotuvchi integratsiyalari (FE-28; BE-14 postback, BE-31 Meta CAPI, BE-43 lid API kalitlari): jurnal qatorlari,
 * sir va token (faqat mock ichida — javobda hech qachon qaytmaydi), kalitlar. Vaqtlar baza yaratilgan paytga nisbatan.
 */

export type MockPostbackEvent = Schemas['AffiliatePostbackDto']['event'] | 'test';

export interface MockAttempt {
  at: string;
  responseCode: number | null;
  error: string | null;
}

/** Postback qatori: backend `AffiliatePostbackDto` + taklif (§2) uchun so'rov manzili va urinishlar. */
export interface MockPostback {
  id: string;
  streamId: string;
  streamCode: string;
  leadId: string | null;
  event: MockPostbackEvent;
  status: Schemas['AffiliatePostbackDto']['status'];
  attempts: number;
  responseCode: number | null;
  deliveredAt: string | null;
  nextAttemptAt: string | null;
  createdAt: string;
  url: string | null;
  responseBody: string | null;
  attemptLog: MockAttempt[];
}

export interface MockCapiDelivery extends Omit<Schemas['AffiliateCapiDeliveryDto'], 'leadId'> {
  streamId: string;
  leadId: string;
  attemptLog: MockAttempt[];
}

export type MockApiKey = Schemas['AffiliateApiKeyDto'] & {
  ownerId: string;
  /** To'liq kalit — faqat mock ichida (backendda faqat xeshi); javobda faqat yaratilganda. */
  key: string;
  name: string | null;
  last4: string;
  throttledToday: number;
  lastThrottledAt: string | null;
};

/** Sahifaning sir va tokeni: backend shifrlab saqlaydi, javobda faqat `hasPostbackSecret` / `hasCapiToken`. */
export interface MockStreamSecrets {
  postbackSecret: string | null;
  postbackSecretSetAt: string | null;
  capiToken: string | null;
  capiTokenSetAt: string | null;
}

/** Ikkinchi sotuvchi (Sevara Yusupova, U-0010) — TC6: uning sahifasi va jurnali birinchi sotuvchiga ko'rinmaydi. */
export const SECOND_SELLER_ID = 'U-0010';
export const FIRST_STREAM_URL = 'https://trk.example.uz/postback?status={status}&lead={lead_id}&click={click_id}&sub1={sub1}';
const SECOND_STREAM_URL = 'https://track.sevara-shop.uz/pb?event={status}&id={lead_id}';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const iso = (at: number) => new Date(at).toISOString();

/** Makrolar qiymat bilan: `{status}` → hodisa, `{lead_id}` → lid raqami, `{click_id}` → klik, `{sub1}` → sub1. */
export function postbackRequestUrl(template: string, event: MockPostbackEvent, leadId: string | null, sub1: string | null = 'fb-reels-1'): string {
  const values: Record<string, string> = {
    status: event,
    lead_id: leadId ?? '',
    click_id: leadId ? `c${leadId}x7` : '',
    product_id: '501',
    sub1: sub1 ?? '',
    sub2: '', sub3: '', sub4: '', sub5: '',
  };
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? encodeURIComponent(values[key]) : match));
}

/** Urinishlar vaqti: 1, 2, 4, 8 daqiqadan keyin (BE-14). */
export function attemptTimes(start: number, count: number): number[] {
  const steps = [0, 1, 2, 4, 8];
  let at = start;
  return Array.from({ length: count }, (_, index) => (at += steps[index] * MINUTE));
}

interface PostbackSeed {
  streamId: string;
  streamCode: string;
  url: string;
  leadId: string | null;
  event: MockPostbackEvent;
  ago: number;
  /** `ok` — 200; `retrying` — 503, navbatda; `failed` — 5 urinish 500; `skipped` — manzil yo'q edi. */
  outcome: 'ok' | 'retrying' | 'failed' | 'skipped';
  attempts?: number;
}

function postback(id: number, seed: PostbackSeed, now: number): MockPostback {
  const created = now - seed.ago;
  const base = {
    id: String(id),
    streamId: seed.streamId,
    streamCode: seed.streamCode,
    leadId: seed.leadId,
    event: seed.event,
    createdAt: iso(created),
    url: seed.outcome === 'skipped' ? null : postbackRequestUrl(seed.url, seed.event, seed.leadId),
  };
  if (seed.outcome === 'skipped') {
    return { ...base, status: 'FAILED', attempts: 0, responseCode: null, deliveredAt: null, nextAttemptAt: null, responseBody: null, attemptLog: [] };
  }
  if (seed.outcome === 'ok') {
    const at = created + 2_000;
    return {
      ...base, status: 'SENT', attempts: 1, responseCode: 200, deliveredAt: iso(at), nextAttemptAt: null,
      responseBody: 'OK', attemptLog: [{ at: iso(at), responseCode: 200, error: null }],
    };
  }
  const count = seed.outcome === 'failed' ? 5 : seed.attempts ?? 2;
  const times = attemptTimes(created + 2_000, count);
  const code = seed.outcome === 'failed' ? 500 : 503;
  const log = times.map((at) => ({ at: iso(at), responseCode: code, error: code === 500 ? 'Internal Server Error' : 'Service Unavailable' }));
  if (seed.outcome === 'failed') {
    return { ...base, status: 'FAILED', attempts: 5, responseCode: 500, deliveredAt: null, nextAttemptAt: null, responseBody: '{"error":"internal"}', attemptLog: log };
  }
  const next = times[times.length - 1] + [1, 2, 4, 8][Math.min(count, 4) - 1] * MINUTE;
  return { ...base, status: 'PENDING', attempts: count, responseCode: 503, deliveredAt: null, nextAttemptAt: iso(Math.max(next, now + 3 * MINUTE)), responseBody: 'Service Unavailable', attemptLog: log };
}

export function mockPostbacks(now = Date.now()): MockPostback[] {
  const a = { streamId: '331', streamCode: 'k7m2qa', url: FIRST_STREAM_URL };
  const b = { streamId: '332', streamCode: 'p3v9tx', url: FIRST_STREAM_URL };
  const c = { streamId: '3391', streamCode: 's4n8yd', url: SECOND_STREAM_URL };
  const seeds: PostbackSeed[] = [
    { ...a, leadId: '7128', event: 'lead', ago: 6 * MINUTE, outcome: 'retrying', attempts: 2 },
    { ...a, leadId: '7124', event: 'confirmed', ago: 38 * MINUTE, outcome: 'ok' },
    { ...a, leadId: '7124', event: 'lead', ago: 52 * MINUTE, outcome: 'ok' },
    { ...a, leadId: '7119', event: 'delivered', ago: 2 * HOUR, outcome: 'ok' },
    { ...a, leadId: '7117', event: 'rejected', ago: 3 * HOUR, outcome: 'failed' },
    { ...a, leadId: '7111', event: 'lead', ago: 5 * HOUR, outcome: 'ok' },
    { ...a, leadId: null, event: 'test', ago: 7 * HOUR, outcome: 'ok' },
    { ...a, leadId: '7098', event: 'confirmed', ago: DAY + 2 * HOUR, outcome: 'ok' },
    { ...a, leadId: '7098', event: 'lead', ago: DAY + 3 * HOUR, outcome: 'ok' },
    { ...b, leadId: '7090', event: 'lead', ago: DAY + 5 * HOUR, outcome: 'skipped' },
    { ...a, leadId: '7085', event: 'delivered', ago: 2 * DAY + HOUR, outcome: 'ok' },
    { ...a, leadId: '7071', event: 'lead', ago: 3 * DAY + 4 * HOUR, outcome: 'ok' },
    { ...a, leadId: '7064', event: 'confirmed', ago: 4 * DAY + 2 * HOUR, outcome: 'ok' },
    { ...a, leadId: '7040', event: 'lead', ago: 12 * DAY, outcome: 'ok' },
    { ...c, leadId: '7130', event: 'lead', ago: 20 * MINUTE, outcome: 'ok' },
    { ...c, leadId: '7101', event: 'confirmed', ago: DAY, outcome: 'ok' },
  ];
  return seeds.map((seed, index) => postback(5600 - index, seed, now));
}

export function mockCapiDeliveries(now = Date.now()): MockCapiDelivery[] {
  const sent = (id: string, leadId: string, event: 'LEAD' | 'PURCHASE', ago: number, value: number | null): MockCapiDelivery => {
    const at = now - ago;
    return {
      id, streamId: '331', streamCode: 'k7m2qa', leadId, event, status: 'SENT', attempts: 1, responseCode: 200, lastError: null, value,
      deliveredAt: iso(at + 1_000), nextAttemptAt: null, createdAt: iso(at), attemptLog: [{ at: iso(at + 1_000), responseCode: 200, error: null }],
    };
  };
  return [
    sent('612', '7124', 'LEAD', 52 * MINUTE, null),
    sent('611', '7119', 'PURCHASE', 2 * HOUR, 292_000),
    sent('610', '7111', 'LEAD', 5 * HOUR, null),
    sent('609', '7098', 'LEAD', DAY + 3 * HOUR, null),
    sent('608', '7085', 'PURCHASE', 2 * DAY + HOUR, 317_000),
  ];
}

export function mockStreamSecrets(now = Date.now()): Record<string, MockStreamSecrets> {
  const setAt = iso(now - 7 * DAY);
  return {
    '331': { postbackSecret: 'pbs_7Qm2xK9pL3vN8rT1wY6zB4cD0fG5hJ2s', postbackSecretSetAt: setAt, capiToken: 'EAAGm0PX4ZCpsBAKZB3f', capiTokenSetAt: setAt },
    '3391': { postbackSecret: 'pbs_s4n8ydSevaraYusupovaSecret0001', postbackSecretSetAt: setAt, capiToken: null, capiTokenSetAt: null },
  };
}

export function mockApiKeys(now = Date.now()): MockApiKey[] {
  const day = (offset: number) => `${addDays(tashkentDate(now), offset)}T05:12:00.000Z`;
  return [
    {
      id: '42', ownerId: 'U-0001', prefix: 'elk_7Qm2', key: 'elk_7Qm2xK9pL3vN8rT1wY6zB4cD0fG5hJ2s', name: 'Asosiy landing', last4: 'hJ2s',
      rateLimitPerMinute: 60, createdAt: day(-12), lastUsedAt: iso(now - 40 * MINUTE), revokedAt: null, throttledToday: 0, lastThrottledAt: null,
    },
    {
      id: '37', ownerId: 'U-0001', prefix: 'elk_Pq8v', key: 'elk_Pq8vR2mT6yW1zA9cE4gH7kL3nB5dF0sX', name: 'Eski sayt', last4: 'F0sX',
      rateLimitPerMinute: 60, createdAt: day(-40), lastUsedAt: day(-21), revokedAt: day(-20), throttledToday: 0, lastThrottledAt: null,
    },
    {
      id: '45', ownerId: SECOND_SELLER_ID, prefix: 'elk_Sv4n', key: 'elk_Sv4n8yDsEvArAyUsUpOvA0kEy00001aa', name: 'Sevara landing', last4: '01aa',
      rateLimitPerMinute: 60, createdAt: day(-3), lastUsedAt: null, revokedAt: null, throttledToday: 0, lastThrottledAt: null,
    },
  ];
}

/** Ikkinchi sotuvchining sahifasi (TC6): birinchi sotuvchi uni ro'yxatda ham, jurnalda ham ko'rmaydi. */
export function secondSellerStreams(now = Date.now()): Schemas['AffiliateStreamDto'][] {
  return [{
    id: '3391', code: 's4n8yd', link: 'https://elchi.example/s4n8yd', productId: '502', productName: 'Oshxona tarozisi', template: 'STANDART',
    salePrice: 189_000, status: 'ACTIVE', sub1: null, sub2: null, sub3: null, sub4: null, sub5: null, metaPixelId: null, tiktokPixelId: null,
    postbackUrl: SECOND_STREAM_URL, hasPostbackSecret: true, hasCapiToken: false, postbackSecretSetAt: null, capiTokenSetAt: null,
    hasTiktokToken: false, tiktokTokenSetAt: null, clicks: 120, leads: 9, sales: 2,
    createdAt: iso(now - 9 * DAY),
  }];
}
