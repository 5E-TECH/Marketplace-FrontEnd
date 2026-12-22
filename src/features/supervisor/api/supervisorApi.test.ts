import axios from 'axios';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../../../mocks/db';
import { mockTokenFor, mockUserByRole } from '../../../mocks/fixtures/users';
import { addMockSupervisorQueueLead, setMockSupervisorOperatorState } from '../../../mocks/handlers/supervisor';
import { server } from '../../../mocks/node';
import { httpClient } from '../../../shared/api/httpClient';
import { tashkentDate } from '../../../shared/lib/tashkentTime';
import { splitQueue } from '../lib/queueView';
import { setCallDispute } from '../../adminRecordings/api/adminRecordingsApi';
import { getCalls, getQueueLeads, getQueueOperators, getRedList, resetSupervisorApiMemory, setOperatorState } from './supervisorApi';

/** FE-11: navbat, qizil ro'yxat, operatorlar va qo'ng'iroqlar — mock (dizayn lahzasi 14:37) orqali. */
const as = (role: string) => {
  httpClient.defaults.headers.common.Authorization = `Bearer ${mockTokenFor(mockUserByRole(role as never))}`;
};
const statusOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    return axios.isAxiosError(error) ? error.response?.status : 'not-axios';
  }
  return 'ok';
};

afterEach(() => {
  delete httpClient.defaults.headers.common.Authorization;
  resetSupervisorApiMemory();
});

describe('navbat', () => {
  it('taklif ro‘yxati: navbatda 14 (6 qayta qo‘ng‘iroq, 8 yangi), bronda 9, rejalashtirilgan 18; oxirgi urinish bilan', async () => {
    as('SUPERVISOR');
    const { items, fallback } = await getQueueLeads();
    expect(fallback).toBe(false);
    const view = splitQueue(items);
    expect(view.queue.map((lead) => lead.id).slice(0, 7)).toEqual(['L-1255', 'L-1253', 'L-1259', 'L-1271', 'L-1275', 'L-1280', 'L-1288']);
    expect(view.queue.at(-1)?.id).toBe('L-1277');
    expect(view.queue.filter((lead) => lead.status === 'CALLBACK')).toHaveLength(6);
    expect(view.booked).toHaveLength(9);
    expect(view.booked[0].id).toBe('L-1256');
    expect(view.scheduled).toHaveLength(18);
    expect(view.queue[3].lastAttempt).toMatchObject({ outcome: 'BUSY', operatorName: 'Umida S.' });
  });

  it('qizil ro‘yxat: navbat hajmi 14, 3 yangi lid 10 daqiqadan oshdi, 4 qo‘ng‘iroq vaqti o‘tgan; TC1 — 15', async () => {
    as('SUPERVISOR');
    const red = await getRedList();
    expect(red).toMatchObject({ queueSize: 14, newWaiting: 3, callbackOverdue: 4 });
    expect(red.items.filter((item) => item.reason === 'NEW_WAITING').map((item) => item.leadId)).toEqual(['L-1277', 'L-1278', 'L-1282']);
    addMockSupervisorQueueLead();
    expect((await getRedList()).queueSize).toBe(15);
  });

  it('taklif endpointi yo‘q (404) — `/admin/leads` dan yig‘iladi, keyingi so‘rovda taklif qayta so‘ralmaydi', async () => {
    as('SUPERVISOR');
    let asked = 0;
    server.use(http.get('*/api/v1/supervisor/queue', () => {
      asked += 1;
      return HttpResponse.json({ statusCode: 404, message: 'Not Found', errorCode: 'NOT_FOUND' }, { status: 404 });
    }));
    const first = await getQueueLeads();
    expect(first.fallback).toBe(true);
    expect(first.items.length).toBeGreaterThan(0);
    expect(first.items.every((lead) => ['NEW', 'BOOKED', 'CALLBACK'].includes(lead.status))).toBe(true);
    await getQueueLeads();
    expect(asked).toBe(1);
  });
});

describe('operatorlar', () => {
  it('qisqa ism, holat qachondan; 12 operator; TC2 — tanaffusga chiqqan operator', async () => {
    as('SUPERVISOR');
    const operators = await getQueueOperators();
    expect(operators).toHaveLength(12);
    expect(operators.find((item) => item.operatorId === 'U-1058')?.name).toBe('Sanjar B.');
    setMockSupervisorOperatorState('U-1061', 'BREAK');
    const umida = (await getQueueOperators()).find((item) => item.operatorId === 'U-1061');
    expect(umida).toMatchObject({ state: 'BREAK', activity: null });
  });

  it('holatni o‘zgartirish (taklif): tanaffus yoki oflayn, sabab bilan', async () => {
    as('SUPERVISOR');
    await setOperatorState({ operatorId: 'U-1066', state: 'OFFLINE', reason: 'Smena tugadi' });
    expect((await getQueueOperators()).find((item) => item.operatorId === 'U-1066')?.state).toBe('OFFLINE');
  });
});

describe('qo‘ng‘iroq yozuvlari', () => {
  // Namuna qo'ng'iroqlari «hozirdan 4–330 daqiqa oldin»: Toshkent 00:00–05:30 da ular kechaga tushib, «bugun» bo'sh
  // qolardi. Soat — 16.12.2026, 12:00 Toshkent (faqat `Date`; taymerlar haqiqiy).
  const NOON = Date.parse('2026-12-16T12:00:00+05:00');
  const today = tashkentDate(NOON);
  beforeEach(() => {
    vi.useFakeTimers({ now: NOON, toFake: ['Date'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('Shohruh M. bugun: 41 ta, yangisi tepada, 1 tasi yozuvsiz; «Yozuvsiz» tabi — recording=MISSING', async () => {
    as('SUPERVISOR');
    const page = await getCalls({ tab: 'all', operatorId: 'U-1059', from: today, to: today, page: 1, limit: 10 });
    expect(page).toMatchObject({ total: 41, missingRecordings: 1, disputed: 0, dropped: [] });
    expect(page.items.map((call) => call.leadId).slice(0, 3)).toEqual(['L-1249', 'L-1247', 'L-1276']);
    expect(page.items[0]).toMatchObject({ status: 'CONNECTED', recording: 'LIVE' });
    const missing = await getCalls({ tab: 'missing', operatorId: 'U-1059', from: today, to: today, page: 1, limit: 10 });
    expect(missing.items.map((call) => call.leadId)).toEqual(['L-1264']);
  });

  it('TC4: nazoratchi yozuvni yuklab ololmaydi (403), tinglash — audit jurnalida (TC3)', async () => {
    as('SUPERVISOR');
    const page = await getCalls({ tab: 'all', operatorId: 'U-1059', from: today, to: today, page: 1, limit: 10 });
    const call = page.items.find((item) => item.leadId === 'L-1276');
    expect(call?.recording).toBe('READY');
    const id = String(call?.id);
    expect(await statusOf(httpClient.post(`/calls/${id}/recording-link`, { mode: 'DOWNLOAD' }))).toBe(403);
    expect(await statusOf(httpClient.post(`/calls/${id}/recording-link`, { mode: 'LISTEN' }))).toBe('ok');
    expect(db.userAudit.slice(0, 2).map((entry) => entry.action)).toEqual(['call.recording.listen', 'call.recording.denied']);
  });

  it('nizo belgisi (BE-52): nazoratchiga 403, admin qo‘yadi — «Nizoli» tabida (taklif filtr); backend `disputed` ni bilmasa — tab bo‘sh', async () => {
    as('SUPERVISOR');
    const page = await getCalls({ tab: 'all', operatorId: 'U-1059', from: today, to: today, page: 1, limit: 10 });
    const call = page.items.find((item) => item.leadId === 'L-1276');
    expect(call?.retention).toMatchObject({ dispute: null, copy: null });
    expect(await statusOf(setCallDispute({ callId: String(call?.id), note: 'Mijoz narxni boshqacha eshitgan' }))).toBe(403);
    as('ADMIN');
    const retention = await setCallDispute({ callId: String(call?.id), note: 'Mijoz narxni boshqacha eshitgan' });
    expect(retention.dispute).toMatchObject({ reason: 'ADMIN', note: 'Mijoz narxni boshqacha eshitgan' });
    // Muddat — belgilangan paytdan 1 yil (UTC yil +1), o'z nusxasi navbatda.
    expect(retention.keepUntil).toBe(retention.dispute?.until);
    expect(new Date(String(retention.dispute?.until)).getUTCFullYear() - new Date(String(retention.dispute?.at)).getUTCFullYear()).toBe(1);
    expect(retention.copy).toBe('PENDING');
    as('SUPERVISOR');
    // Pilot boshidan: bugungi L-1276 va oldingi kunlardagi 2 ta nizoli yozuv (yangisi tepada).
    const tab = await getCalls({ tab: 'disputed', page: 1, limit: 10 });
    expect(tab.items.map((item) => item.leadId)).toEqual(['L-1276', 'L-1118', 'L-1092']);
    expect(tab.disputed).toBe(3);

    server.use(http.get('*/api/v1/calls', ({ request }) => {
      if (!new URL(request.url).searchParams.has('disputed')) return undefined;
      const error = 'property disputed should not exist';
      return HttpResponse.json({ statusCode: 400, message: [error], errorCode: 'VALIDATION_ERROR', details: [{ field: 'disputed', error }] }, { status: 400 });
    }));
    expect(await getCalls({ tab: 'disputed', page: 1, limit: 10 })).toMatchObject({ items: [], total: 0, dropped: ['disputed'] });
  });

  it('qidiruv va natija (taklif): backend rad etsa — ro‘yxat filtrsiz ko‘rsatilmaydi, bo‘sh va `dropped` bilan', async () => {
    as('SUPERVISOR');
    server.use(http.get('*/api/v1/calls', ({ request }) => {
      const params = new URL(request.url).searchParams;
      const field = ['search', 'result'].find((name) => params.has(name));
      if (!field) return undefined;
      const error = `property ${field} should not exist`;
      return HttpResponse.json({ statusCode: 400, message: [error], errorCode: 'VALIDATION_ERROR', details: [{ field, error }] }, { status: 400 });
    }));
    expect(await getCalls({ tab: 'all', search: 'Yo‘q odam', page: 1, limit: 10 })).toMatchObject({ items: [], total: 0, dropped: ['search'] });
    expect(await getCalls({ tab: 'all', result: 'CONFIRMED', page: 1, limit: 10 })).toMatchObject({ items: [], total: 0, dropped: ['result'] });
    const plain = await getCalls({ tab: 'all', page: 1, limit: 10 });
    expect(plain.dropped).toEqual([]);
    expect(plain.items.length).toBeGreaterThan(0);
  });
});
