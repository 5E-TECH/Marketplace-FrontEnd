import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetMockDb } from '../../../mocks/db';
import { mockTokenFor, mockUserByRole } from '../../../mocks/fixtures/users';
import { server } from '../../../mocks/node';
import { API } from '../../../mocks/utils';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { httpClient } from '../../../shared/api/httpClient';
import { emptyProductForm, productBody } from '../model/productForm';
import { createAdminProduct, createProductBody, updateAdminProduct, uploadProductMedia } from './adminProductsApi';

/**
 * FE-25 QA 12-16: yangi mahsulot rasmi (`POST /admin/products/media`) va yaratish/tahrir tanasi — mock backenddagidek
 * (video — 400 `FILE_TYPE_INVALID`, DTO da yo'q maydon — 400), frontend bitta so'rov yuboradi, qayta so'rovsiz.
 */
const values = {
  ...emptyProductForm('7'),
  name: 'Simsiz kolonka', categoryId: '11', description: 'Bluetooth kolonka', weightKg: '0.8', lengthCm: '20', widthCm: '10', heightCm: '9.5', basePrice: '150000',
};

async function rejected(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error as { response?: { status?: number; data?: Record<string, unknown> } };
  }
  throw new Error('So‘rov rad etilishi kerak edi');
}

describe('FE-25 QA 12-16: yangi mahsulot — rasm yuklash va tana', () => {
  beforeEach(() => {
    resetMockDb();
    httpClient.defaults.headers.common.Authorization = `Bearer ${mockTokenFor(mockUserByRole('ADMIN'))}`;
  });
  afterEach(() => {
    delete httpClient.defaults.headers.common.Authorization;
    server.resetHandlers();
  });

  it('createProductBody: `videos` va `expiryTracked` yo‘q; `draft` faqat qoralamada', () => {
    const body = createProductBody({ wholesalerId: '7', body: productBody(values), images: ['https://cdn/1.jpg', 'https://cdn/2.jpg'], draft: false });
    expect(body).toMatchObject({ wholesalerId: '7', imageUrl: 'https://cdn/1.jpg', images: ['https://cdn/1.jpg', 'https://cdn/2.jpg'], weightGrams: 800 });
    expect(body).not.toHaveProperty('videos');
    expect(body).not.toHaveProperty('expiryTracked');
    expect(body).not.toHaveProperty('draft');
    expect(createProductBody({ wholesalerId: '7', body: productBody(values), images: ['https://cdn/1.jpg'], draft: true })).toMatchObject({ draft: true });
  });

  it('mock backenddagidek: video — 400 FILE_TYPE_INVALID (backend matni), boshqa tur — 400, katta — 413; rasm — 201', async () => {
    const video = await rejected(uploadProductMedia(new File([new Uint8Array(64)], 'quloqchin.mp4', { type: 'video/mp4' })));
    expect(video.response?.status).toBe(400);
    expect(video.response?.data).toMatchObject({ statusCode: 400, errorCode: 'FILE_TYPE_INVALID', message: 'Video mahsulot saqlangach «Kreativlar» bo‘limidan yuklanadi' });
    expect(getApiErrorMessage(video)).toBe('Video mahsulot saqlangach «Kreativlar» bo‘limidan yuklanadi');
    const pdf = await rejected(uploadProductMedia(new File([new Uint8Array(64)], 'hujjat.pdf', { type: 'application/pdf' })));
    expect(pdf.response?.data).toMatchObject({ errorCode: 'FILE_TYPE_INVALID', message: 'Faqat JPEG, PNG va WEBP rasm' });
    const big = await rejected(uploadProductMedia(new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'katta.jpg', { type: 'image/jpeg' })));
    expect(big.response).toMatchObject({ status: 413, data: { errorCode: 'FILE_TOO_LARGE' } });
    const image = await uploadProductMedia(new File([new Uint8Array(64)], 'kolonka.png', { type: 'image/png' }));
    expect(image).toMatchObject({ type: 'IMAGE' });
    expect(image.url).toMatch(/\.png$/);
  });

  it('yaratish: bitta POST, `expiryTracked`/`videos` yuborilmaydi; mock DTO da yo‘q maydonni 400 bilan rad etadi', async () => {
    const bodies: Record<string, unknown>[] = [];
    server.events.on('request:start', ({ request }) => {
      if (request.method === 'POST' && request.url.endsWith('/admin/products')) void request.clone().json().then((json: Record<string, unknown>) => bodies.push(json));
    });
    const created = await createAdminProduct({ wholesalerId: '7', body: productBody(values), images: ['https://cdn/1.jpg'], draft: false });
    expect(created.status).toBe('PENDING_REVIEW');
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).not.toHaveProperty('videos');
    expect(bodies[0]).not.toHaveProperty('expiryTracked');
    server.events.removeAllListeners();

    const extra = await rejected(httpClient.post('/admin/products', { ...createProductBody({ wholesalerId: '7', body: productBody(values), images: ['https://cdn/1.jpg'], draft: false }), videos: ['https://cdn/v.mp4'] }));
    expect(extra.response?.status).toBe(400);
    expect(extra.response?.data).toMatchObject({ details: [{ field: 'videos' }] });
    const expiry = await rejected(httpClient.patch(`/admin/products/${created.id}`, { expiryTracked: true }));
    expect(expiry.response?.data).toMatchObject({ details: [{ field: 'expiryTracked' }] });
  });

  it('tahrir: rad etilsa qayta so‘rov yo‘q — xato o‘zi qaytadi', async () => {
    let calls = 0;
    server.use(http.patch(`${API}/admin/products/:id`, () => {
      calls += 1;
      return HttpResponse.json({ statusCode: 400, errorCode: 'VALIDATION_ERROR', message: 'property foo should not exist', details: [{ field: 'foo', error: 'property foo should not exist' }] }, { status: 400 });
    }));
    const error = await rejected(updateAdminProduct({ id: '501', changes: { lengthMm: 130 } }));
    expect(error.response?.status).toBe(400);
    expect(calls).toBe(1);
  });
});
