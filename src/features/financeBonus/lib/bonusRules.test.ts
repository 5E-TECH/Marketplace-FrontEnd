import { describe, expect, it } from 'vitest';
import type { OperatorBonusRow } from '../model/bonusTypes';
import {
  bonusCsv, bonusCsvName, bonusTotals, cancelBonuses, earnBonuses, monthBounds, monthOf, monthOptions, percent, reportTotals,
  rowTotal, shiftMonth, shortOperatorName, type BonusEntry, type BonusLead,
} from './bonusRules';

const LABELS = {
  operator: 'Operator', id: 'ID', period: 'Davr', confirmed: 'Tasdiqlangan', delivered: 'Mijoz oldi', refused: 'Mijoz olmadi',
  pending: 'Yakunlanmagan', saleRate: 'Sotilish, %', salesBonus: 'Sotuv bonusi', upsellBonus: 'Upsell bonusi',
  cancelled: 'Bekor qilingan', total: 'Jami', note: 'Izoh', cancelledNote: (count: number) => `${count} ta bekor`,
};

const lead = (id: string, items: BonusLead['items'], orderStatus: string | null = 'DELIVERED'): BonusLead => ({ id, orderId: `o-${id}`, orderStatus, items });

function counter() {
  let value = 0;
  return () => String(++value);
}

describe('operator upsell bonusi — backend qoidasi (operator-bonus.service.ts)', () => {
  it('har is_upsell qatori uchun bitta bonus, qo‘shgan operatorga; oddiy va added_by siz qator — bonus yo‘q', () => {
    const next = counter();
    const created = earnBonuses([], lead('L1', [
      { id: 'i1', productId: 'p1', isUpsell: false, addedBy: null },
      { id: 'i2', productId: 'p2', isUpsell: true, addedBy: '22' },
      { id: 'i3', productId: 'p3', isUpsell: true, addedBy: '23' },
      { id: 'i4', productId: 'p4', isUpsell: true, addedBy: null },
    ]), 10_000, '2026-12-05T10:00:00.000Z', next);
    expect(created.map((entry) => [entry.leadItemId, entry.operatorId, entry.amount])).toEqual([['i2', '22', 10_000], ['i3', '23', 10_000]]);
  });

  it('qayta «yetkazildi» hodisasi ikkinchi bonus yozmaydi (UNIQUE kind + lead_item_id)', () => {
    const next = counter();
    const item = { id: 'i2', productId: 'p2', isUpsell: true, addedBy: '22' };
    const first = earnBonuses([], lead('L1', [item]), 10_000, '2026-12-05T10:00:00.000Z', next);
    expect(earnBonuses(first, lead('L1', [item]), 10_000, '2026-12-06T10:00:00.000Z', next)).toEqual([]);
  });

  it('sozlama 0 yoki buyurtma qaytarilayotgan bo‘lsa — bonus yozilmaydi', () => {
    const item = { id: 'i2', productId: 'p2', isUpsell: true, addedBy: '22' };
    expect(earnBonuses([], lead('L1', [item]), 0, '2026-12-05T10:00:00.000Z', counter())).toEqual([]);
    expect(earnBonuses([], lead('L1', [item], 'RETURNING'), 10_000, '2026-12-05T10:00:00.000Z', counter())).toEqual([]);
    expect(earnBonuses([], lead('L1', [item], 'RETURNED_GRADED'), 10_000, '2026-12-05T10:00:00.000Z', counter())).toEqual([]);
  });

  it('qaytarish faqat shu lidning bekor qilinmagan bonuslarini bekor qiladi; ikkinchi qaytarish vaqtni o‘zgartirmaydi', () => {
    const entries: BonusEntry[] = [
      { id: '1', kind: 'UPSELL', leadId: 'L1', leadItemId: 'i1', operatorId: '22', productId: 'p', orderId: null, amount: 10_000, earnedAt: '2026-11-20T10:00:00.000Z', cancelledAt: null },
      { id: '2', kind: 'UPSELL', leadId: 'L2', leadItemId: 'i2', operatorId: '22', productId: 'p', orderId: null, amount: 10_000, earnedAt: '2026-11-21T10:00:00.000Z', cancelledAt: null },
    ];
    const once = cancelBonuses(entries, 'L1', '2026-12-03T08:00:00.000Z');
    expect(once.map((entry) => entry.cancelledAt)).toEqual(['2026-12-03T08:00:00.000Z', null]);
    expect(cancelBonuses(once, 'L1', '2026-12-09T08:00:00.000Z')[0].cancelledAt).toBe('2026-12-03T08:00:00.000Z');
  });
});

describe('davr hisobi (lead-stats.service.ts:405-485)', () => {
  const entries: BonusEntry[] = [
    // noyabrda yozilgan, dekabrda qaytarilgan
    { id: '1', kind: 'UPSELL', leadId: 'L1', leadItemId: 'i1', operatorId: '22', productId: 'p', orderId: null, amount: 10_000, earnedAt: '2026-11-20T10:00:00.000Z', cancelledAt: '2026-12-03T08:00:00.000Z' },
    // noyabrda yozilgan, qaytarilmagan
    { id: '2', kind: 'UPSELL', leadId: 'L2', leadItemId: 'i2', operatorId: '22', productId: 'p', orderId: null, amount: 10_000, earnedAt: '2026-11-25T10:00:00.000Z', cancelledAt: null },
    // dekabrda yozilgan va shu oyda qaytarilgan
    { id: '3', kind: 'UPSELL', leadId: 'L3', leadItemId: 'i3', operatorId: '22', productId: 'p', orderId: null, amount: 15_000, earnedAt: '2026-12-04T10:00:00.000Z', cancelledAt: '2026-12-10T10:00:00.000Z' },
    // boshqa operator
    { id: '4', kind: 'UPSELL', leadId: 'L4', leadItemId: 'i4', operatorId: '23', productId: 'p', orderId: null, amount: 10_000, earnedAt: '2026-12-04T10:00:00.000Z', cancelledAt: null },
  ];
  const nov = monthBounds('2026-11');
  const dec = monthBounds('2026-12');

  it('qaytarish qaytarilgan oyda ayiriladi, o‘tgan oy o‘zgarmaydi', () => {
    expect(bonusTotals(entries, '22', nov.start, nov.end)).toEqual({
      earned: 20_000, earnedCount: 2, cancelled: 0, cancelledCount: 0, upsellBonus: 20_000, upsellBonusCount: 2, upsellBonusCancelled: 0,
    });
    expect(bonusTotals(entries, '22', dec.start, dec.end)).toEqual({
      earned: 15_000, earnedCount: 1, cancelled: 25_000, cancelledCount: 2, upsellBonus: -10_000, upsellBonusCount: -1, upsellBonusCancelled: 25_000,
    });
  });

  it('oy jami manfiy bo‘lishi mumkin; boshqa operator qatorlari aralashmaydi', () => {
    expect(bonusTotals(entries, '22', dec.start, dec.end).upsellBonus).toBeLessThan(0);
    expect(bonusTotals(entries, '23', dec.start, dec.end).upsellBonus).toBe(10_000);
  });

  it('chegaralar Toshkent vaqti bo‘yicha: 1-kun 00:00 kiradi, keyingi oy 00:00 kirmaydi', () => {
    const edge: BonusEntry[] = [
      { ...entries[3], id: 'a', earnedAt: '2026-11-30T19:00:00.000Z' }, // 01.12 00:00 Toshkent
      { ...entries[3], id: 'b', earnedAt: '2026-12-31T19:00:00.000Z' }, // 01.01 00:00 Toshkent
      { ...entries[3], id: 'c', earnedAt: '2026-11-30T18:59:59.000Z' }, // 30.11 23:59:59 Toshkent
    ];
    expect(bonusTotals(edge, '23', dec.start, dec.end).earnedCount).toBe(1);
    expect(dec).toMatchObject({ from: '2026-12-01', to: '2026-12-31' });
    expect(monthOf('2026-11-30T19:00:00.000Z')).toBe('2026-12');
  });

  it('oy tanlovi va siljitish yil chegarasidan o‘tadi', () => {
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(monthOptions('2027-02', 3)).toEqual(['2027-02', '2027-01', '2026-12']);
    expect(monthBounds('2028-02').to).toBe('2028-02-29');
  });
});

describe('hisobot jami va CSV (TC2: CSV jami = ekrandagi jami)', () => {
  const row = (operatorId: string, upsellEarned: number, cancelled: number, cancelledCount: number): OperatorBonusRow => ({
    operatorId, operatorName: `Operator ${operatorId}`, confirmed: 10, delivered: 6, refused: 2, pending: 2, saleRate: percent(6, 8), salesBonus: null,
    upsellBonusEarned: upsellEarned, upsellBonusEarnedCount: upsellEarned / 10_000, upsellBonusCancelled: cancelled, upsellBonusCancelledCount: cancelledCount,
    upsellBonus: upsellEarned - cancelled, upsellBonusCount: upsellEarned / 10_000 - cancelledCount, total: upsellEarned - cancelled,
  });
  const items = [row('3', 40_000, 0, 0), row('1062', 10_000, 20_000, 2), row('1053', 30_000, 10_000, 1)];

  it('jami — qatorlar yig‘indisi; sotuv bonusi hisoblanmasa null; sotilish % yig‘indilardan', () => {
    const totals = reportTotals(items);
    expect(totals.total).toBe(50_000);
    expect(totals.upsellBonusEarned).toBe(80_000);
    expect(totals.upsellBonusCancelled).toBe(30_000);
    expect(totals.salesBonus).toBeNull();
    expect(totals.saleRate).toBe(75);
    expect(items.map(rowTotal)).toEqual(items.map((item) => item.total));
  });

  it('CSV: har operator bitta qator, jami qatori yo‘q, «Jami» ustuni yig‘indisi ekrandagi jamiga teng', () => {
    const csv = bonusCsv(items, { from: '2026-12-01', to: '2026-12-31' }, LABELS);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.slice(1).trim().split('\r\n');
    expect(lines).toHaveLength(items.length + 1);
    const header = lines[0].split(';');
    expect(header).toEqual(['Operator', 'ID', 'Davr', 'Tasdiqlangan', 'Mijoz oldi', 'Mijoz olmadi', 'Yakunlanmagan', 'Sotilish, %', 'Sotuv bonusi', 'Upsell bonusi', 'Bekor qilingan', 'Jami', 'Izoh']);
    const totalIndex = header.indexOf('Jami');
    const sum = lines.slice(1).reduce((total, line) => total + Number(line.split(';')[totalIndex]), 0);
    expect(sum).toBe(reportTotals(items).total);
    expect(lines[2].split(';')).toEqual(['Operator 1062', '1062', '01.12.2026-31.12.2026', '10', '6', '2', '2', '75', '', '10000', '20000', '-10000', '2 ta bekor']);
  });

  it('fayl nomi va qisqa ism', () => {
    expect(bonusCsvName({ from: '2026-12-01', to: '2026-12-31' })).toBe('operator-bonus_01.12-31.12.2026.csv');
    expect(shortOperatorName('Dilnoza Rahimova')).toBe('Dilnoza R.');
    expect(shortOperatorName('Temur')).toBe('Temur');
  });
});
