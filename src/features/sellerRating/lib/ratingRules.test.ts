import { describe, expect, it } from 'vitest';
import type { SellerMeasure, SellerOverview } from '../../sellerQuality/model/sellerQualityTypes';
import { ratingsParams } from '../api/ratingApi';
import type { RatingDay, SellerRating } from '../model/ratingTypes';
import {
  DEFAULT_RATING_RULES,
  NO_EFFECT,
  currentSanction,
  dayOptions,
  effectOf,
  heroState,
  historyDays,
  isLow,
  nextCalcAt,
  ratingParams,
  ratingRulesOf,
  trendOf,
} from './ratingRules';

const NOW = Date.parse('2027-01-14T09:37:00Z');
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();

const day = (date: string, patch: Partial<RatingDay> = {}): RatingDay => ({
  date,
  from: date,
  computedAt: `${date}T20:04:00.000Z`,
  leads: 64,
  validLeads: 40,
  confirmed: 14,
  delivered: 8,
  refused: 3,
  validRate: 63,
  confirmRate: 35,
  saleRate: 73,
  level: 'OK',
  lowReasons: [],
  sanction: null,
  rules: DEFAULT_RATING_RULES,
  ...patch,
});

const rating = (latest: RatingDay | null): { available: true; data: SellerRating } => ({
  available: true,
  data: { rules: DEFAULT_RATING_RULES, latest, days: latest ? [latest] : [], nextCalcAt: '2027-01-14T20:00:00.000Z' },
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

describe('heroState — sotuvchi-reyting holatlari', () => {
  it('yuklanish, xato, server bermaydi, hali hisoblanmagan', () => {
    expect(heroState(undefined, false, null)).toBe('loading');
    expect(heroState(undefined, true, null)).toBe('error');
    expect(heroState({ available: false }, false, null)).toBe('missing');
    expect(heroState(rating(null), false, null)).toBe('notComputed');
  });

  it('daraja va jazo: me’yorda, hisoblanmagan, past — ogohlantirish / haq ushlanadi, blok', () => {
    expect(heroState(rating(day('2027-01-13')), false, null)).toBe('ok');
    expect(heroState(rating(day('2027-01-13', { level: 'NOT_RATED' })), false, null)).toBe('notRated');
    const low = rating(day('2027-01-13', { level: 'LOW', lowReasons: ['VALID'] }));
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
    expect(currentSanction(effect, day('2027-01-13', { sanction: 'WARNING' }))).toBeNull();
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

  it('hech narsa kelmasa — ta’sir yo‘q; jazo noma’lum bo‘lsa — hisob paytidagisi', () => {
    expect(effectOf(null, null, NOW, 30)).toBe(NO_EFFECT);
    expect(currentSanction(null, day('2027-01-13', { sanction: 'HOLD' }))).toBe('HOLD');
  });
});

describe('ko‘rinish yordamchilari', () => {
  it('isLow — server sabablari bo‘yicha', () => {
    const low = day('2027-01-13', { level: 'LOW', lowReasons: ['SALE'] });
    expect(isLow(low, 'sale')).toBe(true);
    expect(isLow(low, 'valid')).toBe(false);
  });

  it('grafik: eskisidan yangisiga, oxirgi N kun', () => {
    const days = ['2027-01-13', '2027-01-12', '2027-01-11'].map((date) => day(date));
    expect(historyDays(days, 2).map((item) => item.date)).toEqual(['2027-01-12', '2027-01-13']);
  });

  it('keyingi hisob — Toshkent 01:00 (bugungisi o‘tgan bo‘lsa — ertangi)', () => {
    expect(nextCalcAt(Date.parse('2027-01-14T19:30:00Z'), '01:00')).toBe('2027-01-14T20:00:00.000Z');
    expect(nextCalcAt(NOW, '01:00')).toBe('2027-01-14T20:00:00.000Z');
    expect(nextCalcAt(Date.parse('2027-01-13T19:59:00Z'), '01:00')).toBe('2027-01-13T20:00:00.000Z');
  });

  it('chegaralar: reyting javobi, bo‘lmasa sifat qoidalari va sukut', () => {
    expect(ratingRulesOf(null, { windowDays: 14, minLeads: 30, validPercent: 70, confirmPercent: 20 })).toEqual({ ...DEFAULT_RATING_RULES, windowDays: 14, minLeads: 30, validPercent: 70, confirmPercent: 20 });
    expect(ratingRulesOf(null, null)).toEqual(DEFAULT_RATING_RULES);
  });

  it('admin URL filtrlari: noto‘g‘ri qiymat e’tiborsiz', () => {
    expect(ratingParams(new URLSearchParams('kun=2027-01-10&holat=LOW&tasir=NONE&saralash=saleRate'))).toEqual({ date: '2027-01-10', level: 'LOW', sanction: 'NONE', sort: 'saleRate' });
    expect(ratingParams(new URLSearchParams('kun=10.01.2027&holat=BAD&tasir=x&saralash=y'))).toEqual({ date: undefined, level: undefined, sanction: undefined, sort: 'level' });
  });

  it('so‘rov parametrlari: bo‘sh va sukut yuborilmaydi', () => {
    expect(ratingsParams({ sort: 'level', page: 1, limit: 10, search: '  ' })).toEqual({ page: 1, limit: 10 });
    expect(ratingsParams({ sort: 'leads', page: 2, limit: 25, date: '2027-01-10', level: 'OK', sanction: 'HOLD', search: ' Diyor ' }))
      .toEqual({ page: 2, limit: 25, date: '2027-01-10', level: 'OK', sanction: 'HOLD', search: 'Diyor', sort: 'leads' });
  });

  it('kun tanlovi va oldingi kunga nisbatan o‘zgarish', () => {
    expect(dayOptions('2027-01-13', 3)).toEqual(['2027-01-13', '2027-01-12', '2027-01-11']);
    expect(dayOptions(null)).toEqual([]);
    expect(trendOf({ previous: { validRate: 58, confirmRate: null, saleRate: 70, level: 'LOW' } }, 53, 'valid')).toBe(-5);
    expect(trendOf({ previous: null }, 53, 'valid')).toBeNull();
  });
});
