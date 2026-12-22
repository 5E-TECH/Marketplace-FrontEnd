import { describe, expect, it } from 'vitest';
import type { SellerMeasure, SellerOverview } from '../../sellerQuality/model/sellerQualityTypes';
import { ratingIncidentOf, ratingsParams, readSellerRating, type IncidentRow } from '../api/ratingApi';
import type { RatingDay, SellerQuality, SellerRating } from '../model/ratingTypes';
import {
  DEFAULT_RATING_RULES,
  NO_EFFECT,
  RATING_CALC_TIME,
  currentSanction,
  dayOptions,
  effectOf,
  heroState,
  historySlots,
  isLow,
  nextCalcAt,
  ratingParams,
  ratingRulesOf,
  thresholdOf,
  trendOf,
} from './ratingRules';

const NOW = Date.parse('2027-01-14T09:37:00Z');
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();

/** BE-83 `AffiliateQualityDayDto`: davr — shu kun oxirigacha 7 kun (Toshkent), hisob — ertasi 00:42. */
const day = (date: string, patch: Partial<RatingDay> = {}): RatingDay => ({
  day: date,
  from: iso(Date.parse(`${date}T00:00:00+05:00`) - 6 * DAY),
  to: iso(Date.parse(`${date}T00:00:00+05:00`) + DAY),
  leads: 64,
  validLeads: 40,
  confirmed: 14,
  delivered: 8,
  refused: 3,
  validRate: 63,
  confirmRate: 35,
  saleRate: 73,
  quality: 'OK',
  lowReasons: [],
  rules: DEFAULT_RATING_RULES,
  computedAt: `${date}T19:42:00.000Z`,
  ...patch,
});

const quality = (rating: RatingDay | null, history: RatingDay[] = rating ? [rating] : []): SellerQuality => ({
  from: iso(NOW - 7 * DAY),
  to: iso(NOW),
  rules: DEFAULT_RATING_RULES,
  leads: 12,
  validLeads: 9,
  confirmed: 3,
  validRate: 75,
  confirmRate: 33,
  quality: 'NOT_RATED',
  warnings: { total: 0, inPeriod: 0, lastAt: null },
  sanction: null,
  heldFees: { count: 0, amount: 0 },
  measures: [],
  measuresTotal: 0,
  rating,
  ratingHistory: history,
});

const rating = (latest: RatingDay | null): { available: true; data: SellerRating } => ({
  available: true,
  data: { quality: quality(latest), ratingSupported: true },
});

const measure = (id: string, action: SellerMeasure['action'], createdAt: number, patch: Partial<SellerMeasure> = {}): SellerMeasure => ({
  id,
  action,
  streamId: null,
  streamCode: null,
  leadId: null,
  reason: `sabab ${id}`,
  createdAt: iso(createdAt),
  ...patch,
});

const overview = (patch: Partial<SellerOverview> = {}): SellerOverview => ({
  sanction: null,
  heldFees: { count: 0, amount: 0, items: [] },
  streams: [],
  rules: { windowDays: 7, minLeads: 50, validPercent: 60, confirmPercent: 25 },
  ...patch,
});

describe('readSellerRating — GET /affiliate/quality (BE-83)', () => {
  it('reyting maydonlari bor: oxirgi kun va tarix', () => {
    const latest = day('2027-01-13', { quality: 'LOW', lowReasons: ['VALID'] });
    const read = readSellerRating(quality(latest, [latest, day('2027-01-11')]));
    expect(read.ratingSupported).toBe(true);
    expect(read.quality.rating?.day).toBe('2027-01-13');
    expect(read.quality.ratingHistory.map((item) => item.day)).toEqual(['2027-01-13', '2027-01-11']);
  });

  it('eski backend (reyting maydonlarisiz, salePercent yo‘q) — «server hali bermaydi», jonli qator qoladi', () => {
    const legacy: Record<string, unknown> = { ...quality(null), rules: { windowDays: 7, minLeads: 50, validPercent: 60, confirmPercent: 25 } };
    delete legacy.rating;
    delete legacy.ratingHistory;
    const read = readSellerRating(legacy);
    expect(read.ratingSupported).toBe(false);
    expect(read.quality.rules.salePercent).toBeNull();
    expect(read.quality.ratingHistory).toEqual([]);
    expect(read.quality.leads).toBe(12);
  });

  it('hali hisoblanmagan: rating null, tarix bo‘sh', () => {
    const read = readSellerRating(quality(null));
    expect(read.ratingSupported).toBe(true);
    expect(heroState({ available: true, data: read }, false, null)).toBe('notComputed');
  });
});

describe('ratingIncidentOf — past reyting hodisasi (GET /admin/fraud/incidents?rule=QUALITY)', () => {
  const row = (evidence: Record<string, unknown> | null, patch: Partial<IncidentRow> = {}): IncidentRow => ({
    id: '41', status: 'OPEN', affiliateId: '21', evidence, proposedAction: 'WARN', detectedAt: '2027-01-13T19:42:00.000Z', closedAt: null, ...patch,
  });

  it('kunlik reyting dalili — kun, lid, foizlar va sabablar', () => {
    const incident = ratingIncidentOf(row({ source: 'AFFILIATE_DAILY_RATING', day: '2027-01-13', leads: 64, validRate: 53, confirmRate: 30, saleRate: null, lowReasons: ['VALID', 'BAD'] }));
    expect(incident).toMatchObject({ id: '41', affiliateId: '21', status: 'OPEN', proposedAction: 'WARN', day: '2027-01-13', leads: 64, validRate: 53, saleRate: null, lowReasons: ['VALID'] });
  });

  it('sahifa sifati tekshiruvi (boshqa manba) — reytingga kirmaydi', () => {
    expect(ratingIncidentOf(row({ leads: 51, validRate: 55 }))).toBeNull();
    expect(ratingIncidentOf(row(null))).toBeNull();
  });
});

describe('heroState — sotuvchi-reyting holatlari', () => {
  it('yuklanish, xato, server bermaydi, hali hisoblanmagan', () => {
    expect(heroState(undefined, false, null)).toBe('loading');
    expect(heroState(undefined, true, null)).toBe('error');
    expect(heroState({ available: false }, false, null)).toBe('missing');
    expect(heroState({ available: true, data: { quality: quality(null), ratingSupported: false } }, false, null)).toBe('missing');
    expect(heroState(rating(null), false, null)).toBe('notComputed');
  });

  it('daraja va jazo: me’yorda, hisoblanmagan, past — ogohlantirish / haq ushlanadi, blok', () => {
    expect(heroState(rating(day('2027-01-13')), false, null)).toBe('ok');
    expect(heroState(rating(day('2027-01-13', { quality: 'NOT_RATED' })), false, null)).toBe('notRated');
    const low = rating(day('2027-01-13', { quality: 'LOW', lowReasons: ['VALID'] }));
    expect(heroState(low, false, null)).toBe('low');
    expect(heroState(low, false, 'WARNING')).toBe('lowWarning');
    expect(heroState(low, false, 'HOLD')).toBe('lowHold');
    expect(heroState(low, false, 'BLOCKED')).toBe('blocked');
  });
});

describe('effectOf — ta’sir BE-66 choralaridan', () => {
  it('amaldagi ogohlantirish: sabab va «… gacha» = yaratilgan + 30 kun', () => {
    const warn = measure('3', 'WARN', NOW - 5 * DAY, { streamCode: 'ab12' });
    const effect = effectOf(overview({ sanction: { kind: 'WARNING', since: warn.createdAt } }), [warn], NOW, 30);
    expect(effect.warning).toEqual({ since: warn.createdAt, until: iso(NOW + 25 * DAY), reason: 'sabab 3', measureId: '3', streamCode: 'ab12' });
    expect(currentSanction(effect, null)).toBe('WARNING');
  });

  it('30 kundan eski ogohlantirish — amalda emas', () => {
    const effect = effectOf(overview(), [measure('1', 'WARN', NOW - 31 * DAY)], NOW, 30);
    expect(effect.warning).toBeNull();
    expect(currentSanction(effect, 'WARNING')).toBeNull();
  });

  it('choralar kelmasa — server jazosidan, sababsiz', () => {
    const since = iso(NOW - 2 * DAY);
    const effect = effectOf(overview({ sanction: { kind: 'WARNING', since } }), null, NOW, 30);
    expect(effect.warning).toMatchObject({ since, until: iso(NOW + 28 * DAY), reason: null, measureId: null });
  });

  it('ushlangan haq: eng eskisi + muddat, ogohlantirish «bajarildi»', () => {
    const warn = measure('1', 'WARN', NOW - 10 * DAY);
    const hold = measure('2', 'HOLD_FEE', NOW - 3 * DAY, { leadId: '77' });
    const since = iso(NOW - 3 * DAY);
    const effect = effectOf(
      overview({ sanction: { kind: 'HOLD', since }, heldFees: { count: 1, amount: 42_000, items: [{ leadId: '77', streamCode: null, amount: 42_000, since, reason: 'o‘z raqami' }] } }),
      [hold, warn],
      NOW,
      30,
    );
    expect(effect.hold).toEqual({ count: 1, amount: 42_000, since, until: iso(NOW + 27 * DAY), reason: 'o‘z raqami', measureId: '2' });
    expect(effect.warning).toBeNull();
    expect(currentSanction(effect, null)).toBe('HOLD');
  });

  it('to‘xtatilgan sahifa sababi — oxirgi «Sahifa to‘xtatildi» chorasi', () => {
    const stop = measure('5', 'STOP_STREAM', NOW - DAY, { streamId: 's1', streamCode: 'k9' });
    const stream = { streamId: 's1', code: 'k9', productId: 'p', status: 'STOPPED' as const, stoppedBy: 'FRAUD' as const, from: iso(NOW), leads: 0, validLeads: 0, confirmed: 0, validRate: null, confirmRate: null, quality: 'NOT_RATED' as const, warnedAt: null };
    const effect = effectOf(overview({ streams: [stream] }), [stop], NOW, 30);
    expect(effect.stopped).toEqual([{ streamId: 's1', code: 'k9', since: stop.createdAt, reason: 'sabab 5', measureId: '5', by: 'FRAUD' }]);
  });

  it('hech narsa kelmasa — ta’sir yo‘q; choralar noma’lum bo‘lsa — GET /affiliate/quality dagi jazo', () => {
    expect(effectOf(null, null, NOW, 30)).toBe(NO_EFFECT);
    expect(currentSanction(null, 'HOLD')).toBe('HOLD');
  });
});

describe('ko‘rinish yordamchilari', () => {
  it('isLow — server sabablari bo‘yicha; sotilish chegarasi 0 — null', () => {
    const low = day('2027-01-13', { quality: 'LOW', lowReasons: ['SALE'] });
    expect(isLow(low, 'sale')).toBe(true);
    expect(isLow(low, 'valid')).toBe(false);
    expect(thresholdOf(DEFAULT_RATING_RULES, 'sale')).toBeNull();
    expect(thresholdOf({ ...DEFAULT_RATING_RULES, salePercent: 40 }, 'sale')).toBe(40);
  });

  it('grafik: kalendar kunlari, eskisidan yangisiga; yozuvsiz kun — bo‘sh katak', () => {
    const days = ['2027-01-13', '2027-01-11', '2027-01-10'].map((date) => day(date));
    const slots = historySlots(days, 4);
    expect(slots.map((slot) => slot.day)).toEqual(['2027-01-10', '2027-01-11', '2027-01-12', '2027-01-13']);
    expect(slots.map((slot) => slot.rating?.day ?? null)).toEqual(['2027-01-10', '2027-01-11', null, '2027-01-13']);
    expect(historySlots([], 30)).toEqual([]);
  });

  it('keyingi hisob — Toshkent 00:40 (bugungisi o‘tgan bo‘lsa — ertangi)', () => {
    expect(RATING_CALC_TIME).toBe('00:40');
    expect(nextCalcAt(NOW)).toBe('2027-01-14T19:40:00.000Z');
    expect(nextCalcAt(Date.parse('2027-01-14T19:30:00Z'))).toBe('2027-01-14T19:40:00.000Z');
    expect(nextCalcAt(Date.parse('2027-01-14T19:41:00Z'))).toBe('2027-01-15T19:40:00.000Z');
  });

  it('chegaralar: reyting javobi, bo‘lmasa sifat qoidalari va sukut (sotilish — chegara yo‘q)', () => {
    const rules = { windowDays: 7, minLeads: 50, validPercent: 60, confirmPercent: 25, salePercent: 35 };
    expect(ratingRulesOf({ quality: { ...quality(null), rules }, ratingSupported: true }, null)).toEqual(rules);
    expect(ratingRulesOf(null, { windowDays: 14, minLeads: 30, validPercent: 70, confirmPercent: 20 })).toEqual({ ...DEFAULT_RATING_RULES, windowDays: 14, minLeads: 30, validPercent: 70, confirmPercent: 20 });
    expect(ratingRulesOf(null, null)).toEqual(DEFAULT_RATING_RULES);
  });

  it('admin URL filtrlari: noto‘g‘ri qiymat e’tiborsiz', () => {
    expect(ratingParams(new URLSearchParams('kun=2027-01-10&holat=LOW&tasir=NONE&saralash=saleRate'))).toEqual({ day: '2027-01-10', quality: 'LOW', sanction: 'NONE', sort: 'saleRate' });
    expect(ratingParams(new URLSearchParams('kun=10.01.2027&holat=BAD&tasir=x&saralash=y'))).toEqual({ day: undefined, quality: undefined, sanction: undefined, sort: 'quality' });
  });

  it('so‘rov parametrlari: bo‘sh va sukut yuborilmaydi', () => {
    expect(ratingsParams({ sort: 'quality', page: 1, limit: 10, search: '  ' })).toEqual({ page: 1, limit: 10 });
    expect(ratingsParams({ sort: 'leads', page: 2, limit: 25, day: '2027-01-10', quality: 'OK', sanction: 'HOLD', search: ' Diyor ' }))
      .toEqual({ page: 2, limit: 25, day: '2027-01-10', quality: 'OK', sanction: 'HOLD', search: 'Diyor', sort: 'leads' });
  });

  it('kun tanlovi va oldingi kunga nisbatan o‘zgarish', () => {
    expect(dayOptions('2027-01-13', 3)).toEqual(['2027-01-13', '2027-01-12', '2027-01-11']);
    expect(dayOptions(null)).toEqual([]);
    expect(trendOf({ previous: { validRate: 58, confirmRate: null, saleRate: 70, quality: 'LOW' } }, 53, 'valid')).toBe(-5);
    expect(trendOf({ previous: null }, 53, 'valid')).toBeNull();
  });
});
