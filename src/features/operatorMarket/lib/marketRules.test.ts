import { describe, expect, it } from 'vitest';
import type { OperatorEarnings, OperatorWithdrawal } from '../model/operatorMarketTypes';
import {
  applicantName,
  applicationComplete,
  applicationPayload,
  applicationValues,
  EMPTY_APPLICATION,
  earningsBalanced,
  fieldProblem,
  groupDigits,
  isIndependentOperator,
  last4,
  operatorGate,
  operatorWithdrawBlock,
  operatorWithdrawState,
} from './marketRules';

const TODAY = '2027-01-14';

const filled = {
  lastName: ' Aliyev ', firstName: 'Sardor', pinfl: '3120 3956 7800 14', tin: '512 345 678', certificateNumber: ' 4567891 ', certificateDate: '2025-03-14',
  bankName: 'Kapitalbank', bankMfo: '01158', bankAccount: '2021 8000 9001 2345 6701',
};

const earnings = (patch: Partial<OperatorEarnings> = {}): OperatorEarnings => ({
  hold: 27_000, available: 66_000, reserved: 0, withdrawable: 66_000, minAmount: 50_000, taxPercent: 0, twoApprovalAbove: 5_000_000, blockReason: null,
  accrued: 153_000, paid: 60_000, soldOrders: 17, feePerSale: 9_000, payout: null, ...patch,
});

const NOW = Date.parse('2027-01-14T09:37:00Z');

const withdrawal = (patch: Partial<OperatorWithdrawal> = {}): OperatorWithdrawal => ({
  id: 'owd-1', amount: 50_000, taxAmount: 0, netAmount: 50_000, status: 'REQUESTED', requiredApprovals: 1, approvals: [], rejectReason: null,
  failReason: null, createdAt: '2027-01-14T05:00:00.000Z', paidAt: null, accountLast4: '6701', ...patch,
});

describe('marketRules', () => {
  it('YaTT operator — faqat OPERATOR_LEAD va operatorKind INDEPENDENT; maydon yo‘q — shtatdagi', () => {
    expect(isIndependentOperator({ role: 'OPERATOR_LEAD', operatorKind: 'INDEPENDENT' })).toBe(true);
    expect(isIndependentOperator({ role: 'OPERATOR_LEAD', operatorKind: 'STAFF' })).toBe(false);
    expect(isIndependentOperator({ role: 'OPERATOR_LEAD' })).toBe(false);
    expect(isIndependentOperator({ role: 'AFFILIATE', operatorKind: 'INDEPENDENT' })).toBe(false);
    expect(isIndependentOperator(null)).toBe(false);
  });

  it('darvoza: tekshiruvda, rad etilgan, eski shartnoma — yopiq; tasdiq + amaldagi shartnoma — ochiq (mezon 1)', () => {
    expect(operatorGate({ status: 'PENDING', contractCurrent: true })).toBe('pending');
    expect(operatorGate({ status: 'REJECTED', contractCurrent: true })).toBe('rejected');
    expect(operatorGate({ status: 'APPROVED', contractCurrent: false })).toBe('contract');
    expect(operatorGate({ status: 'APPROVED', contractCurrent: true })).toBe('open');
  });

  it('ariza maydonlari: bo‘sh, uzunlik, sana kelajakda', () => {
    expect(fieldProblem('lastName', '  ', TODAY)).toBe('required');
    expect(fieldProblem('pinfl', '3120395678001', TODAY)).toBe('format');
    expect(fieldProblem('pinfl', '3120 3956 7800 14', TODAY)).toBeNull();
    expect(fieldProblem('tin', '51234567', TODAY)).toBe('format');
    expect(fieldProblem('bankMfo', '01158', TODAY)).toBeNull();
    expect(fieldProblem('bankAccount', '2021 8000 9001 2345 670', TODAY)).toBe('format');
    expect(fieldProblem('certificateDate', '2027-01-15', TODAY)).toBe('future');
    expect(fieldProblem('certificateDate', '14.01.2027', TODAY)).toBe('format');
    expect(fieldProblem('certificateDate', TODAY, TODAY)).toBeNull();
    expect(applicationComplete(EMPTY_APPLICATION, TODAY)).toBe(false);
    expect(applicationComplete(filled, TODAY)).toBe(true);
  });

  it('yuboriladigan tana — matn qirqilgan, raqamlar bo‘shliqsiz; forma — hisob guruhlangan', () => {
    const payload = applicationPayload(filled);
    expect(payload).toEqual({
      lastName: 'Aliyev', firstName: 'Sardor', pinfl: '31203956780014', tin: '512345678', certificateNumber: '4567891', certificateDate: '2025-03-14',
      bankName: 'Kapitalbank', bankMfo: '01158', bankAccount: '20218000900123456701',
    });
    expect(applicationValues(payload).bankAccount).toBe('2021 8000 9001 2345 6701');
    expect(groupDigits('2021800090012345670199')).toBe('2021 8000 9001 2345 6701');
    expect(last4('20218000900123456701')).toBe('···· 6701');
  });

  it('pul yechish bloki: tasdiqsiz → kunlik → manfiy → eng kam summa (TC3)', () => {
    expect(operatorWithdrawBlock(earnings())).toBeNull();
    expect(operatorWithdrawBlock(earnings({ blockReason: 'NOT_APPROVED' }))).toBe('NOT_APPROVED');
    expect(operatorWithdrawBlock(earnings({ blockReason: 'DAILY_LIMIT', withdrawable: 0 }))).toBe('DAILY_LIMIT');
    expect(operatorWithdrawBlock(earnings({ available: -9_000, withdrawable: 0 }))).toBe('NEGATIVE');
    expect(operatorWithdrawBlock(earnings({ available: 36_000, withdrawable: 36_000 }))).toBe('BELOW_MIN');
    expect(operatorWithdrawBlock(earnings({ blockReason: 'BELOW_MIN' }))).toBe('BELOW_MIN');
  });

  it('balans tengligi: yozilgan haq = mavjud + ushlab turilgan + o‘tkazilgan (mezon 2)', () => {
    expect(earningsBalanced(earnings())).toBe(true);
    expect(earningsBalanced(earnings({ paid: 50_000 }))).toBe(false);
  });

  it('forma holati: bugungi so‘rov — forma yopiq; kam summa — tugma yopiq; to‘g‘ri summa — ochiq (TC3)', () => {
    expect(operatorWithdrawState(null, [], 60_000, NOW)).toEqual({ canSubmit: false, formOpen: false, today: null });
    expect(operatorWithdrawState(earnings(), [], 40_000, NOW)).toMatchObject({ canSubmit: false, formOpen: true });
    expect(operatorWithdrawState(earnings(), [], 70_000, NOW)).toMatchObject({ canSubmit: false, formOpen: true });
    expect(operatorWithdrawState(earnings(), [], 50_000, NOW)).toMatchObject({ canSubmit: true, formOpen: true, today: null });
    const today = withdrawal();
    expect(operatorWithdrawState(earnings(), [today], 50_000, NOW)).toEqual({ canSubmit: false, formOpen: false, today });
    // Kechagi va rad etilgan bugungi so'rov kunlik cheklovga kirmaydi.
    expect(operatorWithdrawState(earnings(), [withdrawal({ createdAt: '2027-01-13T10:00:00.000Z' }), withdrawal({ status: 'REJECTED' })], 50_000, NOW).canSubmit).toBe(true);
  });

  it('admin ro‘yxatidagi ism — arizadagi «Familiya Ism», bo‘lmasa hisob nomi', () => {
    expect(applicantName({ name: 'Sardor', details: { ...EMPTY_APPLICATION, lastName: 'Aliyev', firstName: 'Sardor' } })).toBe('Aliyev Sardor');
    expect(applicantName({ name: 'Hisob nomi', details: EMPTY_APPLICATION })).toBe('Hisob nomi');
  });
});
