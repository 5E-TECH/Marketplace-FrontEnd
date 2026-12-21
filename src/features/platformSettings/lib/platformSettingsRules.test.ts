import { describe, expect, it } from 'vitest';
import type { ElchiTariffRow, SettingsAuditRecord } from '../model/platformSettingsTypes';
import { checkVisible, splitTariffs, tariffFor, tariffHistory } from './deliveryRules';
import { CALL_SPECS, callWindowErrors, inputOf, MONEY_SPECS, parseSettingInput, plainValue, PRICE_SPECS, specOf, valueText } from './settingsCatalog';
import { historyFromAudit } from './settingsHistory';

const spec = (key: string) => {
  const found = specOf(key);
  if (!found) throw new Error(key);
  return found;
};
const t = (key: string) => ({ 'pst.unit.sum': 'so‘m', 'pst.unit.minutes': 'daq', 'pst.mode.PARTIAL': 'Qisman' })[key] ?? key;
const NOW = Date.parse('2027-01-14T09:37:00.000Z');
const LAUNCH: ElchiTariffRow = {
  id: '1', centerBase: 40_000, baseWeightGrams: 3_000, perExtraKg: 4_000, addressExtra: 20_000,
  effectiveFrom: '2026-11-01T00:00:00.000Z', createdBy: 'U-0008', createdAt: '2026-11-01T00:00:00.000Z',
};
const NEXT: ElchiTariffRow = { ...LAUNCH, id: '2', centerBase: 45_000, perExtraKg: 5_000, effectiveFrom: '2027-01-14T19:00:00.000Z', createdAt: '2027-01-14T09:37:00.000Z' };

describe('sozlamalar katalogi: kiritish va ko‘rinish', () => {
  it('so‘m guruhlangan, bo‘shliq va bo‘linmas bo‘shliq bilan ham o‘qiladi', () => {
    expect(parseSettingInput(spec('targetMargin'), '12 000')).toEqual({ value: 12_000, error: null });
    expect(parseSettingInput(spec('targetMargin'), '12 000')).toEqual({ value: 12_000, error: null });
    expect(inputOf(spec('targetMargin'), 29_688)).toMatch(/^29\s688$/);
    expect(plainValue(spec('kSale70'), 29_688.5)).toMatch(/^29\s688\.5$/);
  });

  it('foiz — ulush (4% → 0.04), kasr xonasi va chegara tekshiriladi', () => {
    expect(parseSettingInput(spec('taxRate'), '4')).toEqual({ value: 0.04, error: null });
    expect(parseSettingInput(spec('paymentRate'), '1,85')).toEqual({ value: 0.0185, error: null });
    expect(parseSettingInput(spec('paymentRate'), '1.855')).toEqual({ value: null, error: 'decimals' });
    expect(parseSettingInput(spec('taxRate'), '51')).toEqual({ value: null, error: 'range' });
    expect(parseSettingInput(spec('targetMargin'), '-1')).toEqual({ value: null, error: 'number' });
    expect(parseSettingInput(spec('targetMargin'), '  ')).toEqual({ value: null, error: 'empty' });
    expect(inputOf(spec('paymentRate'), 0.0185)).toBe('1.85');
  });

  it('lid qoidalari va vaqt: daqiqa chegarasi, «09:00» ko‘rinishi', () => {
    expect(parseSettingInput(spec('booking_minutes'), '15')).toEqual({ value: 15, error: null });
    // Backend b0e9ab7 chegarasi: bron 1–60 daqiqa.
    expect(parseSettingInput(spec('booking_minutes'), '60')).toEqual({ value: 60, error: null });
    expect(parseSettingInput(spec('booking_minutes'), '61')).toEqual({ value: null, error: 'range' });
    expect(parseSettingInput(spec('call_window_end'), '21:00')).toEqual({ value: 1_260, error: null });
    expect(parseSettingInput(spec('call_window_end'), '9:00')).toEqual({ value: null, error: 'clock' });
    expect(valueText(spec('booking_minutes'), 10, t as never)).toBe('10 daq');
    expect(valueText(spec('retry_next_day_at'), 600, t as never)).toBe('10:00');
    expect(valueText(spec('deliveryMode'), 2, t as never)).toBe('Qisman');
  });

  it('b0e9ab7: 9-qoida kaliti — o‘chirib-yoqish (0/1), ko‘rinishi «yoqiq»/«o‘chiq»', () => {
    const flag = spec('finished_order_new_lead');
    expect(flag).toMatchObject({ source: 'lead', unit: 'flag', min: 0, max: 1, codeDefault: 1 });
    expect(parseSettingInput(flag, '0')).toEqual({ value: 0, error: null });
    expect(parseSettingInput(flag, '2')).toEqual({ value: null, error: 'range' });
    expect(plainValue(flag, 0)).toBe('0');
    expect(valueText(flag, 1, (key: string) => key)).toBe('pst.flag.on');
    expect(valueText(flag, 0, (key: string) => key)).toBe('pst.flag.off');
  });

  it('QA 12-16: qo‘ng‘iroq vaqti — faqat qo‘ng‘iroqlar oralig‘i; qo‘shimcha taklif oynasi sozlanmaydi (ega qarori)', () => {
    expect(CALL_SPECS.map((item) => item.key)).toEqual(['call_window_start', 'call_window_end']);
    expect(specOf('upsell_window_start')).toBeUndefined();
    expect(specOf('upsell_window_end')).toBeUndefined();
  });

  it('QA 12-16: tekshiruv — faqat «tugash boshlanishdan keyin»; 09:00–18:00 chegarasi yo‘q', () => {
    expect(callWindowErrors({ call_window_start: 540, call_window_end: 1_260 })).toEqual({});
    expect(callWindowErrors({ call_window_start: 540, call_window_end: 540 })).toEqual({ call_window_end: 'order' });
    expect(callWindowErrors({ call_window_start: 600, call_window_end: 480 })).toEqual({ call_window_end: 'order' });
    // Qo'ng'iroqlar 18:00 dan keyin ham tugashi mumkin; eski qo'shimcha taklif qiymatlari (19:00, 07:00) tekshirilmaydi.
    expect(callWindowErrors({ call_window_start: 540, call_window_end: 1_320, upsell_window_start: 420, upsell_window_end: 1_140 })).toEqual({});
    // Bitta qiymat noto'g'ri o'qilgan bo'lsa (yo'q) — kesishgan tekshiruv o'tkazilmaydi, maydon xatosi o'zi chiqadi.
    expect(callWindowErrors({ call_window_end: 300 })).toEqual({});
  });

  it('ADM-2 guruhlari: narx kalkulyatori 6 ta, pul qoidalari 5 ta qiymat', () => {
    expect(PRICE_SPECS.map((item) => item.key)).toEqual(['kSale70', 'kSale100', 'targetMargin', 'affiliateCoef', 'taxRate', 'paymentRate']);
    expect(MONEY_SPECS.map((item) => item.key)).toEqual(['refusal_fee', 'markupCapPercent', 'markup_affiliate_share', 'withdrawal_min', 'withdrawal_dual_approval_above']);
  });
});

describe('sozlama tarixi auditdan', () => {
  const booking = [spec('booking_minutes')];
  const at = '2027-01-14T19:00:00.000Z';
  const update: SettingsAuditRecord = {
    id: 'l1', createdAt: '2027-01-14T09:37:00.000Z', actorId: 'U-0008', actorName: 'Akmal Sobirov', action: 'lead.setting.update', entityType: 'LeadSetting',
    entityId: 'booking_minutes', meta: { before: 10, after: 15, effectiveFrom: at, comment: 'Operatorlar so‘rovi' },
  };

  it('b0e9ab7: lid qiymatini bekor qilish — `meta.before` bekor qilingan qiymat, `meta.effectiveFrom`; rejalashtirilgani «bekor qilingan»', () => {
    const cancel: SettingsAuditRecord = {
      id: 'l2', createdAt: '2027-01-14T09:40:00.000Z', actorId: 'U-0008', actorName: 'Akmal Sobirov', action: 'lead.setting.cancel', entityType: 'LeadSetting',
      entityId: 'booking_minutes', meta: { before: 15, after: 10, effectiveFrom: at, comment: 'Xato kiritildi' },
    };
    const [cancelled, revoked] = historyFromAudit([cancel, update], booking, NOW);
    expect(cancelled).toMatchObject({ cancellation: true, effectiveFrom: at, comment: 'Xato kiritildi' });
    expect(cancelled.changes[0]).toMatchObject({ before: 15, after: null });
    expect(revoked).toMatchObject({ revoked: true, scheduled: false, comment: 'Operatorlar so‘rovi' });
  });

  it('moliya sozlamasini bekor qilish — `meta.cancelled` (BE-27)', () => {
    const cancel: SettingsAuditRecord = {
      id: 'f2', createdAt: '2027-01-14T09:40:00.000Z', actorId: 'U-0008', actorName: 'Akmal Sobirov', action: 'finance.setting.cancel', entityType: 'FinanceSetting',
      entityId: 'refusal_fee', meta: { cancelled: { value: 25_000, effectiveFrom: at, changedBy: 'user:U-0008' }, comment: 'Xato' },
    };
    const [entry] = historyFromAudit([cancel], [spec('refusal_fee')], NOW);
    expect(entry).toMatchObject({ cancellation: true, effectiveFrom: at });
    expect(entry.changes[0]).toMatchObject({ before: 25_000, after: null });
  });
});

describe('yetkazish qoidalari (NRX-7, NRX-8)', () => {
  it('Elchi tarifi og‘irlik bo‘yicha: 3 kg gacha 40 000, har boshlangan kg +4 000, eshikkacha +20 000', () => {
    expect(tariffFor(LAUNCH, 3_000, false)).toBe(40_000);
    expect(tariffFor(LAUNCH, 3_000, true)).toBe(60_000);
    expect(tariffFor(LAUNCH, 4_200, false)).toBe(48_000);
    expect(tariffFor(LAUNCH, 300, true)).toBe(60_000);
  });

  it('ko‘rinadigan summa tarifdan oshmaydi — har rejimda; qisman rejimda eshikkacha = markazgacha + 20 000', () => {
    expect(checkVisible('PARTIAL', 30_000, 50_000, LAUNCH)).toEqual({ center: null, address: null, expectedAddress: 50_000 });
    expect(checkVisible('PARTIAL', 25_000, 45_000, LAUNCH)).toEqual({ center: null, address: null, expectedAddress: 45_000 });
    expect(checkVisible('PARTIAL', 30_000, 45_000, LAUNCH).address).toBe('partialAddress');
    expect(checkVisible('PARTIAL', 45_000, 50_000, LAUNCH)).toEqual({ center: 'overCenter', address: null, expectedAddress: null });
    expect(checkVisible('SEPARATE', 40_000, 61_000, LAUNCH)).toEqual({ center: null, address: 'overAddress', expectedAddress: null });
    expect(checkVisible('FREE', null, 0, LAUNCH).center).toBe('empty');
  });

  it('amaldagi va kelgusi tarif — server soatiga qarab', () => {
    expect(splitTariffs([LAUNCH, NEXT], NOW)).toEqual({ current: LAUNCH, upcoming: [NEXT], past: [] });
    expect(splitTariffs([LAUNCH, NEXT], Date.parse('2027-01-15T09:37:00.000Z'))).toEqual({ current: NEXT, upcoming: [], past: [LAUNCH] });
    expect(splitTariffs([], NOW)).toEqual({ current: null, upcoming: [], past: [] });
  });

  it('tarif tarixi: oldin → keyin, kim va izoh auditdan; bekor qilingani alohida yozuv', () => {
    const audit: SettingsAuditRecord[] = [
      { id: 'a2', createdAt: NEXT.createdAt as string, actorId: 'U-0008', actorName: 'Akmal Sobirov', action: 'pricing.elchi-tariff.add', entityType: 'ElchiTariff', entityId: '2', meta: { comment: 'Elchi 2027-01' } },
      { id: 'a3', createdAt: '2027-01-14T10:00:00.000Z', actorId: 'U-0008', actorName: 'Akmal Sobirov', action: 'pricing.elchi-tariff.cancel', entityType: 'ElchiTariff', entityId: '3', meta: { effectiveFrom: '2027-02-01T00:00:00.000Z', centerBase: 50_000 } },
    ];
    const [cancelled, next, launch] = tariffHistory([LAUNCH, NEXT], audit, NOW);
    expect(cancelled).toMatchObject({ cancellation: true, effectiveFrom: '2027-02-01T00:00:00.000Z', actorName: 'Akmal Sobirov' });
    expect(cancelled.changes[0]).toMatchObject({ before: 50_000, after: null });
    expect(next).toMatchObject({ scheduled: true, immediate: false, initial: false, comment: 'Elchi 2027-01', actorName: 'Akmal Sobirov' });
    expect(next.changes.map((change) => [change.before, change.after])).toEqual([[40_000, 45_000], [4_000, 5_000], [20_000, 20_000]]);
    expect(launch).toMatchObject({ initial: true, scheduled: false, actorName: null });
  });
});
