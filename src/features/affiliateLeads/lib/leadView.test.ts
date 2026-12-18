import { describe, expect, it } from 'vitest';
import { ORDER_STATUSES } from '../../orders/model/orderTypes';
import type { SellerLead } from '../model/sellerLeadsTypes';
import { detailBanner } from './leadSteps';
import { changedLeads, hasLocalFilters, leadFate, leadNote, matchesLocal, moneyView, normalizeLeadSearch, orderGroup, reviewSummary, sourceOf } from './leadView';

const lead = (patch: Partial<SellerLead>): SellerLead => ({
  id: '1272', createdAt: '2027-01-14T08:20:00.000Z', streamCode: 'k7m2qa', subs: ['fb-reels-2', null, null, null, null],
  phoneLast4: '****2087', status: 'CALLBACK', orderStatus: null, commission: null, commissionState: null, underReview: false,
  source: null, statusAt: null, nextCallAt: null, attempts: null, orderStatusAt: null, ...patch,
});

describe('orderGroup — «Buyurtma» filtri va taqdir guruhlari (backend DELIVERED_LIKE / REFUSED_LIKE)', () => {
  it('13 holatning har biri bitta guruhda; «Yetkazildi» — yetkazilgan va keyingi holatlari', () => {
    const groups = Object.fromEntries(ORDER_STATUSES.map((status) => [status, orderGroup(status)]));
    expect(groups).toEqual({
      CONFIRMED: 'ACTIVE', PICKING: 'ACTIVE', PACKED: 'ACTIVE', HANDED_TO_ELCHI: 'ACTIVE', IN_TRANSIT: 'ACTIVE',
      DELIVERED: 'DELIVERED', REMITTED: 'DELIVERED', SETTLED: 'DELIVERED', RETURN_REQUESTED: 'DELIVERED',
      REFUSED: 'REFUSED', RETURNING: 'REFUSED', RETURNED_GRADED: 'REFUSED', CANCELLED: 'CANCELLED',
    });
    expect(orderGroup(null)).toBe('NONE');
    // Backend yangi holat qo'shsa — yakunlanmagan deb («Yo‘lda»), sahifa buzilmaydi.
    expect(orderGroup('LOST_IN_SPACE')).toBe('ACTIVE');
  });
});

describe('leadFate — «Lidlaringiz taqdiri» = FE-06 statistikasi (BE-28 totals)', () => {
  it('dizayndagi namuna: 60 lid → 25 buyurtma → 14 yetkazildi; 14 + 5 + 6 + 26 + 9 = 60; 995 000 so‘m', () => {
    const fate = leadFate({ key: 'TOTAL', clicks: 700, leads: 60, validLeads: 51, confirmed: 25, delivered: 14, refused: 6, incomeHold: 302_500, incomeAvailable: 692_500 });
    expect(fate).toEqual({ leads: 60, orders: 25, delivered: 14, inTransit: 5, refused: 6, noOrder: 26, invalid: 9, income: 995_000, available: 692_500, hold: 302_500 });
    expect(fate.delivered + fate.inTransit + fate.refused + fate.noOrder + fate.invalid).toBe(fate.leads);
  });

  it('har son o‘z kunida: davrdan oldin tasdiqlangan yetkazilsa — «Yo‘lda» manfiy emas; teskari yozuv daromadni kamaytiradi', () => {
    const fate = leadFate({ key: 'TOTAL', clicks: 0, leads: 2, validLeads: 2, confirmed: 1, delivered: 3, refused: 0, incomeHold: -30_000, incomeAvailable: 60_000 });
    expect(fate.inTransit).toBe(0);
    expect(fate.delivered).toBe(3);
    expect(fate.income).toBe(30_000);
  });
});

describe('matchesLocal — backendda yo‘q filtrlar (qidiruv, buyurtma, pul, manba)', () => {
  it('lid raqami aynan: «L-1287», «l1287», «1287»; tekshiruvdagi arizada raqam yo‘q — topilmaydi', () => {
    expect(normalizeLeadSearch(' L-1287 ')).toBe('1287');
    for (const search of ['1287', 'L-1287', 'l1287']) expect(matchesLocal(lead({ id: '1287' }), { search: normalizeLeadSearch(search) })).toBe(true);
    expect(matchesLocal(lead({ id: '11287' }), { search: '1287' })).toBe(false);
    expect(matchesLocal(lead({ id: '1287', underReview: true, phoneLast4: '****' }), { search: '1287' })).toBe(false);
  });

  it('TC2: «Buyurtma: Yetkazildi» — faqat yetkazilgan buyurtmali lidlar', () => {
    const rows = [
      lead({ id: '1', status: 'CONFIRMED', orderStatus: 'DELIVERED' }),
      lead({ id: '2', status: 'CONFIRMED', orderStatus: 'REMITTED' }),
      lead({ id: '3', status: 'CONFIRMED', orderStatus: 'IN_TRANSIT' }),
      lead({ id: '4', status: 'CONFIRMED', orderStatus: 'REFUSED' }),
      lead({ id: '5', status: 'CALLBACK' }),
    ];
    expect(rows.filter((row) => matchesLocal(row, { order: 'DELIVERED' })).map((row) => row.id)).toEqual(['1', '2']);
    expect(rows.filter((row) => matchesLocal(row, { order: 'NONE' })).map((row) => row.id)).toEqual(['5']);
  });

  it('pul holati; tekshiruvdagi arizaning haqi yo‘q', () => {
    expect(matchesLocal(lead({ commissionState: 'HOLD' }), { commission: 'HOLD' })).toBe(true);
    expect(matchesLocal(lead({ commissionState: 'NONE', underReview: true }), { commission: 'NONE' })).toBe(false);
  });

  it('manba: backend bersa — o‘zi; bermasa — faqat lid API kaliti hech qachon bo‘lmagan sotuvchida «sahifadan»', () => {
    expect(sourceOf(lead({ source: 'API' }), false)).toBe('API');
    expect(sourceOf(lead({}), true)).toBe('LANDING');
    expect(sourceOf(lead({}), false)).toBeNull();
    expect(matchesLocal(lead({}), { source: 'LANDING', landingOnly: true })).toBe(true);
    expect(matchesLocal(lead({}), { source: 'API', landingOnly: true })).toBe(false);
    expect(matchesLocal(lead({}), { source: 'LANDING', landingOnly: false })).toBe(false);
  });

  it('hasLocalFilters: davr, sahifa va lid holati — serverda; qolgani — mahalliy', () => {
    expect(hasLocalFilters({})).toBe(false);
    expect(hasLocalFilters({ landingOnly: true })).toBe(false);
    expect(hasLocalFilters({ order: 'DELIVERED' })).toBe(true);
    expect(hasLocalFilters({ search: '12' })).toBe(true);
  });
});

describe('qator ko‘rinishi', () => {
  it('«Haq»: kutilmoqda — belgisiz, ushlab turilgan va mavjud — «+», teskari — «−», yozilmaydi — summasiz', () => {
    expect(moneyView(lead({ commission: 65_000, commissionState: 'PENDING' }))).toEqual({ amount: 65_000, sign: '', label: 'PENDING' });
    expect(moneyView(lead({ commission: 65_000, commissionState: 'HOLD' }))).toEqual({ amount: 65_000, sign: '+', label: 'HOLD' });
    expect(moneyView(lead({ commission: -65_000, commissionState: 'REVERSED' }))).toEqual({ amount: 65_000, sign: '−', label: 'REVERSED' });
    expect(moneyView(lead({ commissionState: 'NONE' }))).toEqual({ amount: null, sign: '', label: 'NONE' });
    expect(moneyView(lead({ commissionState: null }))).toEqual({ amount: null, sign: '', label: null });
    expect(moneyView(lead({ commission: 65_000, commissionState: 'HOLD', underReview: true })).label).toBeNull();
  });

  it('holat izohi: backend bergan maydonlardan; taklif maydoni kelmasa — umumiy ma’no yoki bo‘sh', () => {
    const today = '2027-01-14';
    const now = Date.parse('2027-01-14T09:37:00Z');
    expect(leadNote(lead({ status: 'BOOKED' }), today, now)).toEqual({ key: 'booked' });
    expect(leadNote(lead({ status: 'CALLBACK' }), today, now)).toBeNull();
    expect(leadNote(lead({ status: 'CALLBACK', nextCallAt: '2027-01-14T10:20:00Z' }), today, now)).toEqual({ key: 'nextCall', time: '15:20' });
    expect(leadNote(lead({ status: 'CALLBACK', attempts: 3 }), today, now)).toEqual({ key: 'attempts', count: 3 });
    expect(leadNote(lead({ status: 'CONFIRMED' }), today, now)).toBeNull();
    expect(leadNote(lead({ status: 'CONFIRMED', statusAt: '2027-01-14T09:36:30Z' }), today, now)).toEqual({ key: 'justNow', time: '14:36' });
    expect(leadNote(lead({ status: 'MERGED' }), today, now)).toEqual({ key: 'merged' });
    expect(leadNote(lead({ underReview: true, phoneLast4: '****' }), today, now)).toEqual({ key: 'review' });
  });

  it('tekshiruvdagi arizalar banneri va real vaqt o‘zgarishlari', () => {
    const review = [lead({ id: '91', underReview: true, createdAt: '2027-01-14T07:31:00Z', streamCode: 'p3v9tx' }), lead({ id: '92', underReview: true, createdAt: '2027-01-14T07:40:00Z', streamCode: 'p3v9tx' })];
    expect(reviewSummary([lead({}), ...review])).toEqual({ count: 2, streamCodes: ['p3v9tx'], from: '2027-01-14T07:31:00Z', to: '2027-01-14T07:40:00Z' });
    expect(reviewSummary([lead({})])).toBeNull();
    const before = [lead({ id: '1', status: 'BOOKED' }), lead({ id: '2' })];
    const after = [lead({ id: '1', status: 'CONFIRMED', orderStatus: 'CONFIRMED' }), lead({ id: '2' }), lead({ id: '3' })];
    expect(changedLeads(before, after).map((row) => row.id)).toEqual(['1']);
    expect(changedLeads([], after)).toEqual([]);
    // TC5: formadan yangi lid (eng yangisidan keyin) — belgilanadi; eskiroq (keyingi sahifa) — yo'q.
    const arrived = lead({ id: '4', createdAt: '2027-01-14T09:37:00.000Z', status: 'NEW' });
    const older = lead({ id: '5', createdAt: '2027-01-13T08:00:00.000Z' });
    expect(changedLeads(before, [arrived, ...after, older]).map((row) => row.id)).toEqual(['4', '1']);
  });
});

describe('detailBanner — tafsilot xulosasi haq holatiga mos', () => {
  const detail = (patch: Partial<SellerLead>) => ({ lead: lead({ status: 'CONFIRMED', commission: 65_000, ...patch }), productName: null, salePrice: null, deliveryFee: null, balance: null, events: [], fromRow: true });
  it('yetkazildi: HOLD — «yozildi», AVAILABLE — «mavjud», yozuv hali yo‘q (PENDING) — «yozilmoqda»', () => {
    expect(detailBanner(detail({ orderStatus: 'DELIVERED', commissionState: 'HOLD' }))).toBe('hold');
    expect(detailBanner(detail({ orderStatus: 'SETTLED', commissionState: 'AVAILABLE' }))).toBe('available');
    expect(detailBanner(detail({ orderStatus: 'DELIVERED', commissionState: 'PENDING' }))).toBe('delivered');
    expect(detailBanner(detail({ orderStatus: 'DELIVERED', commissionState: 'NONE', commission: null }))).toBeNull();
    expect(detailBanner(detail({ orderStatus: 'IN_TRANSIT', commissionState: 'PENDING' }))).toBe('waiting');
    expect(detailBanner(detail({ status: 'NEW' }))).toBeNull();
  });
});
