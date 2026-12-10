import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { findMockUserById, mockTokenFor, mockUserByRole } from '../../../mocks/fixtures/users';
import { server } from '../../../mocks/node';
import { httpClient } from '../../../shared/api/httpClient';
import { createApiKey, getApiKeys, getDeliveryDetail, getJournal, parseJournalRow, revokeApiKey } from './integrationsApi';

const asFirstSeller = () => {
  httpClient.defaults.headers.common.Authorization = `Bearer ${mockTokenFor(mockUserByRole('AFFILIATE'))}`;
};
const asSecondSeller = () => {
  const user = findMockUserById('U-0010');
  if (!user) throw new Error('U-0010 yo‘q');
  httpClient.defaults.headers.common.Authorization = `Bearer ${mockTokenFor(user)}`;
};

describe('integrations API + MSW (FE-28)', () => {
  afterEach(() => {
    delete httpClient.defaults.headers.common.Authorization;
  });

  it('jurnal qatori: majburiy maydonsiz — tushunarli xato; CAPI maydonlari postbackda null', () => {
    expect(() => parseJournalRow('postback', { id: '1', event: 'lead', status: 'DONE', createdAt: '2027-01-14T09:00:00.000Z' })).toThrow('Server javobi kutilgan formatda emas');
    expect(parseJournalRow('postback', {
      id: 501, leadId: 7001, streamCode: 'k7m2qa', event: 'confirmed', status: 'SENT', attempts: 1, responseCode: 200,
      deliveredAt: '2027-01-14T09:40:00.000Z', nextAttemptAt: null, createdAt: '2027-01-14T09:39:58.000Z',
    })).toEqual({
      kind: 'postback', id: '501', leadId: '7001', streamCode: 'k7m2qa', event: 'confirmed', status: 'SENT', attempts: 1, responseCode: 200,
      deliveredAt: '2027-01-14T09:40:00.000Z', nextAttemptAt: null, createdAt: '2027-01-14T09:39:58.000Z', lastError: null, value: null,
    });
  });

  it('sotuvchi faqat o‘z sahifalarining jurnalini ko‘radi; boshqa sotuvchining sahifasi — bo‘sh (karta TC6)', async () => {
    asFirstSeller();
    const mine = await getJournal({ kind: 'postback', page: 1, limit: 50, period: 'all' });
    expect(mine.items.length).toBeGreaterThan(0);
    expect(new Set(mine.items.map((row) => row.streamCode))).toEqual(new Set(['k7m2qa', 'p3v9tx']));
    const foreign = await getJournal({ kind: 'postback', page: 1, limit: 50, period: 'all', streamId: '3391' });
    expect(foreign.items).toEqual([]);

    asSecondSeller();
    const theirs = await getJournal({ kind: 'postback', page: 1, limit: 50, period: 'all' });
    expect(new Set(theirs.items.map((row) => row.streamCode))).toEqual(new Set(['s4n8yd']));
  });

  it('filtrlar va sanoq (taklif §5): holat «Xato» va summary', async () => {
    asFirstSeller();
    const failed = await getJournal({ kind: 'postback', page: 1, limit: 10, period: 'all', status: 'FAILED' });
    expect(failed.items.every((row) => row.status === 'FAILED' && row.attempts > 0)).toBe(true);
    expect(failed.summary).not.toBeNull();
    expect(failed.dropped).toEqual([]);
  });

  it('backend filtrni bilmasa (400, details[].field) — filtrsiz qayta so‘raladi va tashlangani aytiladi', async () => {
    asFirstSeller();
    const sent: string[] = [];
    server.use(http.get('*/api/v1/affiliate/capi-deliveries', ({ request }) => {
      const url = new URL(request.url);
      sent.push(url.search);
      if (url.searchParams.has('event') || url.searchParams.has('from')) {
        return HttpResponse.json({ statusCode: 400, message: ['property event should not exist', 'property from should not exist'], errorCode: 'VALIDATION_ERROR', details: [{ field: 'event', error: 'property event should not exist' }, { field: 'from', error: 'property from should not exist' }] }, { status: 400 });
      }
      return HttpResponse.json({ statusCode: 200, message: 'OK', data: { items: [], total: 0, page: 1, limit: 10, totalPages: 1 } });
    }));
    const page = await getJournal({ kind: 'capi', page: 1, limit: 10, period: '7d', event: 'LEAD' });
    expect(page.dropped.sort()).toEqual(['event', 'from', 'to']);
    expect(page.summary).toBeNull();
    expect(sent).toHaveLength(2);
    expect(sent[1]).toBe('?page=1&limit=10');
  });

  it('qator tafsiloti (taklif §2): o‘zinikida urinishlar va imzo sarlavhalari, boshqasida 404', async () => {
    asFirstSeller();
    const detail = await getDeliveryDetail('postback', '5596');
    expect(detail.attempts).toHaveLength(5);
    expect(detail.request?.headers['User-Agent']).toBe('Elchi-Postback/1.0');
    expect(detail.request?.headers['X-Elchi-Signature']).toMatch(/^sha256=[0-9a-f]+$/);
    await expect(getDeliveryDetail('postback', '5586')).rejects.toMatchObject({ response: { status: 404 } });
  });

  it('API kalit: to‘liq kalit faqat yaratilganda; ro‘yxatda — yo‘q; bekor qilingani qoladi', async () => {
    asFirstSeller();
    const created = await createApiKey('Asosiy landing 2');
    expect(created.key).toMatch(/^elk_[A-Za-z0-9]{32}$/);
    expect(created.name).toBe('Asosiy landing 2');
    const list = await getApiKeys();
    expect(list[0]).toMatchObject({ id: created.id, prefix: created.key.slice(0, 8), last4: created.key.slice(-4) });
    expect(JSON.stringify(list)).not.toContain(created.key);
    const revoked = await revokeApiKey(created.id);
    expect(revoked.revokedAt).not.toBeNull();
    expect((await getApiKeys()).find((key) => key.id === created.id)?.revokedAt).toBe(revoked.revokedAt);
    // Boshqa sotuvchining kaliti — 404.
    await expect(revokeApiKey('45')).rejects.toMatchObject({ response: { status: 404 } });
  });
});
