import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../../mocks/db';
import { mockTokenFor, mockUserByRole } from '../../../mocks/fixtures/users';
import { httpClient } from '../../../shared/api/httpClient';
import { getProductLayer, saveLevel } from './priceLevelsApi';

/**
 * Narx darajalari API si + MSW mock — backend b0e9ab7 dagidek (real backendda tekshirilgan javoblar): izoh majburiy,
 * class-validator xatosi `message[]` + `details[]` (avval noma'lum maydon, keyin DTO tartibi), kategoriya va mahsulotda
 * rejalashtirish yo'q (`effectiveFrom` — 400), mahsulot qatlamini o'qish endpointi yo'q (404).
 */
const COMMENT_MISSING = [
  'comment must be shorter than or equal to 500 characters',
  'comment must be longer than or equal to 3 characters',
  'comment must be a string',
];

const validation = (errors: Array<[field: string, error: string]>) => ({
  response: {
    status: 400,
    data: { statusCode: 400, errorCode: 'VALIDATION_ERROR', message: errors.map(([, error]) => error), details: errors.map(([field, error]) => ({ field, error })) },
  },
});

const signInAs = (role: 'ADMIN' | 'SUPERADMIN') => {
  httpClient.defaults.headers.common.Authorization = `Bearer ${mockTokenFor(mockUserByRole(role))}`;
};

describe('narx darajalari API si — backend b0e9ab7 (mock)', () => {
  beforeEach(() => signInAs('SUPERADMIN'));
  afterEach(() => {
    delete httpClient.defaults.headers.common.Authorization;
  });

  it('kategoriya: izohsiz — 400, uch xabar; qiymat o‘zgarmaydi', async () => {
    const body = { visibleCenter: 25_000 } as unknown as Parameters<typeof saveLevel>[0]['body'];
    await expect(saveLevel({ kind: 'CATEGORY', id: '13', body })).rejects.toMatchObject(validation(COMMENT_MISSING.map((error) => ['comment', error])));
    expect(db.categoryPolicies['13']).toBeUndefined();
  });

  it('izoh trim qilinadi: «  ab  » — faqat «kamida 3 belgi»', async () => {
    await expect(saveLevel({ kind: 'CATEGORY', id: '13', body: { deliveryMode: 'SEPARATE', comment: '  ab  ' } }))
      .rejects.toMatchObject(validation([['comment', 'comment must be longer than or equal to 3 characters']]));
  });

  it('kategoriya va mahsulotda `effectiveFrom` — noma’lum maydon (rejalashtirish faqat global), xabarlar birinchi', async () => {
    const effectiveFrom = '2030-01-01T00:00:00+05:00';
    await expect(saveLevel({ kind: 'CATEGORY', id: '13', body: { deliveryMode: 'SEPARATE', effectiveFrom } as unknown as Parameters<typeof saveLevel>[0]['body'] }))
      .rejects.toMatchObject(validation([['effectiveFrom', 'property effectiveFrom should not exist'], ...COMMENT_MISSING.map((error) => ['comment', error] as [string, string])]));
    await expect(saveLevel({ kind: 'PRODUCT', id: '502', body: { deliveryMode: 'FREE', comment: 'Aksiya', effectiveFrom } }))
      .rejects.toMatchObject(validation([['effectiveFrom', 'property effectiveFrom should not exist']]));
  });

  it('mahsulot DTO si faqat rejim va summalar: ustama — noma’lum maydon; manfiy summa va noto‘g‘ri rejim — maydon xatosi', async () => {
    await expect(saveLevel({ kind: 'PRODUCT', id: '502', body: { markupCapPercent: 20, comment: 'Aksiya' } }))
      .rejects.toMatchObject(validation([['markupCapPercent', 'property markupCapPercent should not exist']]));
    await expect(saveLevel({ kind: 'PRODUCT', id: '502', body: { deliveryMode: 'CHEAP' as never, visibleCenter: -1, comment: 'Aksiya' } }))
      .rejects.toMatchObject(validation([
        ['deliveryMode', 'deliveryMode must be one of the following values: SEPARATE, PARTIAL, FREE'],
        ['visibleCenter', 'visibleCenter must not be less than 0'],
      ]));
  });

  it('mahsulot topilmasa — DTO tekshiruvidan keyin 404', async () => {
    await expect(saveLevel({ kind: 'PRODUCT', id: '999999', body: { deliveryMode: 'FREE' } as unknown as Parameters<typeof saveLevel>[0]['body'] }))
      .rejects.toMatchObject({ response: { status: 400 } });
    await expect(saveLevel({ kind: 'PRODUCT', id: '999999', body: { deliveryMode: 'FREE', comment: 'Aksiya' } }))
      .rejects.toMatchObject({ response: { status: 404, data: { message: 'Mahsulot topilmadi' } } });
  });

  it('tarifdan katta summa — 400 satr xabar (katalog), qisman rejim qoidasi', async () => {
    await expect(saveLevel({ kind: 'CATEGORY', id: '13', body: { visibleCenter: 41_000, comment: 'Tarif kelishuvi' } }))
      .rejects.toMatchObject({ response: { status: 400, data: { errorCode: 'VALIDATION_ERROR', message: 'Ko‘rinadigan yetkazish (markazgacha) Elchi tarifidan (40000) oshmaydi' } } });
    await expect(saveLevel({ kind: 'CATEGORY', id: '13', body: { visibleAddress: 45_000, comment: 'Tarif kelishuvi' } }))
      .rejects.toMatchObject({ response: { status: 400, data: { message: 'Eshikkacha ko‘rinadigan summa markazgacha + eshik qo‘shimchasi bo‘lishi kerak: 50000' } } });
  });

  it('izoh bilan saqlanadi; auditda daraja, oldin/keyin va izoh (trim)', async () => {
    await saveLevel({ kind: 'CATEGORY', id: '13', body: { deliveryMode: 'SEPARATE', comment: '  Yetkazish shartnomasi ' } });
    expect(db.categoryPolicies['13']).toMatchObject({ deliveryMode: 'SEPARATE' });
    expect(db.policyAudit[0]).toMatchObject({
      action: 'pricing.policy.update', entityType: 'PricePolicy', entityId: '13',
      meta: { scope: 'CATEGORY', before: null, after: { scope: 'CATEGORY', scopeId: '13', deliveryMode: 'SEPARATE' }, comment: 'Yetkazish shartnomasi' },
    });

    signInAs('ADMIN');
    await saveLevel({ kind: 'PRODUCT', id: '502', body: { deliveryMode: 'FREE', comment: 'Aksiya' } });
    expect(db.policyAudit[0]).toMatchObject({ entityType: 'Product', entityId: '502', meta: { scope: 'PRODUCT', comment: 'Aksiya' } });
    // Kategoriyani ADMIN o'zgartira olmaydi.
    await expect(saveLevel({ kind: 'CATEGORY', id: '13', body: { deliveryMode: 'FREE', comment: 'Aksiya' } }))
      .rejects.toMatchObject({ response: { status: 403, data: { errorCode: 'FORBIDDEN', message: 'Bu amal uchun ruxsat yetarli emas' } } });
  });

  it('mahsulot qatlamini o‘qish endpointi yo‘q (404) — `null`, ekran audit jurnalidan oladi', async () => {
    await expect(getProductLayer('502')).resolves.toBeNull();
  });
});
