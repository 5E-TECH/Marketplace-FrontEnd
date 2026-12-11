import { http } from 'msw';
import { describe, expect, it } from 'vitest';
import { mockTokenFor, mockUserByRole } from '../../../mocks/fixtures/users';
import { server } from '../../../mocks/node';
import { API, ok } from '../../../mocks/utils';
import { httpClient } from '../../../shared/api/httpClient';
import type { RedList } from '../../supervisor/model/supervisorTypes';
import { getLiveSummary } from '../api/liveApi';
import { nowView } from './nowView';

/** FE-22 «Hozir» bloki: faqat queue-summary va red-list jamlanmalari (lid ro'yxati so'ralmaydi). */
const operator = (id: string, state: string, activeBookings: number, scheduledCalls: number) => ({
  operatorId: id, name: id, state, activeBookings, maxBookings: 2, scheduledCalls, activity: null,
});

describe('nowView', () => {
  it('navbat, bron, operator holatlari va qizil ro‘yxat', async () => {
    httpClient.defaults.headers.common.Authorization = `Bearer ${mockTokenFor(mockUserByRole('ADMIN'))}`;
    server.use(http.get(`${API}/operator/queue-summary`, () => ok({
      newLeads: 8, dueCallbacks: 6, booked: 3,
      operators: [operator('U-1', 'ONLINE', 2, 4), operator('U-2', 'ONLINE', 0, 1), operator('U-3', 'BREAK', 1, 0), operator('U-4', 'OFFLINE', 0, 2)],
    })));
    const live = await getLiveSummary();
    expect(live.scheduledToday).toBe(7);
    expect(live.scheduledIsToday).toBe(false);

    const red = {
      newWaiting: 2, callbackOverdue: 1,
      items: [
        { leadId: '1277', reason: 'NEW_WAITING', waitingMinutes: 39, queuePosition: 14 },
        { leadId: '1280', reason: 'NEW_WAITING', waitingMinutes: 21, queuePosition: 15 },
        { leadId: '1201', reason: 'CALLBACK_OVERDUE', waitingMinutes: 90, queuePosition: null },
      ],
    } as unknown as RedList;
    expect(nowView(live, red)).toEqual({
      queue: 14, callbacks: 6, fresh: 8, booked: 3, bookedOperators: 2, scheduledToday: 7,
      online: 2, paused: 1, offline: 1, accounts: 4, free: 1,
      red: { total: 3, fresh: 2, overdue: 1 },
      oldest: { lead: 'L-1277', minutes: 39, position: 14 },
    });
    expect(nowView(live, undefined).red).toBeNull();
    delete httpClient.defaults.headers.common.Authorization;
  });

  it('taklif `scheduledToday` kelsa — shu son', async () => {
    httpClient.defaults.headers.common.Authorization = `Bearer ${mockTokenFor(mockUserByRole('SUPERVISOR'))}`;
    server.use(http.get(`${API}/operator/queue-summary`, () => ok({ newLeads: 0, dueCallbacks: 0, booked: 0, scheduledToday: 12, operators: [operator('U-1', 'ONLINE', 0, 30)] })));
    const live = await getLiveSummary();
    expect(live).toMatchObject({ scheduledToday: 12, scheduledIsToday: true });
    delete httpClient.defaults.headers.common.Authorization;
  });
});
