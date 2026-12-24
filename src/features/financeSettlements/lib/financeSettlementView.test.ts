import { describe, expect, it } from 'vitest';
import type { FinanceAct, FinanceSettlement, SettlementSettings } from '../model/financeSettlementTypes';
import {
  actPath,
  bankFilePlan,
  canMarkPaid,
  cleanServerMessage,
  nextRunAt,
  parseBankFile,
  payerMissing,
  payoutSum,
  periodChoices,
  settingsCommentValid,
  settingsErrors,
  settingsForm,
  settingsPatch,
  splitCsvLine,
} from './financeSettlementView';
import { responseOf } from './settlementResponse';

const settlement = (patch: Partial<FinanceSettlement> & Pick<FinanceSettlement, 'id'>): FinanceSettlement => ({
  number: `AS-${patch.id.padStart(6, '0')}`, wholesalerId: '1', periodStart: '2026-12-07', periodEnd: '2026-12-13', returnWindowDays: 10,
  status: 'READY', totalAmount: 0, storageAmount: 0, storage: [], earlyPaymentAmount: 0, earlyPayments: [], payoutAmount: 0, exportedTotal: null,
  debtDeducted: 0, carriedDebt: 0, exportedAt: null, createdAt: '2026-12-14T04:00:00.000Z', paidAt: null, paidBy: null, pendingAmount: null,
  pendingQty: null, itemsCount: 0, ...patch,
});

const SETTINGS: SettlementSettings = {
  returnWindowDays: 10, payerName: 'Elchi Market MChJ', payerTin: '309876543', payerAccount: '20208000900100000001', payerMfo: '00450',
  payerBankName: 'Ipoteka bank', paymentPurposeCode: '00668',
};

/** Backend `csvBankFile` chiqargan fayl (BOM, «;», CRLF): ikki akt, birida «;» va qo'shtirnoq bor nom. */
const BANK_CSV = '\uFEFF' + [
  'Hujjat;Hujjat raqami;Sana;To‘lovchi;To‘lovchi STIR;To‘lovchi h/r;To‘lovchi banki;To‘lovchi MFO;Oluvchi;Oluvchi STIR;Oluvchi h/r;Oluvchi banki;Oluvchi MFO;Summa;To‘lov maqsadi kodi;To‘lov maqsadi',
  'To‘lov topshiriqnomasi;AS-000002;2026-12-19;Elchi Market MChJ;309876543;20208000900100000001;Ipoteka bank;00450;FE03 Optovik 544119;300544119;20208000000000544119;Kapitalbank;01158;240000;00668;FE03-544119-sonli 01.12.2026 sanadagi komissiya shartnomasi bo‘yicha sotilgan tovarlar uchun, akt AS-000002, 07.12.2026–13.12.2026',
  'To‘lov topshiriqnomasi;AS-000003;2026-12-19;Elchi Market MChJ;309876543;20208000900100000001;Ipoteka bank;00450;"Savdo; ""Baraka"" MChJ";305112847;20208000405128739003;Namuna Bank ATB;00873;60000;00668;sotilgan tovarlar uchun, akt AS-000003, 07.12.2026–13.12.2026',
].join('\r\n') + '\r\n';

describe('moliya: optoviklar bilan hisob-kitob (FE-51)', () => {
  it('TC3: bank fayli qatorlari — sarlavhasiz, har akt bitta qator; summa va akt raqamlari fayldan', () => {
    expect(parseBankFile(BANK_CSV)).toEqual({ rows: 2, total: 300_000, numbers: ['AS-000002', 'AS-000003'] });
    // faqat sarlavha — 0 qator; bo'sh qatorlar sanalmaydi
    expect(parseBankFile('\uFEFFHujjat;Hujjat raqami\r\n\r\n').rows).toBe(0);
  });

  it('bank fayli katagi: «;» va qo‘shtirnoq qo‘shtirnoq ichida (backend `bankCell`)', () => {
    expect(splitCsvLine('a;"Savdo; ""Baraka"" MChJ";3')).toEqual(['a', 'Savdo; "Baraka" MChJ', '3']);
    expect(splitCsvLine(';;')).toEqual(['', '', '']);
  });

  it('bank fayli rejasi: davrning «Tayyor» va «Bank faylida» aktlari; summa — `PAYOUT`', () => {
    const items = [
      settlement({ id: '2', status: 'READY', totalAmount: 240_000 }),
      settlement({ id: '3', status: 'EXPORTED', totalAmount: 100_000, exportedTotal: 60_000, debtDeducted: 40_000 }),
      settlement({ id: '4', status: 'PAID', totalAmount: 50_000, exportedTotal: 50_000 }),
      settlement({ id: '1', status: 'READY', totalAmount: 120_000, periodStart: '2026-11-30', periodEnd: '2026-12-06' }),
    ];
    const plan = bankFilePlan(items, '2026-12-13');
    expect(plan.ready.map((item) => item.id)).toEqual(['2']);
    expect(plan.exported.map((item) => item.id)).toEqual(['3']);
    expect(plan.readySum).toBe(240_000);
    expect(plan.exportedSum).toBe(60_000);
    expect(periodChoices(items)).toEqual([
      { periodStart: '2026-12-07', periodEnd: '2026-12-13' },
      { periodStart: '2026-11-30', periodEnd: '2026-12-06' },
    ]);
  });

  it('mezon 1: summa optovik kabinetidagi bilan bir formula — muzlatilgan, bo‘lmasa jami − qarz (manfiy emas)', () => {
    expect(payoutSum([
      settlement({ id: '1', totalAmount: 120_000, debtDeducted: 20_000 }),
      settlement({ id: '2', totalAmount: 90_000, exportedTotal: 70_000, debtDeducted: 20_000 }),
      settlement({ id: '3', totalAmount: 10_000, debtDeducted: 30_000 }),
    ])).toBe(170_000);
  });

  it('TC2: «To‘landi» faqat bank faylidagi (EXPORTED) aktda', () => {
    expect(canMarkPaid({ status: 'EXPORTED' })).toBe(true);
    for (const status of ['READY', 'PAID', 'NETTED', 'VOID'] as const) expect(canMarkPaid({ status })).toBe(false);
    expect(actPath('12')).toBe('/finance/wholesaler-settlements/12');
  });

  it('server xabari: ichki hujjat belgisi ko‘rsatilmaydi', () => {
    expect(cleanServerMessage('To‘lovchi (platforma) rekvizitlari sozlanmagan: STIR, MFO (Moliya → Sozlamalar, EQ-05)'))
      .toBe('To‘lovchi (platforma) rekvizitlari sozlanmagan: STIR, MFO (Moliya → Sozlamalar)');
    expect(cleanServerMessage('Bu davrda to‘lanadigan akt yo‘q')).toBe('Bu davrda to‘lanadigan akt yo‘q');
  });

  it('to‘lovchi rekvizitlari: yetishmagani backend tartibida; sozlama yuklanmagan — hech biri', () => {
    expect(payerMissing(SETTINGS)).toEqual([]);
    expect(payerMissing({ ...SETTINGS, payerTin: null, paymentPurposeCode: '' })).toEqual(['payerTin', 'paymentPurposeCode']);
    expect(payerMissing(undefined)).toEqual([]);
  });

  it('sozlama formasi: backend qoidalari va faqat o‘zgargan maydon yuboriladi', () => {
    const form = settingsForm(SETTINGS);
    expect(settingsErrors(form)).toEqual({});
    expect(settingsErrors({ ...form, returnWindowDays: '366', payerName: 'A', payerTin: '12345678', payerAccount: '1', payerMfo: 'abcde', paymentPurposeCode: '0066' }))
      .toEqual({ returnWindowDays: 'days', payerName: 'name', payerTin: 'tin', payerAccount: 'account', payerMfo: 'mfo', paymentPurposeCode: 'purpose' });
    expect(settingsErrors({ ...form, returnWindowDays: '-1' }).returnWindowDays).toBe('days');
    expect(settingsPatch({ ...form, returnWindowDays: '14', payerName: '  Elchi Market MChJ ' }, SETTINGS)).toEqual({ returnWindowDays: 14 });
    // bo'sh maydon — o'zgarmaydi (backend o'chirishni qabul qilmaydi)
    expect(settingsPatch({ ...settingsForm(null), payerMfo: '00450' }, { ...SETTINGS, payerMfo: null })).toEqual({ payerMfo: '00450' });
  });

  it('sozlama izohi (BE-27): majburiy, trim dan keyin 3–500 belgi', () => {
    expect(settingsCommentValid('')).toBe(false);
    expect(settingsCommentValid('  ab  ')).toBe(false);
    expect(settingsCommentValid(' abc ')).toBe(true);
    expect(settingsCommentValid('x'.repeat(500))).toBe(true);
    expect(settingsCommentValid('x'.repeat(501))).toBe(false);
  });

  it('keyingi avtomatik hisob-kitob — dushanba 09:00 Toshkent', () => {
    const at = (iso: string) => new Date(nextRunAt(Date.parse(iso))).toISOString();
    expect(at('2026-12-19T10:00:00+05:00')).toBe('2026-12-21T04:00:00.000Z'); // shanba → dushanba
    expect(at('2026-12-21T08:59:00+05:00')).toBe('2026-12-21T04:00:00.000Z'); // dushanba 09:00 gacha — shu kun
    expect(at('2026-12-21T09:00:00+05:00')).toBe('2026-12-28T04:00:00.000Z'); // 09:00 dan keyin — keyingi hafta
    expect(at('2026-12-20T23:30:00+05:00')).toBe('2026-12-21T04:00:00.000Z'); // yakshanba kechasi
  });
});

describe('optovik javobi (BE-46)', () => {
  const act = (patch: Partial<FinanceAct>): FinanceAct => ({
    settlement: { ...settlement({ id: '2', totalAmount: 240_000 }), items: [] }, acceptedAt: null, acceptedBy: null, acceptedAmount: null, disputes: [], ...patch,
  });
  const dispute = (status: 'OPEN' | 'ANSWERED') => ({
    id: '1', settlementId: '2', settlementNumber: 'AS-000002', wholesalerId: '1', comment: 'Quloqchin 2 donasi yo‘q', createdBy: '35',
    createdAt: '2026-12-19T05:00:00.000Z', status, answer: status === 'ANSWERED' ? 'Tekshirdik' : null, answeredBy: null,
    answeredAt: status === 'ANSWERED' ? '2026-12-19T06:00:00.000Z' : null,
  });

  it('ochiq e’tiroz — birinchi; keyin qabul, javob berilgan, javobsiz', () => {
    expect(responseOf(act({ disputes: [dispute('ANSWERED'), { ...dispute('OPEN'), id: '2' }] })).kind).toBe('open');
    expect(responseOf(act({ acceptedAt: '2026-12-19T07:00:00.000Z', acceptedAmount: 240_000, disputes: [dispute('ANSWERED')] })).kind).toBe('accepted');
    expect(responseOf(act({ disputes: [dispute('ANSWERED')] })).kind).toBe('answered');
    expect(responseOf(act({})).kind).toBe('none');
  });
});
