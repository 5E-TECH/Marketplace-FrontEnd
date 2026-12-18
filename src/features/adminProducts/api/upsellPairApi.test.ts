import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db, resetMockDb } from '../../../mocks/db';
import { mockTokenFor, mockUserByRole } from '../../../mocks/fixtures/users';
import { addLeadItem, getLeadUpsell } from '../../operator/api/operatorApi';
import { bookMockLead } from '../../../mocks/handlers/operator';
import { getApiErrorCode, getApiErrorMessage, getApiErrorStatus } from '../../../shared/api/apiError';
import { httpClient } from '../../../shared/api/httpClient';
import { getAdminProduct, getOperatorBonusSettings, getUpsellCandidates, setUpsellPair } from './adminProductsApi';

/**
 * FE-29 QA 12-16: admin «Upsell juftligi» (BE-45 `PUT /admin/products/{id}/upsell-pair`) — mock backend bilan bir xil:
 * xabar va kodlar real backend (be908a7) javobidan olingan. Juftlik operator ekraniga (`GET /operator/leads/{id}/upsell`)
 * shu bazadan o'tadi. Sarvar (L-1275) — elektr choynak 503 (juftliksiz), Aziza (L-1284) — quloqchin 501 (juftligi tarozi 502).
 */
const as = (role: Parameters<typeof mockUserByRole>[0]) => {
  httpClient.defaults.headers.common.Authorization = `Bearer ${mockTokenFor(mockUserByRole(role))}`;
};

async function rejected(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('So‘rov rad etilishi kerak edi');
}

const product = (id: string) => {
  const found = db.adminProducts.find((item) => item.id === id);
  if (!found) throw new Error(`Mock mahsulot yo‘q: ${id}`);
  return found;
};

describe('FE-29 QA 12-16: upsell juftligi + MSW', () => {
  beforeEach(() => {
    resetMockDb();
    as('ADMIN');
  });
  afterEach(() => {
    delete httpClient.defaults.headers.common.Authorization;
  });

  it('juftlik qo‘yildi — mahsulotda `upsellProductId`, operator lidida taklif (narx — tasdiqlangan, qoldiq bilan)', async () => {
    expect((await getAdminProduct('503')).upsellProductId).toBeNull();
    const saved = await setUpsellPair({ id: '503', productId: '505' });
    expect(saved.upsellProductId).toBe('505');
    expect((await getAdminProduct('503')).upsellProductId).toBe('505');
    expect(db.productAudit[0]).toMatchObject({ entityId: '503', action: 'product.upsell-pair', meta: { pairProductId: '505' } });

    bookMockLead('L-1275');
    as('OPERATOR_LEAD');
    const offer = await getLeadUpsell('L-1275');
    expect(offer.pair).toMatchObject({ productId: '505', name: 'Aqlli soat', price: 251_000, stock: 64, unavailableReason: null, category: 'Elektronika' });
    // Operator juftlikni qo'shadi — narx serverdan (tasdiqlangan narx).
    const card = await addLeadItem('L-1275', { productId: '505', quantity: 1 });
    expect(card.items.find((item) => item.upsell)).toMatchObject({ productId: '505', unitPrice: 251_000 });
  });

  it('olib tashlandi (`productId: null`) — operator lidida `pair: null`', async () => {
    bookMockLead('L-1284');
    as('OPERATOR_LEAD');
    expect((await getLeadUpsell('L-1284')).pair?.productId).toBe('502');
    as('ADMIN');
    expect((await setUpsellPair({ id: '501', productId: null })).upsellProductId).toBeNull();
    expect(db.productAudit[0]).toMatchObject({ entityId: '501', action: 'product.upsell-pair', meta: { pairProductId: null } });
    as('OPERATOR_LEAD');
    expect((await getLeadUpsell('L-1284')).pair).toBeNull();
  });

  it('xatolar backenddagidek: 400 o‘zi bilan, 409 arxiv / rad etilgan / CPA o‘chiq, 404 — juftlik ham, mahsulot ham', async () => {
    const self = await rejected(setUpsellPair({ id: '503', productId: '503' }));
    expect([getApiErrorStatus(self), getApiErrorCode(self), getApiErrorMessage(self)]).toEqual([400, 'VALIDATION_ERROR', 'Mahsulotni o‘ziga juftlik qilib bo‘lmaydi']);

    const conflict = 'Juftlik mahsuloti sotuvchilarga ochiq emas (arxivda, rad etilgan yoki CPA o‘chirilgan)';
    const rejectedPair = await rejected(setUpsellPair({ id: '503', productId: '507' }));
    expect([getApiErrorStatus(rejectedPair), getApiErrorCode(rejectedPair), getApiErrorMessage(rejectedPair)]).toEqual([409, 'CONFLICT', conflict]);
    product('508').status = 'ARCHIVED';
    product('508').cpaEnabled = true;
    expect(getApiErrorStatus(await rejected(setUpsellPair({ id: '503', productId: '508' })))).toBe(409);
    product('505').cpaEnabled = false;
    const cpaOff = await rejected(setUpsellPair({ id: '503', productId: '505' }));
    expect([getApiErrorStatus(cpaOff), getApiErrorMessage(cpaOff)]).toEqual([409, conflict]);

    const noPair = await rejected(setUpsellPair({ id: '503', productId: '999999' }));
    expect([getApiErrorStatus(noPair), getApiErrorMessage(noPair)]).toEqual([404, 'Juftlik mahsuloti topilmadi']);
    const noProduct = await rejected(setUpsellPair({ id: '999999', productId: '502' }));
    expect([getApiErrorStatus(noProduct), getApiErrorMessage(noProduct)]).toEqual([404, 'Mahsulot topilmadi']);
    // `productId` — faqat satr ko'rinishidagi musbat son (backend `IsLeadBigintId`).
    const numeric = await rejected(httpClient.put(`/admin/products/${encodeURIComponent('503')}/upsell-pair`, { productId: 502 }));
    expect([getApiErrorStatus(numeric), getApiErrorMessage(numeric)]).toEqual([400, 'productId musbat son bo‘lishi kerak']);
    expect(product('503').upsellProductId).toBeNull();
  });

  it('qoldiq 0 yoki narxi tasdiqlanmagan juftlik saqlanadi — operator ekrani sababini ko‘radi', async () => {
    await setUpsellPair({ id: '503', productId: '504' });
    bookMockLead('L-1275');
    as('OPERATOR_LEAD');
    expect((await getLeadUpsell('L-1275')).pair).toMatchObject({ productId: '504', stock: 0, unavailableReason: 'OUT_OF_STOCK' });
    as('ADMIN');
    product('504').isBlocked = true;
    as('OPERATOR_LEAD');
    expect((await getLeadUpsell('L-1275')).pair).toMatchObject({ productId: '504', unavailableReason: 'UNAVAILABLE' });
  });

  it('yozish — faqat ADMIN va SUPERADMIN (403); tanlov — sotuvdagi CPA mahsulotlari; bonus — superadmin sozlamasi', async () => {
    as('SUPERVISOR');
    expect(getApiErrorStatus(await rejected(setUpsellPair({ id: '503', productId: '505' })))).toBe(403);
    as('SUPERADMIN');
    expect((await setUpsellPair({ id: '503', productId: '505' })).upsellProductId).toBe('505');

    const candidates = await getUpsellCandidates();
    expect(candidates.every((item) => item.status === 'ACTIVE' && !item.isBlocked && item.cpaEnabled)).toBe(true);
    expect(candidates.map((item) => item.id)).toEqual(expect.arrayContaining(['501', '502', '503', '504', '505', '510']));
    expect(candidates.map((item) => item.id)).not.toContain('507');
    expect(await getOperatorBonusSettings()).toMatchObject({ upsellBonus: 10_000 });
  });
});
