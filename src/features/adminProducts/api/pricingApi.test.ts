import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { db } from '../../../mocks/db';
import { mockTokenFor, mockUserByRole } from '../../../mocks/fixtures/users';
import { server } from '../../../mocks/node';
import { httpClient } from '../../../shared/api/httpClient';
import { checkMarketPrice, decidePrice, getModerationSummary, getPriceQueue, getProductAudit, getProductPricing, previewMarketPrice, rejectProduct, setProductDeliveryMode } from './adminProductsApi';

const asJson = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' ? value as Record<string, unknown> : {});

const asAdmin = () => {
  httpClient.defaults.headers.common.Authorization = `Bearer ${mockTokenFor(mockUserByRole('ADMIN'))}`;
};

/** FE-13 (admin-narx) TC1–TC4 — BE-09 qoidalari mock orqali; 511 «Bolalar quloqchinlari»: 140 000, 0.3 kg, haq 65 000. */
describe('narx kalkulyatori va tasdiqlash + MSW', () => {
  afterEach(() => {
    delete httpClient.defaults.headers.common.Authorization;
  });

  it('narx navbati: qaror kutayotganlar, eskisi oldin; soni summary bilan bir xil', async () => {
    asAdmin();
    const queue = await getPriceQueue();
    expect(queue.map((item) => [item.productId, item.basePrice, item.recommended])).toEqual([
      ['511', 140_000, 262_000], ['512', 100_000, 221_000], ['513', 60_000, 180_000], ['506', 100_000, 221_000],
    ]);
    expect((await getModerationSummary()).pricesPending).toBe(4);
  });

  it('TC1: 230 000 — qizil, saqlanmaydi (400, eng kam narx)', async () => {
    asAdmin();
    const pricing = await getProductPricing({ id: '511', price: 230_000 });
    expect(pricing.evaluation).toMatchObject({ status: 'RED', safeAffiliateFee: null, maxAffiliateFee: 44_226 });
    await expect(decidePrice({ id: '511', price: 230_000, reason: 'sinov' })).rejects.toMatchObject({
      response: { status: 400, data: { details: [{ field: 'price', error: 'Eng kam narx 235828' }] } },
    });
    expect(db.adminProducts.find((product) => product.id === '511')?.approvedPrice).toBeNull();
  });

  it('TC2: 245 000 — to‘q sariq: sababsiz 400, zararsiz haq 58 936; sabab bilan saqlanadi', async () => {
    asAdmin();
    const pricing = await getProductPricing({ id: '511', price: 245_000 });
    expect(pricing.evaluation).toMatchObject({ status: 'ORANGE', safeAffiliateFee: 58_936, platformResult70: -5_821 });
    await expect(decidePrice({ id: '511', price: 245_000 })).rejects.toMatchObject({ response: { status: 400 } });
    // Zararsiz haq bilan — sariq.
    expect((await getProductPricing({ id: '511', price: 245_000, affiliateFee: 58_936 })).evaluation?.status).toBe('YELLOW');
    const saved = await decidePrice({ id: '511', price: 245_000, reason: 'Raqobatchi narxiga moslash' });
    expect(saved).toMatchObject({ approvedPrice: 245_000, priceStatus: 'ORANGE', approvalCurrent: true });
    expect((await getPriceQueue()).map((item) => item.productId)).not.toContain('511');
  });

  it('TC3: 262 000 — yashil, bir so‘rov bilan tasdiq; audit va navbat', async () => {
    asAdmin();
    const pricing = await getProductPricing({ id: '511' });
    expect(pricing.calculation).toMatchObject({ recommended: 262_000, orangeFrom: 235_828, yellowFrom: 251_183 });
    expect(pricing.evaluation).toMatchObject({ status: 'GREEN', price: 262_000, platformResult70: 10_185 });
    expect(pricing.modes?.map((row) => row.customerTotal)).toEqual([291_000, 292_000, 294_000]);
    const saved = await decidePrice({ id: '511', price: 262_000 });
    expect(saved).toMatchObject({ approvedPrice: 262_000, priceStatus: 'GREEN', maxSalePrice: 287_000 });
    const audit = await getProductAudit('511');
    expect(audit.map((entry) => entry.action)).toEqual(['product.create', 'product.basePrice', 'price.recommended', 'price.decision']);
    expect((await getModerationSummary()).pricesPending).toBe(3);
  });

  it('TC4: bozor narxi — oldindan ko‘rish saqlamaydi; 285 000 qimmat (134 369), 299 000 mos (148 099), manba bilan', async () => {
    asAdmin();
    expect(await previewMarketPrice({ id: '511', competitorTotal: 285_000 })).toMatchObject({ verdict: 'QIMMAT', ourTotal: 292_000, maxBasePrice: 134_369 });
    expect((await getProductPricing({ id: '511' })).market).toBeNull();
    const result = await checkMarketPrice({ id: '511', competitorTotal: 299_000, source: 'uzum.uz' });
    expect(result).toMatchObject({ verdict: 'MOS', maxBasePrice: 148_099, source: 'uzum.uz' });
    expect((await getProductPricing({ id: '511' })).market).toMatchObject({ competitorTotal: 299_000, verdict: 'MOS', source: 'uzum.uz' });
  });

  it('TC4: backend `source` ni hali bilmasa (forbidNonWhitelisted, 400) — summa manbasiz saqlanadi', async () => {
    asAdmin();
    const bodies: unknown[] = [];
    server.use(http.post('*/api/v1/admin/products/:id/market-check', async ({ request }) => {
      const body = asJson(await request.clone().json());
      bodies.push(body);
      if (!('source' in body)) return undefined;
      const error = 'property source should not exist';
      return HttpResponse.json({ statusCode: 400, message: [error], errorCode: 'VALIDATION_ERROR', details: [{ field: 'source', error }] }, { status: 400 });
    }));
    const result = await checkMarketPrice({ id: '511', competitorTotal: 285_000, source: 'uzum.uz' });
    expect(result).toMatchObject({ verdict: 'QIMMAT', maxBasePrice: 134_369 });
    expect(bodies).toEqual([{ competitorTotal: 285_000, source: 'uzum.uz' }, { competitorTotal: 285_000 }]);
    expect((await getProductPricing({ id: '511' })).market).toMatchObject({ competitorTotal: 285_000, source: null });
  });

  it('TC4: boshqa 400 (summa xato) qayta yuborilmaydi', async () => {
    asAdmin();
    let calls = 0;
    server.use(http.post('*/api/v1/admin/products/:id/market-check', () => {
      calls += 1;
      const error = 'competitorTotal must not be less than 1';
      return HttpResponse.json({ statusCode: 400, message: [error], errorCode: 'VALIDATION_ERROR', details: [{ field: 'competitorTotal', error }] }, { status: 400 });
    }));
    await expect(checkMarketPrice({ id: '511', competitorTotal: 285_000, source: 'uzum.uz' })).rejects.toMatchObject({ response: { status: 400 } });
    expect(calls).toBe(1);
  });

  // Backend b0e9ab7 `ProductPricePolicyDto`: `comment` majburiy (trim, 3–500). Izohsiz — 400 uch xabar (mock ham shunday).
  it('yetkazish rejimi: izohsiz yoki 3 belgidan qisqa — 400, hech narsa yozilmaydi', async () => {
    asAdmin();
    const missing = 'comment must be shorter than or equal to 500 characters; comment must be longer than or equal to 3 characters; comment must be a string';
    const id = '511';
    const noComment = await httpClient.put(`/admin/products/${id}/price-policy`, { deliveryMode: 'SEPARATE' }).catch((error: unknown) => error);
    expect(noComment).toMatchObject({ response: { status: 400, data: { errorCode: 'VALIDATION_ERROR' } } });
    const data = asJson(asJson(asJson(noComment).response).data);
    expect((data.message as string[]).join('; ')).toBe(missing);
    expect(data.details).toEqual(missing.split('; ').map((error) => ({ field: 'comment', error })));
    await expect(setProductDeliveryMode({ id: '511', deliveryMode: 'SEPARATE', comment: '  ab  ' })).rejects.toMatchObject({
      response: { status: 400, data: { details: [{ field: 'comment', error: 'comment must be longer than or equal to 3 characters' }] } },
    });
    expect((await getProductPricing({ id: '511' })).params).toMatchObject({ deliveryMode: 'PARTIAL', deliveryModeSource: 'GLOBAL' });
  });

  it('yetkazish rejimi izoh bilan: alohida — tavsiya 251 000, manba PRODUCT; izoh auditda', async () => {
    asAdmin();
    const put = vi.spyOn(httpClient, 'put');
    await setProductDeliveryMode({ id: '511', deliveryMode: 'SEPARATE', comment: 'Raqobatchilarda yetkazish alohida' });
    expect(put.mock.calls).toEqual([['/admin/products/511/price-policy', { deliveryMode: 'SEPARATE', comment: 'Raqobatchilarda yetkazish alohida' }]]);
    put.mockRestore();
    const pricing = await getProductPricing({ id: '511' });
    expect(pricing.params).toMatchObject({ deliveryMode: 'SEPARATE', deliveryModeSource: 'PRODUCT' });
    expect(pricing.calculation.recommended).toBe(251_000);
    const last = (await getProductAudit('511')).filter((entry) => entry.action === 'pricing.policy.update').at(-1);
    expect(last?.meta).toMatchObject({ scope: 'PRODUCT', comment: 'Raqobatchilarda yetkazish alohida' });
  });

  it('rad etish navbatdan chiqaradi', async () => {
    asAdmin();
    await rejectProduct({ id: '512', reason: 'Bozor narxidan qimmat' });
    expect((await getPriceQueue()).map((item) => item.productId)).not.toContain('512');
  });
});
