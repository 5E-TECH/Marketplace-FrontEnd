import { describe, expect, it } from 'vitest';
import type { LiveCall, LiveCallsView, MonitorSession } from '../model/liveCallTypes';
import {
  activeSession, clockText, liveCounts, longestCall, matchesLiveFilter, monitorBlock, parseLiveFilter, sessionCall, sortLive, talkSeconds,
} from './liveCallRules';

const NOW = Date.parse('2026-12-23T09:37:00.000Z');
const ago = (seconds: number) => new Date(NOW - seconds * 1000).toISOString();

function call(id: string, patch: Partial<LiveCall> = {}): LiveCall {
  return {
    id, leadId: `L-${id}`, operatorId: `U-${id}`, operatorName: 'Shohruh M.', customerName: 'Gavhar', customerPhoneMasked: '****4567',
    productName: 'Oshxona tarozisi', channel: 'OFFICE', status: 'CONNECTED', requestedAt: ago(200), answeredAt: ago(185), monitor: null, ...patch,
  };
}

const session = (patch: Partial<MonitorSession> = {}): MonitorSession => ({
  id: '6001', callId: '9001', mode: 'LISTEN', state: 'ACTIVE', startedAt: ago(30), connectedAt: ago(28), endedAt: null, endReason: null, ...patch,
});

const view = (patch: Partial<LiveCallsView> = {}): LiveCallsView => ({
  source: 'server', items: [], monitor: { enabled: true, reason: null, phone: { kind: 'EXTENSION', value: '1004' } }, session: null, ...patch,
});

describe('jonli qo‘ng‘iroqlar qoidalari (FE-67)', () => {
  it('filtr: suhbatda — mijoz javob bergan, ulanmoqda — qolgani; noma’lum filtr — hammasi', () => {
    const talking = call('1');
    const ringing = call('2', { status: 'RINGING_CUSTOMER', answeredAt: null });
    expect(matchesLiveFilter(talking, 'talking')).toBe(true);
    expect(matchesLiveFilter(ringing, 'talking')).toBe(false);
    expect(matchesLiveFilter(ringing, 'ringing')).toBe(true);
    expect(matchesLiveFilter(ringing, 'all')).toBe(true);
    expect(parseLiveFilter('ringing')).toBe('ringing');
    expect(parseLiveFilter('busy')).toBe('all');
    expect(parseLiveFilter(null)).toBe('all');
  });

  it('sonlar, tartib va eng uzun suhbat: avval suhbatdagilar (eng uzuni tepada), keyin ulanayotganlar (eng eskisi tepada)', () => {
    const items = [
      call('3', { answeredAt: ago(44) }),
      call('4', { status: 'RINGING_OPERATOR', answeredAt: null, requestedAt: ago(3) }),
      call('1', { answeredAt: ago(185), monitor: { sessionId: '5001', supervisorId: 'U-0007', supervisorName: 'Nodira K.', mode: 'LISTEN', state: 'ACTIVE', since: ago(70) } }),
      call('5', { status: 'RINGING_CUSTOMER', answeredAt: null, requestedAt: ago(8) }),
    ];
    expect(liveCounts(items)).toEqual({ all: 4, talking: 2, ringing: 2, monitored: 1 });
    expect(sortLive(items).map((item) => item.id)).toEqual(['1', '3', '5', '4']);
    expect(longestCall(items)?.id).toBe('1');
    expect(longestCall([items[1]])).toBeNull();
  });

  it('suhbat vaqti: javob berilgandan; «03:05», soatdan oshsa «1:03:05»; javobsiz — null', () => {
    expect(talkSeconds(call('1'), NOW)).toBe(185);
    expect(talkSeconds(call('1', { answeredAt: null }), NOW)).toBeNull();
    expect(talkSeconds(call('1', { answeredAt: new Date(NOW + 5_000).toISOString() }), NOW)).toBe(0);
    expect(clockText(185)).toBe('03:05');
    expect(clockText(3785)).toBe('1:03:05');
    expect(clockText(-4)).toBe('00:00');
  });

  it('tugmalar sababi: server yo‘q → telefoniya → javobsiz → band → boshqa seans; o‘z suhbati — boshqaruv', () => {
    const free = call('9001');
    const nodira = { sessionId: '5001', supervisorId: 'U-0007', supervisorName: 'Nodira K.', mode: 'LISTEN', state: 'ACTIVE', since: ago(70) } as const;
    const busy = call('9002', { monitor: nodira });
    const ringing = call('9003', { status: 'RINGING_CUSTOMER', answeredAt: null });
    const self = 'U-0004';
    expect(monitorBlock(free, view(), self)).toBeNull();
    expect(monitorBlock(free, view({ source: 'calls', monitor: null }), self)).toBe('missing');
    expect(monitorBlock(free, view({ monitor: { enabled: false, reason: 'PHONE_MISSING', phone: null } }), self)).toBe('PHONE_MISSING');
    expect(monitorBlock(free, view({ monitor: { enabled: false, reason: null, phone: null } }), self)).toBe('TELEPHONY_NOT_CONFIGURED');
    expect(monitorBlock(ringing, view(), self)).toBe('notConnected');
    expect(monitorBlock(busy, view(), self)).toBe('busy');
    // O'zi kuzatayotgan suhbat (server `monitor` da o'zi) band emas.
    expect(monitorBlock(call('9002', { monitor: { ...nodira, supervisorId: self } }), view(), self)).toBeNull();
    expect(monitorBlock(free, view({ session: session({ callId: '9001' }) }), self)).toBe('own');
    expect(monitorBlock(call('9004'), view({ session: session({ callId: '9001' }) }), self)).toBe('otherSession');
    // Tugagan seans endi to'smaydi.
    expect(monitorBlock(call('9004'), view({ session: session({ callId: '9001', state: 'ENDED', endReason: 'STOPPED' }) }), self)).toBeNull();
  });

  it('seans: tugagani faol emas; seans suhbati ro‘yxatdan, tugagan bo‘lsa — null', () => {
    expect(activeSession(session())).not.toBeNull();
    expect(activeSession(session({ state: 'CONNECTING' }))?.state).toBe('CONNECTING');
    expect(activeSession(session({ state: 'ENDED' }))).toBeNull();
    expect(activeSession(null)).toBeNull();
    expect(sessionCall([call('9001')], session())?.id).toBe('9001');
    expect(sessionCall([call('9002')], session())).toBeNull();
    expect(sessionCall([call('9001')], null)).toBeNull();
  });
});
