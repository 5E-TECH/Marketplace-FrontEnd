import { describe, expect, it } from 'vitest';
import type { AnalyticsTotal, StaleLot, WholesalerAnalytics } from '../model/analyticsTypes';
import {
  analyticsCsvRows, analyticsState, canRequestReturn, isAnalyticsWeeks, mondayOf, openRequestOf, staleProducts, staleSummary, weeksRange,
} from './analyticsView';

const total = (patch: Partial<AnalyticsTotal>): AnalyticsTotal => ({
  orders: 0, delivered: 0, refused: 0, saleRate: null, inProgress: { warehouse: 0, transit: 0 }, cancelled: 0, ...patch,
});

const lot = (patch: Partial<StaleLot>): StaleLot => ({
  id: '348', number: 'PS-000120', stockLotId: null, batch: null, productId: '511', productName: 'Termos 1 l', sku: 'TRM-1L', variantId: '1311',
  receivedAt: '2026-08-20T06:40:00.000Z', lastSaleAt: null, daysWithoutSale: 121, onHand: 40, expiryDate: null, notifiedAt: null, returnRequest: null,
  ...patch,
});

describe('davr: Toshkent haftalari', () => {
  it('dushanba — haftaning boshi (yakshanba oldingi haftada)', () => {
    expect(mondayOf('2027-01-14')).toBe('2027-01-11');
    expect(mondayOf('2027-01-11')).toBe('2027-01-11');
    expect(mondayOf('2027-01-17')).toBe('2027-01-11');
    expect(mondayOf('2027-01-01')).toBe('2026-12-28');
  });

  it('N hafta: joriy hafta bugungacha va oldingi N − 1 hafta; 52 hafta backend chegarasidan (366 kun) oshmaydi', () => {
    expect(weeksRange(4, '2027-01-14')).toEqual({ from: '2026-12-21', to: '2027-01-14' });
    expect(weeksRange(12, '2027-01-14')).toEqual({ from: '2026-10-26', to: '2027-01-14' });
    for (const today of ['2027-01-17', '2027-01-11', '2028-02-29']) {
      const { from, to } = weeksRange(52, today);
      const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;
      expect(days).toBeLessThanOrEqual(366);
      expect(mondayOf(from)).toBe(from);
    }
    expect(isAnalyticsWeeks(12)).toBe(true);
    expect(isAnalyticsWeeks(13)).toBe(false);
  });
});

describe('«Ma’lumot kam» (TC2)', () => {
  it('buyurtma yo‘q — bo‘sh; 10 tadan kam yakunlangan — kam; 10 va ko‘p — to‘liq', () => {
    expect(analyticsState(total({}))).toBe('empty');
    expect(analyticsState(total({ orders: 3, inProgress: { warehouse: 1, transit: 2 } }))).toBe('sparse');
    expect(analyticsState(total({ orders: 12, delivered: 8, refused: 1, saleRate: 89 }))).toBe('sparse');
    expect(analyticsState(total({ orders: 12, delivered: 8, refused: 2, saleRate: 80 }))).toBe('full');
  });
});

describe('CSV', () => {
  it('jami, viloyatlar, haftalar va rad sabablari — bitta jadval, sonlar javobdan', () => {
    const data: WholesalerAnalytics = {
      from: '2027-01-04', to: '2027-01-14', productId: null, generatedAt: '2027-01-14T09:37:00.000Z', refreshAt: '2027-01-17T19:00:00.000Z',
      total: total({ orders: 5, delivered: 3, refused: 1, saleRate: 75, cancelled: 1 }),
      regions: [{ regionSoato: '1726', regionName: 'Toshkent shahri', orders: 5, delivered: 3, refused: 1, saleRate: 75 }],
      rejectReasons: {
        total: 3, operator: 2, elchi: 1,
        items: [
          { reason: 'TOO_EXPENSIVE', source: 'OPERATOR', count: 2, share: 67 },
          { reason: 'NOT_NEEDED', source: 'OPERATOR', count: 0, share: 0 },
          { reason: 'BOUGHT_ELSEWHERE', source: 'OPERATOR', count: 0, share: 0 },
          { reason: 'OTHER', source: 'OPERATOR', count: 0, share: 0 },
          { reason: 'ELCHI_REFUSED', source: 'ELCHI', count: 1, share: 33 },
        ],
      },
      weeks: [
        { week: '2027-01-04', from: '2027-01-04', to: '2027-01-10', orders: 2, delivered: 1, refused: 1, saleRate: 50 },
        { week: '2027-01-11', from: '2027-01-11', to: '2027-01-14', orders: 3, delivered: 2, refused: 0, saleRate: 100 },
      ],
    };
    const rows = analyticsCsvRows(data, {
      sections: { total: 'Jami', region: 'Viloyat', week: 'Hafta', reason: 'Rad sababi' },
      total: 'Jami',
      region: (row) => row.regionName ?? '—',
      week: (row) => `${row.from}–${row.to}`,
      reason: (key) => key,
    });
    expect(rows).toHaveLength(1 + 1 + 2 + 5);
    expect(rows[0]).toEqual({ section: 'Jami', name: 'Jami', orders: 5, delivered: 3, refused: 1, saleRate: 75, rejects: null, share: null });
    expect(rows[3]).toMatchObject({ section: 'Hafta', name: '2027-01-11–2027-01-14', orders: 3, saleRate: 100 });
    expect(rows[8]).toEqual({ section: 'Rad sababi', name: 'ELCHI_REFUSED', orders: null, delivered: null, refused: null, saleRate: null, rejects: 1, share: 33 });
  });
});

describe('sotilmayotgan partiyalar', () => {
  const requested = { id: '9', quantity: 40, status: 'REQUESTED' as const, createdAt: '2027-01-14T09:00:00.000Z', pickupDate: null };

  it('jamlama: partiya, dona va ochiq so‘rovlilar', () => {
    expect(staleSummary([lot({}), lot({ id: '349', onHand: 7, returnRequest: requested })])).toEqual({ lots: 2, units: 47, requested: 1 });
    expect(staleSummary([])).toEqual({ lots: 0, units: 0, requested: 0 });
  });

  it('«Qaytarib olish» — ochiq so‘rov yo‘q va qoldiq bor; yopilgan so‘rov ochiq emas', () => {
    expect(canRequestReturn(lot({}))).toBe(true);
    expect(canRequestReturn(lot({ returnRequest: requested }))).toBe(false);
    expect(canRequestReturn(lot({ returnRequest: { ...requested, status: 'SCHEDULED', pickupDate: '2027-01-20' } }))).toBe(false);
    expect(canRequestReturn(lot({ returnRequest: { ...requested, status: 'REJECTED' } }))).toBe(true);
    expect(openRequestOf(lot({ returnRequest: { ...requested, status: 'DONE' } }))).toBeNull();
    expect(canRequestReturn(lot({ onHand: 0 }))).toBe(false);
  });

  it('mahsulot filtri: ro‘yxat tartibida, takrorsiz', () => {
    expect(staleProducts([lot({}), lot({ id: '2', productId: '600', productName: 'Choynak' }), lot({ id: '3' })])).toEqual([
      { value: '511', label: 'Termos 1 l' },
      { value: '600', label: 'Choynak' },
    ]);
  });
});
