import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { describe, expect, it } from 'vitest';
import type { CallRecord } from '../../../features/supervisor/model/supervisorTypes';
import { callViewOf, disputedKeptUntil, missedReasonOf } from './callView';
import { failedBeforeLink } from './playback';
import { callsQueryOf, parseRecordingsParams, periodRange, recordingsSearch } from './recordingsParams';
import { channelPeaks, normalizePeaks } from './waveform';

const NOW = Date.parse('2027-01-14T09:37:00Z');
/** BE-52: yozuv kelgan (suhbat tugagan) paytdan 90 kun. */
const KEEP = '2027-04-14T08:54:36.000Z';
const call = (patch: Partial<CallRecord> = {}): CallRecord => ({
  id: '9003',
  leadId: '1276',
  operatorId: 'U-1059',
  operatorName: 'Shohruh M.',
  customerName: 'Rustam',
  channel: 'OFFICE',
  status: 'ENDED',
  requestedAt: '2027-01-14T08:51:00Z',
  answeredAt: '2027-01-14T08:51:12Z',
  endedAt: '2027-01-14T08:54:36Z',
  durationSeconds: 204,
  endReason: 'ANSWERED',
  suggestedOutcome: null,
  recording: 'READY',
  attemptId: '7003',
  retention: { keepUntil: KEEP, dispute: null, copy: null },
  outcome: 'CONFIRMED',
  ...patch,
});

describe('yozuvlar URL holati', () => {
  it('sukut: Hammasi, Bugun, 1-sahifa — URL ga yozilmaydi', () => {
    const params = parseRecordingsParams(new URLSearchParams('tab=xato&page=0&period=yil'));
    expect(params).toMatchObject({ tab: 'all', period: 'today', page: 1, operatorId: null, result: null, callId: null, download: false, player: false });
    expect(recordingsSearch(params).toString()).toBe('');
    // Yuklab olish belgisi faqat qo'ng'iroq bilan.
    expect(parseRecordingsParams(new URLSearchParams('download=1')).download).toBe(false);
  });

  it('filtrlar va tanlangan qo‘ng‘iroq saqlanadi', () => {
    const search = 'tab=missing&operator=U-1059&period=week&result=CONFIRMED&q=L-12&page=2&call=9003&download=1&player=1';
    const params = parseRecordingsParams(new URLSearchParams(search));
    expect(recordingsSearch(params).toString()).toBe(search);
    // Qidiruvdagi lid raqami — backend `leadId` filtri («search» taklifi emas).
    expect(callsQueryOf(params, '2027-01-14')).toEqual({
      tab: 'missing', operatorId: 'U-1059', from: '2027-01-08', to: '2027-01-14', leadId: '12', result: 'CONFIRMED', page: 2, limit: 10,
    });
  });

  it('qidiruv: lid raqami → `leadId`, mijoz ismi → `search` (taklif)', () => {
    const query = (q: string) => callsQueryOf(parseRecordingsParams(new URLSearchParams({ q })), '2027-01-14');
    expect(query('1276')).toMatchObject({ leadId: '1276', search: undefined });
    expect(query('l-1276')).toMatchObject({ leadId: '1276', search: undefined });
    expect(query('Rustam')).toMatchObject({ leadId: undefined, search: 'Rustam' });
  });

  it('davr — Toshkent kunlari', () => {
    expect(periodRange('yesterday', '2027-01-01')).toEqual({ from: '2026-12-31', to: '2026-12-31' });
    expect(periodRange('month', '2027-01-14')).toEqual({ from: '2026-12-16', to: '2027-01-14' });
    expect(periodRange('all', '2027-01-14')).toEqual({});
  });
});

describe('qo‘ng‘iroq ko‘rinishi', () => {
  it('tayyor yozuv: natija, davomiylik; muddat — server `retention.keepUntil` (kunlari suhbat tugaganidan)', () => {
    const view = callViewOf(call(), NOW);
    expect(view).toMatchObject({ title: 'L-1276 · Rustam', state: 'READY', result: 'CONFIRMED', seconds: 204 });
    expect(view.keptUntil).toBe(Date.parse(KEEP));
    expect(view).toMatchObject({ disputed: false, keptByDispute: false, keepDays: 90 });
    // Eski backend `retention` bermasa — muddat ko'rsatilmaydi (taxmin qilinmaydi).
    expect(callViewOf(call({ retention: undefined }), NOW)).toMatchObject({ keptUntil: null, disputed: false, keepDays: null });
  });

  it('jonli suhbat — hozirgacha o‘tgan vaqt; muddat tugagani — faqat serverdan (`EXPIRED`), nizoli — 1 yil', () => {
    expect(callViewOf(call({ recording: 'LIVE', answeredAt: '2027-01-14T09:33:55Z', durationSeconds: null, outcome: null }), NOW)).toMatchObject({ state: 'LIVE', seconds: 185, result: null });
    const late = Date.parse('2027-04-15T09:00:00Z');
    // Mijoz soati muddatdan o'tgan, lekin server hali READY — o'zicha «o'chirilgan» demaydi.
    expect(callViewOf(call(), late).state).toBe('READY');
    expect(callViewOf(call({ recording: 'EXPIRED' }), late).state).toBe('EXPIRED');
    const dispute = { reason: 'ADMIN' as const, note: 'Mijoz e’tirozi — narx', at: '2027-01-14T09:00:00.000Z', until: '2028-01-14T09:00:00.000Z' };
    const disputed = callViewOf(call({ retention: { keepUntil: dispute.until, dispute, copy: 'PENDING' } }), late);
    expect(disputed).toMatchObject({ state: 'READY', disputed: true, keptByDispute: true, keepDays: null, keptUntil: Date.parse(dispute.until) });
    // Belgilansa: hozirdan 1 UTC yil (oddiy muddat kechroq bo'lsa — u).
    expect(disputedKeptUntil(callViewOf(call(), NOW), NOW)).toBe(Date.parse('2028-01-14T09:37:00Z'));
  });

  it('suhbat bo‘lmagan qo‘ng‘iroq sababi', () => {
    expect(callViewOf(call({ recording: 'NONE', outcome: 'NO_ANSWER', durationSeconds: null }), NOW).state).toBe('NO_TALK');
    expect(missedReasonOf(call({ endReason: 'BUSY' }))).toBe('BUSY');
    expect(missedReasonOf(call({ endReason: 'NO_ANSWER', outcome: 'PHONE_OFF' }))).toBe('UNREACHABLE');
    expect(missedReasonOf(call({ endReason: 'NO_ANSWER', outcome: 'NO_ANSWER' }))).toBe('NO_ANSWER');
  });
});

describe('to‘lqin', () => {
  it('har bo‘lakdagi eng baland namuna, ikki kanal bitta shkalada', () => {
    const peaks = channelPeaks(new Float32Array([0.1, -0.5, 0.2, 0.25]), 2);
    expect(peaks).toEqual([0.5, 0.25]);
    expect(normalizePeaks([peaks, [0.05, 0]])).toEqual([[1, 0.5], [0.1, 0]]);
    expect(channelPeaks(new Float32Array(), 3)).toEqual([0, 0, 0]);
  });
});

describe('failedBeforeLink', () => {
  const axiosError = (url: string) => new AxiosError('xato', 'ERR_BAD_RESPONSE', { url } as InternalAxiosRequestConfig);

  it('havola so‘rovi xato — audit yozilmagan; fayl yoki boshqa xato — havola berilgan', () => {
    expect(failedBeforeLink(axiosError('/calls/9011/recording-link'))).toBe(true);
    expect(failedBeforeLink(axiosError('/call-recordings/abc.def'))).toBe(false);
    expect(failedBeforeLink(new Error('Fayl bo‘sh qaytdi'))).toBe(false);
  });
});
