import { describe, expect, it } from 'vitest';
import type { FraudSettingState, FraudSettingValue, FraudSettingsSnapshot } from '../model/fraudSettingsTypes';
import {
  checkDraft,
  currentValues,
  draftOf,
  formatRuleValue,
  fraudRuleOf,
  FRAUD_KEYS,
  historyEntries,
  inEffect,
  initialsOf,
  lastChange,
  parseRuleInput,
  scheduledGroups,
  tashkentIso,
} from './fraudRules';

const AKMAL = { changedBy: 'user:U-0008', changedByName: 'Akmal Sobirov' };
const SINCE = '2026-12-28T04:02:00.000Z';
const value = (v: number, extra: Partial<FraudSettingValue> = {}): FraudSettingValue => ({ value: v, effectiveFrom: SINCE, createdAt: SINCE, comment: 'boshlang‘ich qiymatlar kiritildi', ...AKMAL, ...extra });

function snapshot(patch: Partial<Record<string, Partial<FraudSettingState>>> = {}): FraudSettingsSnapshot {
  const base: Record<string, number> = {
    quality_min_valid_percent: 60, quality_min_confirm_percent: 25, quality_min_leads: 50, quality_window_days: 7,
    check_interval_hours: 1, fee_hold_max_days: 30, spam_ip_max_leads: 5, spam_ip_window_minutes: 10, blacklist_rejections: 2,
  };
  return {
    source: 'api',
    states: FRAUD_KEYS.map((key) => ({ key, current: value(base[key]), scheduled: [], history: [], ...patch[key] })),
  };
}

describe('fraudRules', () => {
  it('kod standartlari: API yo‘q bo‘lsa backend kodidagi qiymatlar, ushlab turish muddati — yo‘q', () => {
    const values = currentValues({ source: 'code', states: [] });
    expect(values.quality_min_valid_percent).toBe(60);
    expect(values.quality_min_leads).toBe(50);
    expect(values.spam_ip_window_minutes).toBe(10);
    expect(values.blacklist_rejections).toBe(2);
    expect(values.fee_hold_max_days).toBeNull();
    expect(currentValues(snapshot()).fee_hold_max_days).toBe(30);
  });

  it('maydon tekshiruvi: bo‘sh, butun emas, foiz 0–100, boshqa chegaralar', () => {
    const percent = fraudRuleOf('quality_min_valid_percent');
    const leads = fraudRuleOf('quality_min_leads');
    if (!percent || !leads) throw new Error('katalog');
    expect(parseRuleInput(percent, ' ')).toEqual({ value: null, error: 'empty' });
    expect(parseRuleInput(percent, '55,5')).toEqual({ value: null, error: 'integer' });
    expect(parseRuleInput(percent, '120')).toEqual({ value: null, error: 'percent' });
    expect(parseRuleInput(percent, '0')).toEqual({ value: 0, error: null });
    expect(parseRuleInput(leads, '0')).toEqual({ value: null, error: 'range' });
    expect(parseRuleInput(leads, ' 60 ')).toEqual({ value: 60, error: null });
  });

  it('tahrir: o‘zgarganlar katalog tartibida, xatolar alohida', () => {
    const values = currentValues(snapshot());
    const draft = { ...draftOf(values), quality_min_leads: '60', quality_min_valid_percent: '120', blacklist_rejections: '3' };
    const { changes, errors } = checkDraft(values, draft);
    expect(changes.map((change) => [change.spec.key, change.before, change.after])).toEqual([
      ['quality_min_leads', 50, 60],
      ['blacklist_rejections', 2, 3],
    ]);
    expect(errors).toEqual({ quality_min_valid_percent: 'percent' });
    expect(checkDraft(values, draftOf(values)).changes).toHaveLength(0);
  });

  it('qiymat matni: foiz bo‘shliqsiz, qolgani birlik bilan', () => {
    const percent = fraudRuleOf('quality_min_valid_percent');
    const leads = fraudRuleOf('quality_min_leads');
    if (!percent || !leads) throw new Error('katalog');
    expect(formatRuleValue(percent, 55, '%')).toBe('55%');
    expect(formatRuleValue(leads, 60, 'lid')).toBe('60 lid');
    expect(formatRuleValue(leads, null, 'lid')).toBe('—');
    expect(tashkentIso('2027-01-15', '00:00')).toBe('2027-01-15T00:00:00+05:00');
  });

  it('rejalashtirilgan: vaqt bo‘yicha guruh, «Oldin» — joriy yoki oldingi rejalashtirilgan', () => {
    const at = '2027-01-14T19:00:00.000Z';
    const later = '2027-01-20T19:00:00.000Z';
    const created = '2027-01-14T09:37:00.000Z';
    const data = snapshot({
      quality_min_leads: { scheduled: [value(70, { effectiveFrom: later, createdAt: created }), value(60, { effectiveFrom: at, createdAt: created, comment: 'Pilot ma’lumoti bo‘yicha' })] },
      blacklist_rejections: { scheduled: [value(3, { effectiveFrom: at, createdAt: created, comment: 'Pilot ma’lumoti bo‘yicha' })] },
    });
    const groups = scheduledGroups(data);
    expect(groups).toHaveLength(2);
    expect(groups[0].effectiveFrom).toBe(at);
    expect(groups[0].comment).toBe('Pilot ma’lumoti bo‘yicha');
    expect(groups[0].changes.map((change) => [change.spec.key, change.before, change.after])).toEqual([
      ['quality_min_leads', 50, 60],
      ['blacklist_rejections', 2, 3],
    ]);
    expect(groups[1].changes.map((change) => [change.before, change.after])).toEqual([[60, 70]]);
    expect(scheduledGroups({ source: 'code', states: [] })).toEqual([]);
  });

  it('tarix: bir saqlash — bitta yozuv, yangisi birinchi; boshlang‘ich va darhol belgilari', () => {
    const changedAt = '2027-01-10T06:00:00.000Z';
    const data = snapshot({
      quality_min_leads: { current: value(60, { effectiveFrom: changedAt, createdAt: changedAt, comment: null }), history: [value(50)] },
      spam_ip_max_leads: { current: value(6, { effectiveFrom: changedAt, createdAt: changedAt, comment: null }), history: [value(5)] },
    });
    const entries = historyEntries(data, Date.parse('2027-01-14T09:37:00.000Z'));
    expect(entries).toHaveLength(2);
    expect(entries[0].changes.map((change) => [change.spec.key, change.before, change.after])).toEqual([
      ['quality_min_leads', 50, 60],
      ['spam_ip_max_leads', 5, 6],
    ]);
    expect(entries[0]).toMatchObject({ immediate: true, scheduled: false, initial: false });
    expect(entries[1].initial).toBe(true);
    expect(entries[1].changes).toHaveLength(9);
    expect(lastChange(data)?.createdAt).toBe(changedAt);
    expect(inEffect(data)?.effectiveFrom).toBe(changedAt);
    expect(inEffect({ source: 'code', states: [] })).toBeNull();
  });

  it('bosh harflar', () => {
    expect(initialsOf('Akmal Sobirov')).toBe('AS');
    expect(initialsOf(null)).toBe('—');
  });
});
