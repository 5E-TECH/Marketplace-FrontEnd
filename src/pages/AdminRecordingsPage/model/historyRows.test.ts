import { describe, expect, it } from 'vitest';
import type { CallAuditEntry } from '../../../features/adminRecordings/api/adminRecordingsApi';
import type { CallRecord } from '../../../features/supervisor/model/supervisorTypes';
import { translations, type TranslationKey } from '../../../shared/i18n/translations';
import { callViewOf } from '../../SupervisorRecordingsPage/model/callView';
import { historyRowsOf } from './historyRows';

const t = (key: TranslationKey, params?: Record<string, string | number>) => Object.entries(params ?? {})
  .reduce((text, [name, value]) => text.replaceAll(`{${name}}`, String(value)), translations.uz[key]);

const NOW = Date.parse('2027-01-14T14:37:00+05:00');
const call: CallRecord = {
  id: '9011', leadId: 'L-1276', operatorId: 'U-1059', operatorName: 'Shohruh M.', customerName: 'Rustam', channel: 'OFFICE', status: 'ENDED',
  requestedAt: '2027-01-14T08:51:00.000Z', answeredAt: '2027-01-14T08:51:12.000Z', endedAt: '2027-01-14T08:54:36.000Z', durationSeconds: 204,
  endReason: 'ANSWERED', suggestedOutcome: null, recording: 'READY', attemptId: '7011',
  retention: { keepUntil: null, dispute: null, copy: null },
};
const entry = (id: string, at: string, action: string, actorId: string | null, actorName: string | null, role: string | null, reason: string | null = null, mode: string | null = null, note: string | null = null): CallAuditEntry => ({ id, at, action, actorId, actorName, role, reason, note, mode });

describe('admin «Yozuv tarixi»', () => {
  const view = callViewOf(call, NOW);
  const entries = [
    entry('3', '2027-01-14T09:37:20.000Z', 'call.recording.play', 'U-0007', 'Nodira Karimova', null),
    entry('2', '2027-01-14T09:37:10.000Z', 'call.recording.listen', 'U-0007', 'Nodira Karimova', 'ADMIN'),
    entry('1', '2027-01-14T09:37:00.000Z', 'call.recording.listen', 'U-0004', 'Rustam Qodirov', 'SUPERVISOR'),
  ];

  it('boshida — yozuv saqlangani (tizim), keyin eskisi tepada; havola va ijro — bitta qator', () => {
    const rows = historyRowsOf(t, view, entries, 'U-0007', false);
    expect(rows.map((row) => row.title)).toEqual(['Yozuv saqlandi — ikki kanal, 03:24, shifrlangan', 'Tingladi', 'Tingladi']);
    expect(rows.map((row) => row.sub)).toEqual(['Tizim', 'Rustam Q. · Nazoratchi', 'Nodira K. · Admin (siz)']);
  });

  it('admin hozir tinglayotgan bo‘lsa — «Tinglamoqda»; yuklab olish sababi bilan', () => {
    const rows = historyRowsOf(t, view, [...entries, entry('4', '2027-01-14T09:40:00.000Z', 'call.recording.download', 'U-0007', 'Nodira Karimova', 'ADMIN', 'Elchi bilan nizo')], 'U-0007', true);
    expect(rows[2]).toMatchObject({ title: 'Tinglamoqda' });
    expect(rows[3]).toMatchObject({ title: 'Yuklab oldi', sub: 'Nodira K. · Admin (siz) · «Elchi bilan nizo»' });
  });

  it('yuklab olingan fayl so‘rovi (`play`, mode DOWNLOAD) — «Tingladi» emas, faqat «Yuklab oldi» (real backend shunday yozadi)', () => {
    const rows = historyRowsOf(t, view, [
      entry('6', '2027-01-15T09:00:01.000Z', 'call.recording.play', 'U-0007', 'Nodira Karimova', null, null, 'DOWNLOAD'),
      entry('5', '2027-01-15T09:00:00.000Z', 'call.recording.download', 'U-0007', 'Nodira Karimova', 'ADMIN'),
      // Havoladan 10 daqiqa keyin qayta ijro (o'sha havola) — alohida tinglash.
      entry('7', '2027-01-15T09:30:00.000Z', 'call.recording.play', 'U-0004', 'Rustam Qodirov', null, null, 'LISTEN'),
    ], 'U-0007', false);
    expect(rows.map((row) => row.title)).toEqual(['Yozuv saqlandi — ikki kanal, 03:24, shifrlangan', 'Yuklab oldi', 'Tingladi']);
  });

  it('BE-52: admin nizo belgisi (izoh bilan) va olinishi, tizim belgisi manbasi bilan, muddat tugashi', () => {
    const rows = historyRowsOf(t, view, [
      entry('10', '2027-01-14T10:00:00.000Z', 'call.recording.dispute.set', 'U-0007', 'Nodira Karimova', null, null, null, 'Mijoz e’tirozi — narx'),
      entry('11', '2027-01-14T10:05:00.000Z', 'call.recording.dispute.clear', 'U-0007', 'Nodira Karimova', null),
      entry('12', '2027-01-14T10:10:00.000Z', 'call.recording.dispute', null, null, null, 'FRAUD'),
      entry('13', '2027-01-14T10:15:00.000Z', 'call.recording.dispute', null, null, null, 'NEW_SOURCE'),
      entry('14', '2027-04-15T22:20:00.000Z', 'call.recording.expired', null, null, null),
    ], null, false);
    expect(rows.slice(1).map((row) => [row.title, row.sub])).toEqual([
      ['Nizoli deb belgiladi', 'Nodira K. · «Mijoz e’tirozi — narx»'],
      ['Nizoni yopdi', 'Nodira K.'],
      ['Nizoli deb belgilandi — Firibgarlik hodisasi', 'Tizim'],
      ['Nizoli deb belgilandi', 'Tizim'],
      ['Yozuv o‘chirildi — muddat tugadi', 'Tizim'],
    ]);
  });

  it('yozuvsiz qo‘ng‘iroqda «saqlandi» qatori yo‘q; noma’lum amal — kod emas, «Audit yozuvi»', () => {
    const missing = callViewOf({ ...call, recording: 'MISSING' }, NOW);
    const rows = historyRowsOf(t, missing, [entry('9', '2027-01-14T10:00:00.000Z', 'call.something', null, null, null)], null, false);
    expect(rows).toEqual([{ key: '9', at: Date.parse('2027-01-14T10:00:00.000Z'), title: 'Audit yozuvi', sub: 'Tizim' }]);
  });
});
