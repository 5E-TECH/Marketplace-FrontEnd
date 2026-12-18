import { describe, expect, it } from 'vitest';
import {
  canManageOperatorPhone, isSamePhone, needsCallPhone, normalizePhoneValue, phoneErrorField, phoneFormValues, phonePayload, phonePlace, phoneText,
  type OperatorPhone,
} from './operatorPhone';

/** FE-105: operator telefoni oynasi qoidalari — backend `SetOperatorPhoneDto` / `setPhone` bilan bir xil. */
const saved = (kind: OperatorPhone['kind'], value: string): OperatorPhone => ({
  operatorId: '22', kind, value, updatedBy: '18', updatedAt: '2026-12-18T08:00:00.000Z',
});

describe('operator telefoni', () => {
  it('kim boshqaradi: faqat ADMIN va SUPERADMIN (backend guard); blok faqat operatorda', () => {
    expect(canManageOperatorPhone('ADMIN')).toBe(true);
    expect(canManageOperatorPhone('SUPERADMIN')).toBe(true);
    expect(['SUPERVISOR', 'OPERATOR_LEAD', 'FINANCE', 'WAREHOUSE', null, undefined].map((role) => canManageOperatorPhone(role as never))).toEqual([false, false, false, false, false, false]);
    expect(needsCallPhone('OPERATOR_LEAD')).toBe(true);
    expect(needsCallPhone('SUPERVISOR')).toBe(false);
  });

  it('tana: tur backend enum (EXTENSION / MOBILE); mobil +998 bilan; bo‘sh — null (format backendda tekshiriladi)', () => {
    expect(phonePayload({ kind: 'EXTENSION', extension: ' 101 ', mobile: '901234567' })).toEqual({ kind: 'EXTENSION', value: '101' });
    expect(phonePayload({ kind: 'MOBILE', extension: '101', mobile: '90 123-45-67' })).toEqual({ kind: 'MOBILE', value: '+998901234567' });
    expect(phonePayload({ kind: 'EXTENSION', extension: '  ', mobile: '' })).toBeNull();
    expect(phonePayload({ kind: 'MOBILE', extension: '101', mobile: '' })).toBeNull();
    // Noto'g'ri format ham yuboriladi — xato backenddan maydon ostida chiqadi.
    expect(phonePayload({ kind: 'EXTENSION', extension: '1', mobile: '' })).toEqual({ kind: 'EXTENSION', value: '1' });
  });

  it('oyna boshlang‘ich qiymati va «Saqlash» yopiqligi (o‘zgarmagan raqam)', () => {
    expect(phoneFormValues(null)).toEqual({ kind: 'EXTENSION', extension: '', mobile: '' });
    expect(phoneFormValues(saved('EXTENSION', '201'))).toEqual({ kind: 'EXTENSION', extension: '201', mobile: '' });
    expect(phoneFormValues(saved('MOBILE', '+998901234567'))).toEqual({ kind: 'MOBILE', extension: '', mobile: '901234567' });
    expect(isSamePhone(saved('MOBILE', '+998901234567'), { kind: 'MOBILE', value: '+998 90 123-45-67' })).toBe(true);
    expect(isSamePhone(saved('EXTENSION', '201'), { kind: 'EXTENSION', value: '202' })).toBe(false);
    expect(isSamePhone(saved('EXTENSION', '201'), { kind: 'MOBILE', value: '201' })).toBe(false);
    expect(isSamePhone(null, { kind: 'EXTENSION', value: '201' })).toBe(false);
  });

  it('backend xatosi qaysi maydon ostida: details.field, 400 / 409 — raqam, boshqasi — maydonga emas', () => {
    expect(phoneErrorField(400, ['kind'])).toBe('kind');
    expect(phoneErrorField(400, ['value'])).toBe('value');
    expect(phoneErrorField(400, [])).toBe('value');
    expect(phoneErrorField(409, [])).toBe('value');
    expect(phoneErrorField(403, [])).toBeNull();
    expect(phoneErrorField(500, [])).toBeNull();
    expect(phoneErrorField(null, [])).toBeNull();
  });

  it('ko‘rinish: mobil guruhlab, ichki raqam o‘zi; tozalash backenddagidek; ish joyi turdan', () => {
    expect(phoneText({ kind: 'MOBILE', value: '+998901234567' })).toBe('+998 90 123 45 67');
    expect(phoneText({ kind: 'EXTENSION', value: '1003' })).toBe('1003');
    expect(normalizePhoneValue('+998 (90) 123-45-67')).toBe('+998901234567');
    expect(phonePlace('EXTENSION')).toBe('OFFICE');
    expect(phonePlace('MOBILE')).toBe('REMOTE');
  });
});
