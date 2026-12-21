import { describe, expect, it } from 'vitest';
import type { Withdrawal } from '../../financeWithdrawals/model/withdrawalTypes';
import type { SellerEntry } from '../../selfEmployedReview/model/selfEmployedTypes';
import {
  buildTaxRegistry, csvPinfl, isMonthKey, isYearKey, maskPinfl, monthOf, monthOptions, monthRange, paidIn, periodRange,
  periodTotals, registryFileName, registryTotals, shiftMonth, statementPeriods, taxRegistryCsv, type RegistryCsvLabels,
} from './taxRegistry';

const paid = (id: number, affiliateId: number, amount: number, paidAt: string | null, extra: Partial<Withdrawal> = {}) => ({
  id: String(id),
  affiliateId: String(affiliateId),
  amount,
  taxAmount: Math.ceil(amount / 100),
  netAmount: amount - Math.ceil(amount / 100),
  status: 'PAID',
  paidAt,
  ...extra,
}) as Withdrawal;

const entry = (applicationId: string, fullName: string, pinflLast4: string | null, status: SellerEntry['status'] = 'VERIFIED', submittedAt?: string): SellerEntry => ({
  applicationId, fullName, pinflLast4, status, submittedAt,
});

const LABELS: RegistryCsvLabels = {
  index: '№', seller: 'Sotuvchi', sellerId: 'Sotuvchi ID', pinfl: 'JShShIR', payouts: 'To‘lovlar soni',
  gross: 'To‘langan, so‘m', tax: 'Soliq 1%, so‘m', net: 'Kartaga, so‘m', firstPaid: 'Birinchi to‘lov',
  lastPaid: 'Oxirgi to‘lov', total: 'Jami', filePrefix: 'soliq-reestri', unknown: (id) => `Sotuvchi #${id}`,
};

describe('oy yordamchilari (Toshkent, UTC+5)', () => {
  it('monthOf: oy chegarasi Toshkent vaqti bilan', () => {
    expect(monthOf('2026-11-30T18:59:59Z')).toBe('2026-11');
    expect(monthOf('2026-11-30T19:00:00Z')).toBe('2026-12');
    expect(monthOf(Date.parse('2026-12-31T19:00:00Z'))).toBe('2027-01');
  });

  it('shiftMonth, monthOptions — yil o‘tishi, yangisi birinchi', () => {
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(monthOptions('2027-01', 3)).toEqual(['2027-01', '2026-12', '2026-11']);
    expect(monthOptions('2026-12')).toHaveLength(12);
  });

  it('monthRange va periodRange: oyning oxirgi kuni, kabisa yili, yil', () => {
    expect(monthRange('2026-12')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(monthRange('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(periodRange('2026')).toEqual({ from: '2026-01-01', to: '2026-12-31' });
  });

  it('isMonthKey / isYearKey', () => {
    expect(isMonthKey('2026-12')).toBe(true);
    expect(isMonthKey('2026-13')).toBe(false);
    expect(isMonthKey('2026-1')).toBe(false);
    expect(isMonthKey(null)).toBe(false);
    expect(isYearKey('2026')).toBe(true);
    expect(isYearKey('2026-12')).toBe(false);
  });

  it('paidIn: faqat PAID va paidAt Toshkent oyida (yoki yilida)', () => {
    expect(paidIn({ status: 'PAID', paidAt: '2026-11-30T19:30:00Z' }, '2026-12')).toBe(true);
    expect(paidIn({ status: 'PAID', paidAt: '2026-11-30T18:30:00Z' }, '2026-12')).toBe(false);
    expect(paidIn({ status: 'APPROVED', paidAt: '2026-12-10T10:00:00Z' }, '2026-12')).toBe(false);
    expect(paidIn({ status: 'PAID', paidAt: null }, '2026-12')).toBe(false);
    expect(paidIn({ status: 'PAID', paidAt: '2026-12-31T19:30:00Z' }, '2026')).toBe(false);
    expect(paidIn({ status: 'PAID', paidAt: '2026-12-31T18:30:00Z' }, '2026')).toBe(true);
  });
});

describe('JShShIR niqobi', () => {
  it('ekranda «···· 4018», CSV da «****4018», yo‘q bo‘lsa bo‘sh', () => {
    expect(maskPinfl('4018')).toBe('···· 4018');
    expect(maskPinfl(null)).toBeNull();
    expect(csvPinfl('4018')).toBe('****4018');
    expect(csvPinfl(undefined)).toBe('');
  });
});

describe('buildTaxRegistry', () => {
  const directory = new Map<string, SellerEntry>([
    ['21', entry('3', 'Sinov Sotuvchi', '3079', 'VERIFIED', '2026-12-01T05:00:00Z')],
    ['7', entry('11', 'Abdullayev Jasur', '4018', 'REVOKED', '2026-12-20T05:00:00Z')],
  ]);

  it('sotuvchi bo‘yicha yig‘adi, takror so‘rov bir marta, boshqa oy va holatlar tushmaydi', () => {
    const items = [
      paid(4, 21, 50_000, '2026-12-10T18:47:42Z'),
      paid(9, 21, 125_050, '2026-12-28T06:00:00Z'),
      paid(9, 21, 125_050, '2026-12-28T06:00:00Z'),
      paid(5, 7, 1_000_000, '2026-12-15T09:00:00Z'),
      paid(6, 7, 300_000, '2026-11-30T18:00:00Z'),
      paid(8, 7, 200_000, '2026-12-12T09:00:00Z', { status: 'REJECTED' }),
      paid(10, 99, 70_000, '2026-12-02T09:00:00Z', { affiliateName: null }),
    ];
    const registry = buildTaxRegistry(items, directory, '2026-12');
    expect(registry.from).toBe('2026-12-01');
    expect(registry.to).toBe('2026-12-31');
    // F.I.Sh. bo'yicha (uz), ismsiz — oxirida.
    expect(registry.rows.map((row) => row.affiliateId)).toEqual(['7', '21', '99']);
    const sinov = registry.rows[1];
    expect(sinov).toMatchObject({ fullName: 'Sinov Sotuvchi', applicationId: '3', pinflLast4: '3079', payouts: 2, gross: 175_050, tax: 500 + 1_251, net: 49_500 + 123_799 });
    expect(sinov.withdrawalIds).toEqual(['4', '9']);
    expect(sinov.firstPaidAt).toBe('2026-12-10T18:47:42Z');
    expect(sinov.lastPaidAt).toBe('2026-12-28T06:00:00Z');
    expect(sinov.applicationAfterPayout).toBe(false);
    const jasur = registry.rows[0];
    expect(jasur).toMatchObject({ payouts: 1, gross: 1_000_000, tax: 10_000, selfEmployedStatus: 'REVOKED', applicationAfterPayout: true });
    expect(registry.rows[2]).toMatchObject({ fullName: null, applicationId: null, pinflLast4: null, tax: 700 });
    expect(registry.totals).toEqual({ sellers: 3, payouts: 4, gross: 1_245_050, tax: 12_451, net: 1_232_599 });
  });

  it('jami = qatorlar yig‘indisi = har so‘rov taxAmount yig‘indisi (serverdagi qiymat, qayta hisoblanmaydi)', () => {
    const items = [paid(1, 1, 50_001, '2026-12-01T00:00:00Z', { taxAmount: 501, netAmount: 49_500 }), paid(2, 2, 99, '2026-12-02T00:00:00Z', { taxAmount: 1, netAmount: 98 })];
    const registry = buildTaxRegistry(items, null, '2026-12');
    expect(registry.totals.tax).toBe(502);
    expect(registryTotals(registry.rows)).toEqual(registry.totals);
    expect(registry.rows.reduce((total, row) => total + row.tax, 0)).toBe(items.reduce((total, item) => total + item.taxAmount, 0));
  });

  it('ma’lumotnoma yo‘q — ism so‘rovdagi affiliateName dan, JShShIR bo‘sh', () => {
    const registry = buildTaxRegistry([paid(1, 5, 60_000, '2026-12-05T10:00:00Z', { affiliateName: 'Karimova Dilnoza' })], null, '2026-12');
    expect(registry.rows[0]).toMatchObject({ fullName: 'Karimova Dilnoza', pinflLast4: null, applicationId: null });
  });

  it('bo‘sh oy — 0 qator, jami 0', () => {
    expect(buildTaxRegistry([paid(4, 21, 50_000, '2026-12-10T18:47:42Z')], directory, '2026-11').totals).toEqual({ sellers: 0, payouts: 0, gross: 0, tax: 0, net: 0 });
  });
});

describe('taxRegistryCsv (FE-02 buildCsv)', () => {
  const registry = buildTaxRegistry(
    [paid(4, 21, 50_000, '2026-12-10T18:47:42Z'), paid(10, 99, 70_000, '2026-12-02T09:00:00Z')],
    new Map([['21', entry('3', 'Sinov; "Sotuvchi"', '3079')]]),
    '2026-12',
  );
  const { content, fileName } = taxRegistryCsv(registry, LABELS);
  const lines = content.slice(1).split('\r\n');

  it('UTF-8 BOM, «;» ajratgich, CRLF, oxirida bo‘sh qator', () => {
    expect(content.startsWith('\uFEFF')).toBe(true);
    expect(content.endsWith('\r\n')).toBe(true);
    expect(content.replaceAll('\r\n', '')).not.toContain('\n');
    expect(lines[0]).toBe('№;Sotuvchi;Sotuvchi ID;JShShIR;To‘lovlar soni;To‘langan, so‘m;Soliq 1%, so‘m;Kartaga, so‘m;Birinchi to‘lov;Oxirgi to‘lov');
  });

  it('qatorlar: niqoblangan JShShIR, butun so‘m, Toshkent kuni; «;» va qo‘shtirnoq qochiriladi', () => {
    expect(lines[1]).toBe('1;"Sinov; ""Sotuvchi""";21;****3079;1;50000;500;49500;10.12.2026;10.12.2026');
    expect(lines[2]).toBe('2;Sotuvchi #99;99;;1;70000;700;69300;02.12.2026;02.12.2026');
    expect(content).not.toMatch(/\d{14}/);
  });

  it('oxirgi qator — «Jami» = ushlangan 1% lar yig‘indisi', () => {
    expect(lines[3]).toBe('Jami;2;;;2;120000;1200;118800;;');
    const taxColumn = 6;
    const rowsTax = lines.slice(1, 3).reduce((total, line) => total + Number(line.split(';').at(-4)), 0);
    expect(Number(lines[3].split(';')[taxColumn])).toBe(rowsTax);
    expect(lines).toHaveLength(5);
    expect(lines[4]).toBe('');
  });

  it('fayl nomi: soliq-reestri_01.12-31.12.2026.csv; XLSX ham shu davr', () => {
    expect(fileName).toBe('soliq-reestri_01.12-31.12.2026.csv');
    expect(registryFileName('soliq-reestri', '2026-12', 'xlsx')).toBe('soliq-reestri_01.12-31.12.2026.xlsx');
  });
});

describe('sotuvchi ma’lumotnomasi', () => {
  const items = [
    paid(5005, 1, 390_000, '2027-01-12T05:20:00Z'),
    paid(5004, 1, 692_500, '2026-12-19T07:50:00Z'),
    paid(5003, 1, 120_000, null, { status: 'REJECTED' }),
    paid(5002, 1, 650_000, '2026-12-05T06:30:00Z'),
    paid(5001, 1, 1_000_000, '2026-11-18T12:40:00Z'),
  ];

  it('periodTotals: oy, yil va hamma vaqt (null)', () => {
    expect(periodTotals(items, '2026-12')).toEqual({ payouts: 2, gross: 1_342_500, tax: 13_425, net: 1_329_075 });
    expect(periodTotals(items, '2026')).toEqual({ payouts: 3, gross: 2_342_500, tax: 23_425, net: 2_319_075 });
    expect(periodTotals(items, null)).toEqual({ payouts: 4, gross: 2_732_500, tax: 27_325, net: 2_705_175 });
    expect(periodTotals(items, '2026-10')).toEqual({ payouts: 0, gross: 0, tax: 0, net: 0 });
  });

  it('statementPeriods: 12 oy va 2 yil', () => {
    const periods = statementPeriods('2027-01');
    expect(periods.months[0]).toBe('2027-01');
    expect(periods.months).toHaveLength(12);
    expect(periods.years).toEqual(['2027', '2026']);
  });
});
