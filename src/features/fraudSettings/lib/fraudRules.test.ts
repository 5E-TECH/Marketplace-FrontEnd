import { describe, expect, it } from 'vitest';
import type { FraudSettingState, FraudSettingValue, FraudSettingsSnapshot } from '../model/fraudSettingsTypes';
import {
  checkDraft,
  FLAG_TEXT,
  flagText,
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
  // Boshlang'ich qiymatlar — katalog sukuti (backend `defaultValue`).
  const base: Record<string, number> = Object.fromEntries(FRAUD_KEYS.map((key) => [key, fraudRuleOf(key)?.codeDefault ?? 0]));
  return {
    source: 'api',
    states: FRAUD_KEYS.map((key) => {
      const spec = fraudRuleOf(key);
      const override = patch[key];
      const current = override && 'current' in override ? override.current ?? null : value(base[key]);
      return {
        key, group: 'QUALITY', unit: 'COUNT', min: spec?.min ?? 0, max: spec?.max ?? 0, defaultValue: spec?.codeDefault ?? 0,
        value: current?.value ?? spec?.codeDefault ?? 0, current, scheduled: [], history: [], ...patch[key],
      } satisfies FraudSettingState;
    }),
  };
}

describe('fraudRules', () => {
  it('kod sukuti: API yo‘q bo‘lsa backend katalogidagi sukut (ushlab turish — 30 kun)', () => {
    const values = currentValues({ source: 'code', states: [] });
    expect(values.quality_min_valid_percent).toBe(60);
    expect(values.quality_min_leads).toBe(50);
    expect(values.spam_ip_window_minutes).toBe(10);
    expect(values.blacklist_rejections).toBe(2);
    expect(values.fee_hold_max_days).toBe(30);
  });

  it('amaldagi qiymat — server `value` (joriy yozuv bo‘lmasa ham, masalan sukut)', () => {
    const values = currentValues(snapshot({ quality_min_leads: { current: null, value: 55 }, fee_hold_max_days: { value: 45 } }));
    expect(values.quality_min_leads).toBe(55);
    expect(values.fee_hold_max_days).toBe(45);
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

  it('katalog — backend BE-65 dagi 22 kalit (BE-83 sotilish % bilan), tartibi, sukuti va chegaralari bir xil', () => {
    // apps/lead-service/src/fraud-settings.ts `FRAUD_SETTINGS`: [kalit, min, max, sukut]
    const backend: [string, number, number, number][] = [
      ['quality_min_valid_percent', 0, 100, 60], ['quality_min_confirm_percent', 0, 100, 25], ['quality_min_leads', 1, 10_000, 50],
      ['quality_window_days', 1, 90, 7], ['quality_min_sale_percent', 0, 100, 0], ['check_interval_hours', 1, 24, 1], ['self_order_lookback_hours', 1, 168, 24],
      ['same_address_min_leads', 2, 100, 3], ['same_address_window_days', 1, 90, 7], ['same_device_min_leads', 2, 100, 3],
      ['same_device_window_hours', 1, 720, 24], ['fee_hold_max_days', 1, 365, 30], ['fee_hold_auto_release', 0, 1, 0],
      ['spam_ip_max_leads', 1, 1000, 5], ['spam_ip_window_minutes', 1, 1440, 10], ['spam_device_max_leads', 1, 1000, 5],
      ['spam_device_window_minutes', 1, 1440, 10], ['blacklist_rejections', 1, 20, 2], ['fake_confirm_window_days', 1, 90, 30],
      ['fake_confirm_min_orders', 1, 10_000, 20], ['fake_confirm_ratio_percent', 100, 1000, 150], ['fake_confirm_min_gap_points', 0, 100, 10],
    ];
    expect([...FRAUD_KEYS].sort()).toEqual(backend.map(([key]) => key).sort());
    for (const [key, min, max, codeDefault] of backend) expect(fraudRuleOf(key)).toMatchObject({ min, max, codeDefault });
  });

  it('chegara xatosi: 0–100 foiz — «percent», boshqa foiz oralig‘i (100–1000) — «range»; bayroq 0 yoki 1', () => {
    const ratio = fraudRuleOf('fake_confirm_ratio_percent');
    const flag = fraudRuleOf('fee_hold_auto_release');
    if (!ratio || !flag) throw new Error('katalog');
    expect(parseRuleInput(ratio, '99')).toEqual({ value: null, error: 'range' });
    expect(parseRuleInput(ratio, '150')).toEqual({ value: 150, error: null });
    expect(parseRuleInput(flag, '1')).toEqual({ value: 1, error: null });
    expect(parseRuleInput(flag, '2')).toEqual({ value: null, error: 'range' });
  });

  it('bayroq matni: 1 — avtomatik qo‘yib yuboriladi, 0 — admin qaror qiladi', () => {
    const flag = fraudRuleOf('fee_hold_auto_release');
    if (!flag) throw new Error('katalog');
    expect(flagText(1)).toBe(FLAG_TEXT[1]);
    expect(flagText(0)).toBe(FLAG_TEXT[0]);
    expect(formatRuleValue(flag, 1, 'avtomatik qo‘yib yuboriladi')).toBe('avtomatik qo‘yib yuboriladi');
    expect(formatRuleValue(flag, null, '—')).toBe('—');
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
    expect(entries[1].changes).toHaveLength(22);
    expect(lastChange(data)?.createdAt).toBe(changedAt);
    expect(inEffect(data)?.effectiveFrom).toBe(changedAt);
    expect(inEffect({ source: 'code', states: [] })).toBeNull();
  });

  it('tarix: tizim kiritgan boshlang‘ich qatorlar (kim yo‘q) — migratsiya izohi ko‘rsatilmaydi', () => {
    const system = { changedBy: null, changedByName: null, comment: 'Boshlang‘ich qiymat — ichki izoh' };
    // Real DB: qurilma spami kalitlari boshqa migratsiyada (BE-53) — izohi boshqa, lekin yozuv bitta (izoh ko'rinmaydi).
    const device = { ...system, comment: 'Boshlang‘ich qiymat — boshqa migratsiya izohi' };
    const data = snapshot(Object.fromEntries(FRAUD_KEYS.map((key) => [key, { current: value(fraudRuleOf(key)?.codeDefault ?? 1, key.startsWith('spam_device') ? device : system) }])));
    const entries = historyEntries(data, Date.parse('2027-01-14T09:37:00.000Z'));
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ initial: true, system: true, changedByName: null, comment: null });
    expect(entries[0].changes).toHaveLength(22);
    expect(lastChange(data)?.comment).toBeNull();
  });

  it('bosh harflar', () => {
    expect(initialsOf('Akmal Sobirov')).toBe('AS');
    expect(initialsOf(null)).toBe('—');
  });
});
