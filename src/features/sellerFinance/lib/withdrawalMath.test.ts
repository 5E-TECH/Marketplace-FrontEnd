import { describe, expect, it } from 'vitest';
import type { Withdrawal } from '../model/sellerFinanceTypes';
import {
  amountProblem,
  cardLabel,
  cardSystem,
  isOverdue,
  nextRequestDay,
  paidTotal,
  todaysRequest,
  withdrawalCardLabel,
  withdrawalNet,
  withdrawalStage,
  withdrawalSteps,
  withdrawalTax,
  withdrawBlock,
} from './withdrawalMath';

const balance = { hold: 0, available: 692_500, reserved: 0, withdrawable: 692_500, minAmount: 50_000, taxPercent: 1, twoApprovalAbove: 5_000_000, selfEmployed: true, blockReason: null };

const withdrawal = (patch: Partial<Withdrawal> = {}): Withdrawal => ({
  id: 'w-1', affiliateId: 'a-1', amount: 300_000, taxAmount: 3_000, netAmount: 297_000, status: 'REQUESTED', requiredApprovals: 1, approvals: [],
  rejectReason: null, createdAt: '2027-01-14T04:12:00.000Z', paidAt: null, paidBy: null, payoutMode: 'CARD', cardMask: '9860 **** **** 6672',
  payoutSentAt: null, failReason: null, failedAt: null, autoPayout: false, payoutConflict: null, ...patch,
});

describe('withdrawalMath', () => {
  it('soliq 1%, butun so‘m, yuqoriga; kartaga — qolgani (FE-07 TC2)', () => {
    expect(withdrawalTax(1_000_000)).toBe(10_000);
    expect(withdrawalNet(1_000_000)).toBe(990_000);
    expect(withdrawalTax(692_500)).toBe(6_925);
    expect(withdrawalTax(50_001)).toBe(501);
    expect(withdrawalNet(50_001)).toBe(49_500);
    expect(withdrawalTax(1_000_000, 2)).toBe(20_000);
  });

  it('summa chegaralari: bo‘sh, 50 000 dan kam, yechsa bo‘ladiganidan ko‘p (FE-07 TC1)', () => {
    expect(amountProblem(null, balance)).toBe('EMPTY');
    expect(amountProblem(0, balance)).toBe('EMPTY');
    expect(amountProblem(40_000, balance)).toBe('BELOW_MIN');
    expect(amountProblem(49_999, balance)).toBe('BELOW_MIN');
    expect(amountProblem(50_000, balance)).toBeNull();
    expect(amountProblem(692_500, balance)).toBeNull();
    expect(amountProblem(692_501, balance)).toBe('OVER_AVAILABLE');
  });

  it('blok sababi: maqom → kunlik → manfiy → eng kam (FE-07 TC3, TC4)', () => {
    expect(withdrawBlock(balance)).toBeNull();
    expect(withdrawBlock({ ...balance, selfEmployed: false })).toBe('NOT_SELF_EMPLOYED');
    expect(withdrawBlock({ ...balance, selfEmployed: false, blockReason: 'DAILY_LIMIT' })).toBe('NOT_SELF_EMPLOYED');
    expect(withdrawBlock({ ...balance, blockReason: 'DAILY_LIMIT' })).toBe('DAILY_LIMIT');
    expect(withdrawBlock({ ...balance, available: -38_000, withdrawable: 0 })).toBe('NEGATIVE');
    expect(withdrawBlock({ ...balance, available: 30_000, withdrawable: 30_000 })).toBe('BELOW_MIN');
    // So'rovda band summa ayirilgach yechsa bo'ladigani 50 000 dan kam
    expect(withdrawBlock({ ...balance, withdrawable: 32_500 })).toBe('BELOW_MIN');
  });

  it('karta faqat niqob bilan: Uzcard/Humo va oxirgi 4 raqam (FE-07 TC5)', () => {
    expect(cardLabel({ mask: '9860 **** **** 6672', system: null })).toBe('Humo ···· 6672');
    expect(cardLabel({ mask: '8600 **** **** 7731', system: null })).toBe('Uzcard ···· 7731');
    expect(cardLabel({ mask: '5614 **** **** 0042', system: null })).toBe('Uzcard ···· 0042');
    expect(cardLabel({ mask: '4111 **** **** 1111', system: null })).toBe('Karta ···· 1111');
    expect(cardSystem({ mask: '8600 **** **** 7731', system: 'HUMO' })).toBe('HUMO');
    expect(withdrawalCardLabel(withdrawal())).toBe('Humo ···· 6672');
    expect(withdrawalCardLabel(withdrawal({ cardMask: null }))).toBeNull();
  });

  it('kunlik cheklov Toshkent kuni bo‘yicha; rad etilgan va o‘tmagan so‘rov kunni band qilmaydi', () => {
    const now = Date.parse('2027-01-14T09:37:00Z');
    expect(nextRequestDay('2027-01-14T04:12:00.000Z')).toBe('2027-01-15');
    // 23:30 Toshkent — hali o'sha kun
    expect(nextRequestDay('2027-01-14T18:30:00.000Z')).toBe('2027-01-15');
    // 00:30 Toshkent — keyingi kun
    expect(nextRequestDay('2027-01-14T19:30:00.000Z')).toBe('2027-01-16');
    expect(todaysRequest([withdrawal()], now)?.id).toBe('w-1');
    expect(todaysRequest([withdrawal({ status: 'REJECTED' }), withdrawal({ id: 'w-2', status: 'FAILED' })], now)).toBeNull();
    expect(todaysRequest([withdrawal({ createdAt: '2027-01-13T18:59:00.000Z' })], now)).toBeNull();
  });

  it('24 soat muddati: faqat to‘lanmagan so‘rov kechikadi', () => {
    const created = '2027-01-13T09:00:00.000Z';
    expect(isOverdue(withdrawal({ createdAt: created }), Date.parse('2027-01-14T09:00:00.000Z'))).toBe(false);
    expect(isOverdue(withdrawal({ createdAt: created }), Date.parse('2027-01-14T09:15:00.000Z'))).toBe(true);
    expect(isOverdue(withdrawal({ createdAt: created, status: 'PAID' }), Date.parse('2027-01-15T09:00:00.000Z'))).toBe(false);
  });

  it('kartaga yechilgan — faqat to‘langan so‘rovlar summasi', () => {
    expect(paidTotal([{ status: 'PAID', amount: 300_000 }, { status: 'REQUESTED', amount: 100_000 }, { status: 'PAID', amount: 50_000 }])).toBe(350_000);
  });

  it('bosqichlar: bitta tasdiq, ikki tasdiq, rad etildi va o‘tmadi', () => {
    expect(withdrawalStage(withdrawal({ requiredApprovals: 2, approvals: [{ approvedBy: 'f-1', approvedAt: '2027-01-14T05:00:00.000Z' }] }))).toBe('SECOND_APPROVAL');
    expect(withdrawalStage(withdrawal({ requiredApprovals: 2 }))).toBe('REQUESTED');

    expect(withdrawalSteps(withdrawal()).map((step) => [step.key, step.state])).toEqual([
      ['requested', 'done'], ['approved', 'current'], ['paying', 'todo'], ['paid', 'todo'],
    ]);
    expect(withdrawalSteps(withdrawal({ status: 'PAID', approvals: [{ approvedBy: 'f-1', approvedAt: '2027-01-14T05:00:00.000Z' }], paidAt: '2027-01-14T07:00:00.000Z' }))
      .map((step) => step.state)).toEqual(['done', 'done', 'done', 'done']);
    expect(withdrawalSteps(withdrawal({ requiredApprovals: 2, approvals: [{ approvedBy: 'f-1', approvedAt: '2027-01-14T05:00:00.000Z' }] }))
      .map((step) => [step.key, step.state])).toEqual([
      ['requested', 'done'], ['approval1', 'done'], ['approval2', 'current'], ['paying', 'todo'], ['paid', 'todo'],
    ]);
    expect(withdrawalSteps(withdrawal({ status: 'REJECTED' })).map((step) => [step.key, step.state, step.at])).toEqual([
      ['requested', 'done', '2027-01-14T04:12:00.000Z'], ['rejected', 'error', null],
    ]);
    expect(withdrawalSteps(withdrawal({ status: 'FAILED', approvals: [{ approvedBy: 'f-1', approvedAt: '2027-01-14T05:00:00.000Z' }], failedAt: '2027-01-14T06:00:00.000Z' }))
      .map((step) => [step.key, step.state])).toEqual([['requested', 'done'], ['approved', 'done'], ['paying', 'done'], ['failed', 'error']]);
  });
});
