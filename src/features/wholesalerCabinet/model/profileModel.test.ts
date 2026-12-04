import { describe, expect, it } from 'vitest';
import type { LegalDocument } from '../../sellerAuth/api/sellerAuthApi';
import {
  aroundValue, checkNewPhone, countdown, groupAccount, isSmsCode, legalForm, linkState, maskAccount, needsNewContract, readBankChange,
  readRequisitesChange, validateBankForm, validateRequisitesForm, VALUE_MARK,
} from './profileModel';

const contract = (version: string, sections = 1): LegalDocument => ({
  type: 'wholesaler-contract',
  version,
  effectiveAt: null,
  summary: [],
  sections: Array.from({ length: sections }, (_, index) => ({ id: `s${index.toString()}`, title: 'T', body: 'B' })),
});

describe('readBankChange', () => {
  it('reads the admin shape (file.fileName, no status) as a pending request', () => {
    expect(readBankChange({ id: 'BC-1', requestedAt: '2027-01-15T05:12:00Z', bankName: 'Yangi Bank', bankMfo: '00444', bankAccount: '20208000405128739119', file: { id: 'D1', fileName: 'bank-xati.pdf' } }))
      .toEqual({ id: 'BC-1', bankName: 'Yangi Bank', bankMfo: '00444', bankAccount: '20208000405128739119', fileName: 'bank-xati.pdf', requestedAt: '2027-01-15T05:12:00Z', status: 'PENDING', note: null });
  });

  it('reads the cabinet shape with a rejection note', () => {
    expect(readBankChange({ id: 'BC-2', bankAccount: '1', fileName: 'x.pdf', status: 'REJECTED', note: 'Xat imzosiz.' })).toMatchObject({ status: 'REJECTED', note: 'Xat imzosiz.', fileName: 'x.pdf' });
  });

  it('hides approved, empty or malformed requests', () => {
    expect(readBankChange({ id: 'BC-3', bankAccount: '1', status: 'APPROVED' })).toBeNull();
    expect(readBankChange(null)).toBeNull();
    expect(readBankChange({ id: 'BC-4' })).toBeNull();
    expect(readBankChange('BC-5')).toBeNull();
  });
});

describe('readRequisitesChange', () => {
  it('reads a pending request and defaults unknown status to PENDING', () => {
    expect(readRequisitesChange({ id: 'RQ-1', name: 'Yangi MChJ', directorName: 'Ali Valiyev', address: '  ', requestedAt: 't', status: '?' }))
      .toEqual({ id: 'RQ-1', name: 'Yangi MChJ', directorName: 'Ali Valiyev', address: null, fileName: null, requestedAt: 't', status: 'PENDING', note: null });
  });

  it('hides approved or absent requests', () => {
    expect(readRequisitesChange({ id: 'RQ-2', status: 'APPROVED' })).toBeNull();
    expect(readRequisitesChange(undefined)).toBeNull();
  });
});

describe('account formatting', () => {
  it('masks to the last four digits', () => {
    expect(maskAccount('20208000405128739001')).toBe('···· 9001');
    expect(maskAccount('12')).toBe('—');
    expect(maskAccount(null)).toBe('—');
  });

  it('groups by four', () => {
    expect(groupAccount('20208000405128739001')).toBe('2020 8000 4051 2873 9001');
    expect(groupAccount('')).toBe('—');
  });
});

describe('needsNewContract', () => {
  it('asks to re-sign only when a published version differs from the signed one', () => {
    expect(needsNewContract({ contractVersion: '1.0' }, contract('1.1'))).toBe(true);
    expect(needsNewContract({ contractVersion: '1.0' }, contract('1.0'))).toBe(false);
    expect(needsNewContract({ contractVersion: '1.0' }, contract('1.1', 0))).toBe(false);
    expect(needsNewContract({ contractVersion: null }, contract('1.1'))).toBe(false);
    expect(needsNewContract({ contractVersion: '1.0' }, undefined)).toBe(false);
  });
});

describe('linkState', () => {
  const now = Date.parse('2027-01-14T09:37:00Z');
  it('tells none, ready and expired apart', () => {
    expect(linkState(undefined, now)).toBe('none');
    expect(linkState({ expiresAt: '2027-01-14T09:47:00Z' }, now)).toBe('ready');
    expect(linkState({ expiresAt: '2027-01-14T09:37:00Z' }, now)).toBe('expired');
    expect(linkState({ expiresAt: 'bad' }, now)).toBe('expired');
  });
});

describe('validateBankForm', () => {
  it('requires name, 5-digit MFO and a new 20-digit account', () => {
    expect(validateBankForm({ bankName: ' ', bankMfo: '', bankAccount: '' }, null)).toEqual({ bankName: 'required', bankMfo: 'required', bankAccount: 'required' });
    expect(validateBankForm({ bankName: 'Bank', bankMfo: '123', bankAccount: '123' }, null)).toEqual({ bankMfo: 'mfo', bankAccount: 'account' });
    expect(validateBankForm({ bankName: 'Bank', bankMfo: '00873', bankAccount: '20208000405128739001' }, '2020 8000 4051 2873 9001')).toEqual({ bankAccount: 'same' });
    expect(validateBankForm({ bankName: 'Bank', bankMfo: '00873', bankAccount: '20208000405128739119' }, '20208000405128739001')).toEqual({});
  });
});

describe('validateRequisitesForm', () => {
  const current = { name: 'Namuna Savdo MChJ', directorName: 'Nazarov Botir Akmalovich', address: null };
  it('requires name and director', () => {
    expect(validateRequisitesForm({ name: '', directorName: ' ', address: '' }, current, false)).toEqual({ name: 'required', directorName: 'required' });
  });

  it('rejects an unchanged form without a document', () => {
    expect(validateRequisitesForm({ name: 'Namuna Savdo MChJ ', directorName: 'Nazarov Botir Akmalovich', address: '' }, current, false)).toEqual({ form: 'unchanged' });
    expect(validateRequisitesForm({ name: 'Namuna Savdo MChJ', directorName: 'Nazarov Botir Akmalovich', address: '' }, current, true)).toEqual({});
    expect(validateRequisitesForm({ name: 'Namuna Trade MChJ', directorName: 'Nazarov Botir Akmalovich', address: '' }, current, false)).toEqual({});
  });
});

describe('SMS code and countdown', () => {
  it('accepts exactly six digits', () => {
    expect(isSmsCode('123456')).toBe(true);
    expect(isSmsCode('12345')).toBe(false);
    expect(isSmsCode('12345a')).toBe(false);
  });

  it('counts down to 00:00 and survives bad input', () => {
    const now = Date.parse('2027-01-14T09:37:00Z');
    expect(countdown('2027-01-14T09:41:31Z', now)).toBe('04:31');
    expect(countdown('2027-01-14T09:30:00Z', now)).toBe('00:00');
    expect(countdown('bad', now)).toBe('00:00');
  });
});

describe('helpers', () => {
  it('reads the legal form from the name', () => {
    expect(legalForm('Namuna Savdo MChJ')).toBe('MChJ');
    expect(legalForm('Rahimova Dilfuza YaTT')).toBeNull();
  });

  it('splits a translation around the value mark', () => {
    expect(aroundValue(`Kod ${VALUE_MARK} raqamiga yuborildi.`)).toEqual(['Kod ', ' raqamiga yuborildi.']);
    expect(aroundValue('no mark')).toEqual(['no mark', '']);
  });

  it('checks a new login number', () => {
    const mobile = (local: string) => ['90', '99'].includes(local.slice(0, 2));
    expect(checkNewPhone('90123', '+998992143658', mobile)).toBe('incomplete');
    expect(checkNewPhone('111234567', '+998992143658', mobile)).toBe('operator');
    expect(checkNewPhone('992143658', '+998992143658', mobile)).toBe('same');
    expect(checkNewPhone('901234567', '+998992143658', mobile)).toBeNull();
  });
});
