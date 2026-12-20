import { describe, expect, it } from 'vitest';
import {
  bonusReportRow, bonusTotals, cancelBonuses, earnBonuses, emptyBonusTotals, monthBounds, monthOf, monthOptions, reportTotalsRow,
  shiftMonth, shortOperatorName, type BonusEntry, type BonusLead,
} from './bonusRules';

const SETTING = { saleBonus: 5_000, upsellBonus: 10_000 };

const lead = (id: string, items: BonusLead['items'], orderStatus: string | null = 'DELIVERED', confirmedBy: string | null = '22'): BonusLead => ({
  id, orderId: `o-${id}`, orderStatus, confirmedBy, productId: 'p0', items,
});

function counter() {
  let value = 0;
  return () => String(++value);
}

const entry = (over: Partial<BonusEntry>): BonusEntry => ({
  id: '1', kind: 'UPSELL', leadId: 'L1', leadItemId: 'i1', operatorId: '22', productId: 'p', orderId: null, amount: 10_000,
  earnedAt: '2026-12-04T10:00:00.000Z', cancelledAt: null, cancelReason: null, ...over,
});

describe('operator bonusi — backend qoidasi (operator-bonus.service.ts earn/cancel, BE-51 + BE-45)', () => {
  it('sotuv bonusi tasdiqlagan operatorga (lidga bitta); upsell — har is_upsell qatori uchun, qo‘shgan operatorga', () => {
    const created = earnBonuses([], lead('L1', [
      { id: 'i1', productId: 'p1', isUpsell: false, addedBy: null },
      { id: 'i2', productId: 'p2', isUpsell: true, addedBy: '22' },
      { id: 'i3', productId: 'p3', isUpsell: true, addedBy: '23' },
      { id: 'i4', productId: 'p4', isUpsell: true, addedBy: null },
    ], 'DELIVERED', '24'), SETTING, '2026-12-05T10:00:00.000Z', counter());
    expect(created.map((item) => [item.kind, item.leadItemId, item.operatorId, item.amount])).toEqual([
      ['SALE', null, '24', 5_000], ['UPSELL', 'i2', '22', 10_000], ['UPSELL', 'i3', '23', 10_000],
    ]);
  });

  it('qayta «yetkazildi» hodisasi ikkinchi bonus yozmaydi (uq_lead_operator_bonus_sale, UNIQUE kind + lead_item_id)', () => {
    const next = counter();
    const item = { id: 'i2', productId: 'p2', isUpsell: true, addedBy: '22' };
    const first = earnBonuses([], lead('L1', [item]), SETTING, '2026-12-05T10:00:00.000Z', next);
    expect(first).toHaveLength(2);
    expect(earnBonuses(first, lead('L1', [item]), SETTING, '2026-12-06T10:00:00.000Z', next)).toEqual([]);
  });

  it('stavka 0 — o‘sha tur yozilmaydi; tasdiqlagan operator yo‘q — sotuv bonusi yo‘q; qaytarilayotgan buyurtma — hech narsa', () => {
    const item = { id: 'i2', productId: 'p2', isUpsell: true, addedBy: '22' };
    expect(earnBonuses([], lead('L1', [item]), { saleBonus: 0, upsellBonus: 10_000 }, 'x', counter()).map((e) => e.kind)).toEqual(['UPSELL']);
    expect(earnBonuses([], lead('L1', [item]), { saleBonus: 5_000, upsellBonus: 0 }, 'x', counter()).map((e) => e.kind)).toEqual(['SALE']);
    expect(earnBonuses([], lead('L1', [item], 'DELIVERED', null), SETTING, 'x', counter()).map((e) => e.kind)).toEqual(['UPSELL']);
    expect(earnBonuses([], lead('L1', [item], 'RETURNING'), SETTING, 'x', counter())).toEqual([]);
    expect(earnBonuses([], lead('L1', [item], 'RETURNED_GRADED'), SETTING, 'x', counter())).toEqual([]);
  });

  it('qaytarish lidning bekor qilinmagan bonuslarini (ikkala tur) bekor qiladi, sabab bilan; ikkinchi marta o‘zgarmaydi', () => {
    const entries = [entry({ id: '1', kind: 'SALE', leadItemId: null }), entry({ id: '2' }), entry({ id: '3', leadId: 'L2', leadItemId: 'i9' })];
    const once = cancelBonuses(entries, 'L1', '2026-12-10T08:00:00.000Z');
    expect(once.map((item) => [item.cancelledAt, item.cancelReason])).toEqual([
      ['2026-12-10T08:00:00.000Z', 'RETURNED'], ['2026-12-10T08:00:00.000Z', 'RETURNED'], [null, null],
    ]);
    const twice = cancelBonuses(once, 'L1', '2026-12-12T08:00:00.000Z', 'FRAUD');
    expect(twice[0]).toEqual(once[0]);
  });
});

describe('oylik hisobot (bonusTotals + bonusReportRow — /operator/stats bilan bir xil)', () => {
  const entries: BonusEntry[] = [
    // noyabrda yozilgan upsell, dekabrda qaytarilgan
    entry({ id: '1', earnedAt: '2026-11-20T10:00:00.000Z', cancelledAt: '2026-12-03T08:00:00.000Z', cancelReason: 'RETURNED' }),
    // noyabrda yozilgan sotuv, qaytarilmagan
    entry({ id: '2', kind: 'SALE', leadId: 'L2', leadItemId: null, amount: 5_000, earnedAt: '2026-11-25T10:00:00.000Z' }),
    // dekabrda yozilgan sotuv, shu oyda firibgarlik qarori
    entry({ id: '3', kind: 'SALE', leadId: 'L3', leadItemId: null, amount: 5_000, earnedAt: '2026-12-04T10:00:00.000Z', cancelledAt: '2026-12-10T10:00:00.000Z', cancelReason: 'FRAUD' }),
    // dekabrda yozilgan upsell
    entry({ id: '4', leadId: 'L3', leadItemId: 'i4', amount: 15_000, earnedAt: '2026-12-04T10:00:00.000Z' }),
    // sababsiz bekor qilingan (eski qator) — RETURNED deb o'qiladi
    entry({ id: '5', leadId: 'L5', leadItemId: 'i5', earnedAt: '2026-12-01T10:00:00.000Z', cancelledAt: '2026-12-02T10:00:00.000Z', cancelReason: null }),
    // boshqa operatorlar: 9 va 100 — ID son tartibida (9 < 22 < 100)
    entry({ id: '6', operatorId: '100', leadId: 'L6', leadItemId: 'i6', earnedAt: '2026-12-04T10:00:00.000Z' }),
    entry({ id: '7', operatorId: '9', leadId: 'L7', leadItemId: 'i7', earnedAt: '2026-12-05T10:00:00.000Z' }),
  ];
  const nov = monthBounds('2026-11');
  const dec = monthBounds('2026-12');

  it('qator: yozilgan, bekor (qaytarish / firibgarlik), sof summa va jami; bekor qilingan oyda ayiriladi', () => {
    const [row22] = bonusTotals(entries, dec.start, dec.end, '22').map((totals) => bonusReportRow(totals, 'Dilnoza Rahimova'));
    expect(row22).toEqual({
      operatorId: '22', operatorName: 'Dilnoza Rahimova',
      sales: 1, salesBonusEarned: 5_000, upsells: 2, upsellBonusEarned: 25_000,
      cancelledCount: 3, cancelled: 25_000, cancelledReturned: 20_000, cancelledFraud: 5_000,
      salesBonus: 0, upsellBonus: 5_000, total: 5_000,
    });
    const [nov22] = bonusTotals(entries, nov.start, nov.end, '22').map((totals) => bonusReportRow(totals, null));
    expect(nov22).toMatchObject({ sales: 1, salesBonusEarned: 5_000, upsells: 1, upsellBonusEarned: 10_000, cancelled: 0, total: 15_000 });
  });

  it('operatorlar ID son tartibida; jami qatori — ustunlar yig‘indisi, operatorId/operatorName null', () => {
    const items = bonusTotals(entries, dec.start, dec.end).map((totals) => bonusReportRow(totals, `#${totals.operatorId}`));
    expect(items.map((row) => row.operatorId)).toEqual(['9', '22', '100']);
    const totals = reportTotalsRow(items);
    expect(totals).toMatchObject({ operatorId: null, operatorName: null, sales: 1, upsells: 4, cancelled: 25_000, total: 25_000 });
    expect(totals.total).toBe(items.reduce((sum, row) => sum + row.total, 0));
    expect(totals.total).toBe(totals.salesBonusEarned + totals.upsellBonusEarned - totals.cancelled);
  });

  it('jami manfiy bo‘lishi mumkin (o‘tgan oyda yozilgan, shu oyda qaytarilgan)', () => {
    const only = [entries[0]];
    const [row] = bonusTotals(only, dec.start, dec.end).map((totals) => bonusReportRow(totals, null));
    expect(row).toMatchObject({ upsells: 0, cancelled: 10_000, upsellBonus: -10_000, total: -10_000 });
    expect(bonusReportRow(emptyBonusTotals('5'), null).total).toBe(0);
  });

  it('chegaralar Toshkent vaqti bo‘yicha: 1-kun 00:00 kiradi, keyingi oy 00:00 kirmaydi', () => {
    const edge: BonusEntry[] = [
      entry({ id: 'a', earnedAt: '2026-11-30T19:00:00.000Z' }), // 01.12 00:00 Toshkent
      entry({ id: 'b', leadItemId: 'b', earnedAt: '2026-12-31T19:00:00.000Z' }), // 01.01 00:00 Toshkent
      entry({ id: 'c', leadItemId: 'c', earnedAt: '2026-11-30T18:59:59.000Z' }), // 30.11 23:59:59 Toshkent
    ];
    expect(bonusTotals(edge, dec.start, dec.end)[0].upsellCount).toBe(1);
    expect(dec).toMatchObject({ from: '2026-12-01', to: '2026-12-31' });
    expect(monthOf('2026-11-30T19:00:00.000Z')).toBe('2026-12');
  });

  it('oy tanlovi va siljitish yil chegarasidan o‘tadi', () => {
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(monthOptions('2027-02', 3)).toEqual(['2027-02', '2027-01', '2026-12']);
    expect(monthBounds('2028-02').to).toBe('2028-02-29');
  });

  it('qisqa ism; ism kelmasa — #ID', () => {
    expect(shortOperatorName('Dilnoza Rahimova')).toBe('Dilnoza R.');
    expect(shortOperatorName('Temur')).toBe('Temur');
    expect(shortOperatorName('#22', '22')).toBe('#22');
    expect(shortOperatorName(null, '22')).toBe('#22');
  });
});
