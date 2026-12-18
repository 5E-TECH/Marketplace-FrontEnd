import { describe, expect, it } from 'vitest';
import { translations, type TranslationKey } from '../../../shared/i18n/translations';
import type { ProductAuditEntry } from '../model/adminProductTypes';
import { auditChange } from './productFormat';

const t = (key: TranslationKey, params?: Record<string, string | number>) =>
  Object.entries(params ?? {}).reduce((text, [name, value]) => text.replaceAll(`{${name}}`, String(value)), translations.uz[key]);
const entry = (action: string, meta: Record<string, unknown>): ProductAuditEntry => ({ id: '1', at: '2026-12-02T11:00:00.000Z', actorName: 'Superadmin', action, meta });

describe('auditChange — kreativ yozuvlari (admin-mahsulot-karta «Audit»)', () => {
  it('o‘chirish sababi (backend `meta.reason`) jadvalda ko‘rinadi', () => {
    expect(auditChange(entry('creative.delete', { creativeId: '5', type: 'IMAGE', reason: 'Aldovli rasm: chegirma soxta' }), t))
      .toBe('Kreativ o‘chirildi: rasm · sabab: «Aldovli rasm: chegirma soxta»');
  });

  it('sababsiz eski yozuv va yuklash — sababsiz matn', () => {
    expect(auditChange(entry('creative.delete', { type: 'VIDEO' }), t)).toBe('Kreativ o‘chirildi: video');
    expect(auditChange(entry('creative.create', { type: 'VIDEO', reason: 'x' }), t)).toBe('Kreativ yuklandi: video');
  });
});

describe('auditChange — upsell juftligi (BE-45 `product.upsell-pair`)', () => {
  it('juftlik qo‘yildi va olib tashlandi — ichki kod emas, matn', () => {
    expect(auditChange(entry('product.upsell-pair', { pairProductId: '502' }), t)).toBe('Upsell juftligi qo‘yildi: mahsulot #502');
    expect(auditChange(entry('product.upsell-pair', { pairProductId: null }), t)).toBe('Upsell juftligi olib tashlandi');
  });
});
