import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { server } from '../../../mocks/node';
import { API } from '../../../mocks/utils';
import { getAdminProducts } from './adminProductsApi';

const item = (id: string, extra: Record<string, unknown> = {}) => ({
  id, name: `Mahsulot ${id}`, status: 'ACTIVE', shopId: '1', isBlocked: false, cpaEnabled: true, approvedPrice: 262_000, images: [],
  createdAt: '2026-12-02T10:00:00.000Z', updatedAt: '2026-12-02T10:00:00.000Z', stock: null, results: null, listPrice: null, ...extra,
});

describe('getAdminProducts — servis javob bermaganda (backend PR 169 `unavailable`)', () => {
  afterEach(() => server.resetHandlers());

  it('`unavailable` har qatorga o‘tadi; noma’lum qiymat tashlanadi; bo‘sh bo‘lsa maydon yo‘q', async () => {
    server.use(http.get(`${API}/admin/products`, () => HttpResponse.json({ statusCode: 200, data: { items: [item('1'), item('2')], total: 2, page: 1, limit: 100, totalPages: 1, unavailable: ['stock', 'nimadir'] } })));
    const page = await getAdminProducts({ tab: 'ALL', search: '', page: 1, limit: 100 });
    expect(page.items.map((product) => product.unavailable)).toEqual([['stock'], ['stock']]);

    server.use(http.get(`${API}/admin/products`, () => HttpResponse.json({ statusCode: 200, data: { items: [item('1', { stock: { available: 17, onHand: 18, reserved: 1, incoming: 0 } })], total: 1, page: 1, limit: 100, totalPages: 1, unavailable: [] } })));
    const fine = await getAdminProducts({ tab: 'ALL', search: '', page: 1, limit: 100 });
    expect(fine.items[0].unavailable).toBeUndefined();
    expect(fine.items[0].stock?.available).toBe(17);
  });
});
