import { describe, expect, it } from 'vitest';
import type { PolicyValues } from '../../categories/api/categoryPolicyApi';
import { productOwnValues, type LevelAuditEntry } from '../api/priceLevelsApi';
import { checkDraft, draftBody, EMPTY_VALUES, hasOwn, layerChanges, levelView, resolveLevel, visibleDelivery } from './levelRules';

const TARIFF = { centerBase: 40_000, baseWeightGrams: 3_000, perExtraKg: 4_000, addressExtra: 20_000 };
const GLOBAL: PolicyValues = { markupCapPercent: 10, deliveryMode: 'PARTIAL', visibleCenter: 30_000, visibleAddress: 50_000 };

describe('narx darajalari (FE-48)', () => {
  it('qiymat eng pastki darajadan, bo‘sh — yuqoridan; kategoriyaning manbasi globaldan', () => {
    const category = { ...EMPTY_VALUES, visibleCenter: 25_000, markupCapPercent: 20 };
    const product = { ...EMPTY_VALUES, visibleCenter: 20_000 };
    const resolved = resolveLevel(GLOBAL, category, product, 'PRODUCT');
    expect(resolved.visibleCenter).toEqual({ value: 20_000, source: 'own' });
    expect(resolved.markupCapPercent).toEqual({ value: 20, source: 'category' });
    expect(resolved.deliveryMode).toEqual({ value: 'PARTIAL', source: 'global' });
    expect(resolveLevel(GLOBAL, null, category, 'CATEGORY').markupCapPercent).toEqual({ value: 20, source: 'own' });
    expect(resolveLevel(GLOBAL, null, null, 'GLOBAL').visibleCenter).toEqual({ value: 30_000, source: 'own' });
  });

  it('ko‘rinadigan summa — backend deliveryView: qisman, alohida, bepul, og‘ir tovar', () => {
    expect(visibleDelivery('PARTIAL', 25_000, TARIFF, 3_000)).toMatchObject({ center: 25_000, address: 45_000, hidden: 15_000 });
    expect(visibleDelivery('PARTIAL', 60_000, TARIFF, 1_000)).toMatchObject({ center: 40_000, address: 60_000, hidden: 0 });
    expect(visibleDelivery('SEPARATE', 30_000, TARIFF, 5_600)).toMatchObject({ center: 52_000, address: 72_000 });
    expect(visibleDelivery('FREE', 30_000, TARIFF, 300)).toMatchObject({ center: 0, address: 0, hidden: 40_000 });
  });

  it('qisman rejimda yozilgan eshikkacha hisobdagidan farq qilsa — belgilanadi (amalda markazgacha + 20 000)', () => {
    const own = { ...EMPTY_VALUES, visibleAddress: 45_000 };
    const view = levelView(resolveLevel(GLOBAL, null, own, 'CATEGORY'), own, TARIFF, 3_000);
    expect(view.address).toEqual({ value: 50_000, source: 'own' });
    expect(view.center).toEqual({ value: 30_000, source: 'global' });
    expect(view.storedAddress).toBe(45_000);
    const linked = { ...EMPTY_VALUES, visibleCenter: 25_000, visibleAddress: 45_000 };
    expect(levelView(resolveLevel(GLOBAL, null, linked, 'CATEGORY'), linked, TARIFF, 3_000)).toMatchObject({ address: { value: 45_000, source: 'own' }, storedAddress: null });
  });

  it('tarifdan oshmaydi; qisman rejimda eshikkacha = markazgacha + eshik qo‘shimchasi (backend xabari bilan bir xil qoida)', () => {
    const base = { global: GLOBAL, category: null, kind: 'CATEGORY' as const, tariff: TARIFF, weightGrams: 3_000, sendsAddress: true };
    expect(checkDraft({ ...base, draft: { ...EMPTY_VALUES, deliveryMode: 'SEPARATE', visibleAddress: 70_000 } }).address).toBe('overAddress');
    expect(checkDraft({ ...base, draft: { ...EMPTY_VALUES, visibleCenter: 41_000 } }).center).toBe('overCenter');
    const partial = checkDraft({ ...base, draft: { ...EMPTY_VALUES, visibleAddress: 45_000 } });
    expect(partial).toMatchObject({ address: 'partialAddress', expectedAddress: 50_000 });
    expect(checkDraft({ ...base, draft: { ...EMPTY_VALUES, visibleCenter: 25_000, visibleAddress: 45_000 } })).toMatchObject({ center: null, address: null });
    // Yuborilmasa (faqat ustama o'zgargan) — server ham tekshirmaydi.
    expect(checkDraft({ ...base, sendsAddress: false, draft: { ...EMPTY_VALUES, visibleAddress: 45_000, markupCapPercent: 15 } }).address).toBeNull();
    // Mahsulot — o'z og'irligi bilan: 5,6 kg da markazgacha tarifi 52 000.
    expect(checkDraft({ ...base, kind: 'PRODUCT', weightGrams: 5_600, draft: { ...EMPTY_VALUES, deliveryMode: 'SEPARATE', visibleCenter: 50_000 } }).center).toBeNull();
    expect(checkDraft({ ...base, draft: { ...EMPTY_VALUES, markupCapPercent: 120 } }).markup).toBe('markupRange');
    expect(checkDraft({ ...base, draft: { ...EMPTY_VALUES, markupCapPercent: 12.34 } }).markup).toBeNull();
  });

  it('PUT tanasi: faqat o‘zgargani, merosga — null; qisman rejimda markazgacha bilan eshikkacha ham; mahsulotda ustama yo‘q', () => {
    const initial = { ...EMPTY_VALUES, visibleCenter: 25_000, visibleAddress: 45_000 };
    expect(draftBody(initial, { ...initial, visibleCenter: 20_000, visibleAddress: 40_000 }, 'CATEGORY', true)).toEqual({ visibleCenter: 20_000, visibleAddress: 40_000 });
    expect(draftBody(initial, { ...initial, visibleCenter: 20_000 }, 'CATEGORY', true)).toEqual({ visibleCenter: 20_000, visibleAddress: 45_000 });
    expect(draftBody(initial, EMPTY_VALUES, 'CATEGORY', true)).toEqual({ visibleCenter: null, visibleAddress: null });
    expect(draftBody(EMPTY_VALUES, { ...EMPTY_VALUES, markupCapPercent: 20, deliveryMode: 'FREE' }, 'PRODUCT', false)).toEqual({ deliveryMode: 'FREE' });
    expect(hasOwn(initial)).toBe(true);
    expect(hasOwn(EMPTY_VALUES)).toBe(false);
  });

  it('audit farqi va mahsulot qiymati audit jurnalidan (server qatlami yo‘q bo‘lsa)', () => {
    expect(layerChanges({ visibleAddress: 50_000 }, { visibleAddress: 45_000 })).toEqual([{ key: 'visibleAddress', before: 50_000, after: 45_000 }]);
    expect(layerChanges(null, { ...EMPTY_VALUES, visibleCenter: 20_000 })).toEqual([{ key: 'visibleCenter', before: null, after: 20_000 }]);
    const entry = (id: string, after: Partial<PolicyValues>, effectiveFrom: string | null = null): LevelAuditEntry => ({
      id, createdAt: '2026-12-18T10:00:00.000Z', actorId: '18', actorName: null, kind: 'PRODUCT', entityId: '7', before: null, after, comment: null, effectiveFrom,
    });
    const audit = [entry('2', { visibleCenter: 10_000 }, '2027-01-01T00:00:00.000Z'), entry('1', { visibleCenter: 20_000, visibleAddress: 40_000 })];
    const now = Date.parse('2026-12-19T00:00:00.000Z');
    expect(productOwnValues('7', null, audit, now)).toEqual({ values: { visibleCenter: 20_000, visibleAddress: 40_000, markupCapPercent: null }, origin: 'audit' });
    expect(productOwnValues('8', null, audit, now)).toEqual({ values: null, origin: 'none' });
  });
});
