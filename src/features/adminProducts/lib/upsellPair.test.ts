import { describe, expect, it } from 'vitest';
import { mockAdminProducts } from '../../../mocks/fixtures/adminProducts';
import type { AdminProductListItem } from '../model/adminProductTypes';
import { canEditUpsellPair, pairBlocker, rejectedAsPair, upsellCandidates } from './upsellPair';

const product = (patch: Partial<AdminProductListItem>): AdminProductListItem => ({ ...mockAdminProducts()[0], ...patch });

describe('upsell juftligi qoidalari (BE-45, EQ-14)', () => {
  it('yozish — faqat ADMIN va SUPERADMIN (backend `@Roles(ADMIN, SUPERADMIN)`); boshqa rol — faqat ko‘rish', () => {
    expect(canEditUpsellPair('ADMIN')).toBe(true);
    expect(canEditUpsellPair('SUPERADMIN')).toBe(true);
    for (const role of ['SUPERVISOR', 'OPERATOR_LEAD', 'WAREHOUSE', 'FINANCE', 'AFFILIATE', 'WHOLESALER', 'SELLER', '', null, undefined]) {
      expect(canEditUpsellPair(role)).toBe(false);
    }
  });

  it('operatorga taklif qilinmaslik sababi — lead-service `offerView` tartibida: sotuv → narx → qoldiq', () => {
    const ok = product({ status: 'ACTIVE', isBlocked: false, cpaEnabled: true, approvedPrice: 189_000 });
    expect(pairBlocker(ok, 45)).toBeNull();
    // Qoldiq noma'lum (ombor javob bermadi) — to'siq emas, operator ekrani ham taklif qiladi.
    expect(pairBlocker(ok, null)).toBeNull();
    expect(pairBlocker(ok, 0)).toBe('OUT_OF_STOCK');
    expect(pairBlocker({ ...ok, approvedPrice: null }, 0)).toBe('NO_PRICE');
    expect(pairBlocker({ ...ok, isBlocked: true, approvedPrice: null }, 0)).toBe('UNAVAILABLE');
    expect(pairBlocker({ ...ok, cpaEnabled: false }, 10)).toBe('UNAVAILABLE');
    expect(pairBlocker({ ...ok, status: 'PENDING_REVIEW' }, 10)).toBe('UNAVAILABLE');
  });

  it('backend 409 beradiganlar: arxivda, rad etilgan yoki CPA o‘chirilgan', () => {
    expect(rejectedAsPair({ status: 'ARCHIVED', cpaEnabled: true })).toBe(true);
    expect(rejectedAsPair({ status: 'REJECTED', cpaEnabled: true })).toBe(true);
    expect(rejectedAsPair({ status: 'ACTIVE', cpaEnabled: false })).toBe(true);
    // Qoralama, moderatsiyada yoki to'xtatilgan — backend saqlaydi (operator ekrani «taklif qilinmaydi» deydi).
    expect(rejectedAsPair({ status: 'PENDING_REVIEW', cpaEnabled: true })).toBe(false);
    expect(rejectedAsPair({ status: 'ACTIVE', cpaEnabled: true })).toBe(false);
  });

  it('tanlov: o‘zi (400) va 409 beradiganlar chiqmaydi; tanlab bo‘lmaydiganlari — oxirida, sababi bilan', () => {
    const items = [
      product({ id: '1', name: 'Simsiz quloqchinlar', approvedPrice: 262_000, stock: { available: 120, onHand: 128, reserved: 8, incoming: 0 } }),
      product({ id: '2', name: 'Bolalar termos shishasi', approvedPrice: 180_000, stock: { available: 0, onHand: 1, reserved: 1, incoming: 60 } }),
      product({ id: '3', name: 'Aqlli soat', approvedPrice: 251_000, stock: { available: 64, onHand: 72, reserved: 8, incoming: 0 } }),
      product({ id: '4', name: 'Termos krujka', approvedPrice: null, stock: null }),
      product({ id: '5', name: 'Blender', status: 'ARCHIVED' }),
      product({ id: '6', name: 'Choynak (faqat sayt)', cpaEnabled: false }),
      product({ id: '7', name: 'Magniy B6', status: 'REJECTED' }),
      product({ id: '8', name: 'Elektr choynak', approvedPrice: 245_000, stock: { available: 26, onHand: 28, reserved: 2, incoming: 0 } }),
    ];
    const list = upsellCandidates(items, '8');
    expect(list.map(({ product: item, blocker }) => [item.name, blocker])).toEqual([
      ['Aqlli soat', null],
      ['Simsiz quloqchinlar', null],
      ['Bolalar termos shishasi', 'OUT_OF_STOCK'],
      ['Termos krujka', 'NO_PRICE'],
    ]);
  });
});
