import { describe, expect, it } from 'vitest';
import type { PhoneNumber, TelephonyAuditEntry } from '../model/telephonyTypes';
import {
  auditKind,
  auditNumber,
  auditSettingChange,
  auditUpdateChange,
  checkSettingDraft,
  durationParts,
  isLowAnswer,
  numberView,
  platformNumberOf,
  rateText,
  reportNumberView,
  retentionDaysOf,
  settingChanges,
  spamReasonError,
} from './telephonyRules';

const stats = (reached: number, answered: number) => ({
  calls: reached, reached, answered, noAnswer: reached - answered, busy: 0, unreachable: 0, notReached: 0, open: 0,
  answerRate: reached ? Math.floor((answered * 1000) / reached) / 10 : null, averageDurationSeconds: null,
});
const number = (patch: Partial<PhoneNumber>): PhoneNumber => ({
  id: '1', number: '+998712000000', provider: null, status: 'ACTIVE', usable: true, spam: null, stats: stats(0, 0),
  lastCheck: null, lastUsedAt: null, replacedBy: null, replaceError: null, createdAt: '2026-12-01T00:00:00.000Z', ...patch,
});
const setting = { minAnswerPercent: 30, windowDays: 7, minCalls: 50, updatedBy: null, updatedAt: '2026-12-22T00:00:00.000Z' };
const entry = (action: string, meta: Record<string, unknown>): TelephonyAuditEntry => ({ id: '1', at: '2026-12-22T10:00:00.000Z', action, actorId: '1', actorName: 'Akmal', entityId: '5', meta });

describe('telefoniya qoidalari (BE-93 bilan bir xil)', () => {
  it('javob foizi backenddan kelganicha: 0,1 aniqlik, butun — kasrsiz, yo‘q — «—» (29.9 «30%» bo‘lib qolmaydi)', () => {
    expect(rateText(52.3)).toBe('52.3%');
    expect(rateText(29.9)).toBe('29.9%');
    expect(rateText(60)).toBe('60%');
    expect(rateText(0)).toBe('0%');
    expect(rateText(null)).toBe('—');
  });

  it('chegaradan past: kamida minCalls ta yetgan qo‘ng‘iroq va answered×100 < foiz×reached (kunlik tekshiruv sharti)', () => {
    expect(isLowAnswer(stats(50, 14), setting)).toBe(true); // 28%
    expect(isLowAnswer(stats(50, 15), setting)).toBe(false); // aynan 30% — past emas
    expect(isLowAnswer(stats(49, 0), setting)).toBe(false); // kam qo‘ng‘iroq — baholanmaydi
    expect(isLowAnswer(stats(200, 0), { ...setting, minAnswerPercent: 0 })).toBe(false); // 0 — avtomatik belgi o‘chiq
    expect(isLowAnswer(stats(200, 0), null)).toBe(false); // chegara noma’lum — belgilanmaydi
  });

  it('raqam ko‘rinishi: almashtirilgan → spam → o‘chiq → chegaradan past → faol', () => {
    expect(numberView(number({ status: 'REPLACED', replacedBy: '+998712000005' }), setting)).toBe('replaced');
    expect(numberView(number({ spam: { at: '2026-12-22T00:00:00.000Z', source: 'AUTO', reason: null } }), setting)).toBe('spam');
    expect(numberView(number({ status: 'INACTIVE', stats: stats(100, 10) }), setting)).toBe('inactive');
    expect(numberView(number({ stats: stats(100, 10) }), setting)).toBe('low');
    expect(numberView(number({ stats: stats(100, 60) }), setting)).toBe('active');
    expect(reportNumberView({ status: 'ACTIVE', deleted: true, spam: null, replacedBy: null })).toBe('deleted');
    expect(reportNumberView({ status: 'REPLACED', deleted: false, spam: null, replacedBy: '+998712000005' })).toBe('replaced');
    expect(reportNumberView({ status: 'ACTIVE', deleted: false, spam: { source: 'ADMIN', at: 'x' }, replacedBy: null })).toBe('spam');
  });

  it('raqam maydoni: 9 raqam → +998…, chala — null; davomiylik bo‘laklari', () => {
    expect(platformNumberOf('712000005')).toBe('+998712000005');
    expect(platformNumberOf('71200000')).toBeNull();
    expect(durationParts(118)).toEqual({ minutes: 1, seconds: 58 });
    expect(durationParts(5)).toEqual({ minutes: 0, seconds: 5 });
  });

  it('spam sababi 3–300 belgi, bo‘sh — ixtiyoriy', () => {
    expect(spamReasonError('')).toBeNull();
    expect(spamReasonError('  ab ')).toBe('short');
    expect(spamReasonError('a'.repeat(301))).toBe('long');
    expect(spamReasonError('Mijozlar spam deb ko‘rgan')).toBeNull();
  });

  it('tekshiruv sozlamasi: backend chegaralari (0–90 %, 1–90 kun, 1–10 000), butun son; o‘zgarishlar ro‘yxati', () => {
    expect(checkSettingDraft({ minAnswerPercent: '25', windowDays: '14', minCalls: '1 000' })).toEqual({ errors: {}, value: { minAnswerPercent: 25, windowDays: 14, minCalls: 1000 } });
    const bad = checkSettingDraft({ minAnswerPercent: '95', windowDays: '0', minCalls: '2.5' });
    expect(bad.value).toBeNull();
    expect(bad.errors).toEqual({ minAnswerPercent: { min: 0, max: 90 }, windowDays: { min: 1, max: 90 }, minCalls: { min: 1, max: 10_000 } });
    expect(settingChanges({ minAnswerPercent: 30, windowDays: 7, minCalls: 50 }, { minAnswerPercent: 25, windowDays: 7, minCalls: 50 })).toEqual([{ field: 'minAnswerPercent', before: 30, after: 25 }]);
  });

  it('saqlash muddati 1–3650 butun kun (BE-52)', () => {
    expect(retentionDaysOf('120')).toBe(120);
    expect(retentionDaysOf('0')).toBeNull();
    expect(retentionDaysOf('3651')).toBeNull();
    expect(retentionDaysOf('9.5')).toBeNull();
  });

  it('audit yozuvlari: amal turi, raqam, holat/spam o‘zgarishi va sozlama qiymatlari', () => {
    const update = entry('telephony.number.update', { before: { number: '+998712000002', status: 'ACTIVE', spam: null }, after: { number: '+998712000002', status: 'ACTIVE', spam: { source: 'ADMIN', reason: 'Spam ilovasida' } }, reason: 'Spam ilovasida' });
    expect(auditKind(update)).toBe('update');
    expect(auditNumber(update)).toBe('+998712000002');
    expect(auditUpdateChange(update)).toEqual({ status: null, spam: 'set', reason: 'Spam ilovasida' });
    const system = entry('telephony.number.spam', { number: '+998712000003', answerRate: 18.3, reached: 120 });
    expect(auditKind(system)).toBe('spam');
    expect(auditNumber(system)).toBe('+998712000003');
    expect(auditSettingChange(entry('call.recording.retention.update', { before: 90, after: 120 }))).toEqual([{ field: 'retentionDays', before: 90, after: 120 }]);
    expect(auditSettingChange(entry('telephony.number.settings.update', { before: { minAnswerPercent: 30, windowDays: 7, minCalls: 50 }, after: { minAnswerPercent: 25, windowDays: 7, minCalls: 50 } })))
      .toEqual([{ field: 'minAnswerPercent', before: 30, after: 25 }]);
    expect(auditKind(entry('something.else', {}))).toBe('other');
  });
});
