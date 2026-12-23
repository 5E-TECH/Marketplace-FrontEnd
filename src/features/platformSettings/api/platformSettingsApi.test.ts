import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mockTokenFor, mockUserByRole } from '../../../mocks/fixtures/users';
import { httpClient } from '../../../shared/api/httpClient';
import {
  addElchiTariff,
  cancelElchiTariff,
  cancelLeadSetting,
  cancelPolicySchedule,
  getElchiTariffs,
  getLeadSettings,
  getPricingPolicy,
  getSettingsAudit,
  saveFinanceSetting,
  saveLeadSetting,
  savePricingPolicy,
  updateElchiTariff,
} from './platformSettingsApi';

/**
 * Sozlamalar API si + MSW mock — backend b0e9ab7 dagidek (real backendda tekshirilgan javoblar): izoh majburiy,
 * class-validator xatosi `message[]` + `details[]`, lid qoidalari (BE-48) 14 kalit, 204 javoblar.
 */
const COMMENT_MISSING = [
  'comment must be shorter than or equal to 500 characters',
  'comment must be longer than or equal to 3 characters',
  'comment must be a string',
];
const DAY = 86_400_000;
const tomorrow = () => new Date(Math.ceil((Date.now() + DAY) / 60_000) * 60_000).toISOString();

const validation = (messages: string[], field: string) => ({
  response: { status: 400, data: { statusCode: 400, errorCode: 'VALIDATION_ERROR', message: messages, details: messages.map((error) => ({ field, error })) } },
});

describe('sozlamalar API si — backend b0e9ab7 (mock)', () => {
  beforeEach(() => {
    httpClient.defaults.headers.common.Authorization = `Bearer ${mockTokenFor(mockUserByRole('SUPERADMIN'))}`;
  });
  afterEach(() => {
    delete httpClient.defaults.headers.common.Authorization;
  });

  it('lid qoidalari: 14 kalit backend tartibida; o‘zgartirilmagan 9-qoida va kechikish chegarasi kalitida `current` null, qiymat `value` da', async () => {
    const leads = await getLeadSettings();
    expect(leads.source).toBe('api');
    expect(leads.states.map((state) => state.key)).toEqual([
      'retry_1_minutes', 'retry_2_hours', 'retry_3_hours', 'retry_next_day_at', 'max_attempts', 'contact_window_days', 'call_window_start',
      'call_window_end', 'callback_grace_minutes', 'booking_minutes', 'max_new_bookings', 'reminder_minutes', 'finished_order_new_lead',
      'late_threshold_minutes',
    ]);
    expect(leads.states.find((state) => state.key === 'booking_minutes')).toMatchObject({ rule: 5, unit: 'MINUTES', min: 1, max: 60, defaultValue: 10, value: 10, current: { value: 10, changedBy: null } });
    expect(leads.states.find((state) => state.key === 'finished_order_new_lead')).toMatchObject({ rule: 9, unit: 'FLAG', min: 0, max: 1, value: 1, current: null, scheduled: [], history: [] });
    // BE-88: smenaga kechikish chegarasi — TZ qoidasi emas (`rule: 0`), 0–120 daqiqa, kod sukuti 10.
    expect(leads.states.find((state) => state.key === 'late_threshold_minutes')).toMatchObject({ rule: 0, unit: 'MINUTES', min: 0, max: 120, defaultValue: 10, value: 10, current: null });
  });

  it('izohsiz yozish — 400, uchta class-validator xabari (narx, lid, tarif)', async () => {
    await expect(savePricingPolicy({ visibleCenter: 25_000 } as never)).rejects.toMatchObject(validation(COMMENT_MISSING, 'comment'));
    await expect(saveLeadSetting('booking_minutes', { value: 12 } as never)).rejects.toMatchObject(validation(COMMENT_MISSING, 'comment'));
    await expect(addElchiTariff({ centerBase: 45_000, baseWeightGrams: 3_000, perExtraKg: 5_000, addressExtra: 25_000, effectiveFrom: tomorrow() } as never))
      .rejects.toMatchObject(validation(COMMENT_MISSING, 'comment'));
    await expect(saveLeadSetting('booking_minutes', { value: 12, comment: '  ab  ' })).rejects.toMatchObject(validation(['comment must be longer than or equal to 3 characters'], 'comment'));
  });

  it('lid qiymati chegaradan tashqari — kalit nomi bilan xabar; noma’lum maydon — «should not exist»', async () => {
    await expect(saveLeadSetting('booking_minutes', { value: 61, comment: 'Sinov izohi' }))
      .rejects.toMatchObject(validation(['booking_minutes 1–60 daqiqa oralig‘ida butun son bo‘lishi kerak (yuborildi: 61)'], 'booking_minutes'));
    await expect(saveLeadSetting('finished_order_new_lead', { value: 2, comment: 'Sinov izohi' }))
      .rejects.toMatchObject(validation(['finished_order_new_lead 0–1 (0 — o‘chiq, 1 — yoqiq) oralig‘ida butun son bo‘lishi kerak (yuborildi: 2)'], 'finished_order_new_lead'));
    await expect(saveLeadSetting('booking_minutes', { value: 12, comment: 'Sinov izohi', foo: 1 } as never))
      .rejects.toMatchObject(validation(['property foo should not exist'], 'foo'));
    await expect(saveLeadSetting('booking_minutes', { value: 12, comment: 'Sinov izohi', effectiveFrom: '2020-01-01T00:00:00.000Z' }))
      .rejects.toMatchObject(validation(['effectiveFrom o‘tmishda bo‘lmaydi — o‘tgan bron va urinishlar o‘zgarmaydi'], 'effectiveFrom'));
    await expect(saveLeadSetting('duplicate_window_days', { value: 10, comment: 'Sinov izohi' }))
      .rejects.toMatchObject({ response: { status: 400, data: { message: 'Validation failed (enum string is expected)' } } });
  });

  it('lid qiymatini rejalashtirish va bekor qilish: izoh majburiy; audit `before`/`after`/`effectiveFrom`', async () => {
    const at = tomorrow();
    await saveLeadSetting('booking_minutes', { value: 15, comment: 'Operatorlar so‘rovi', effectiveFrom: at });
    const scheduled = (await getLeadSettings()).states.find((state) => state.key === 'booking_minutes');
    expect(scheduled).toMatchObject({ value: 10, scheduled: [{ value: 15, effectiveFrom: at, comment: 'Operatorlar so‘rovi' }] });
    expect(scheduled?.scheduled[0]?.changedByName).toBeTruthy();
    await expect(saveLeadSetting('booking_minutes', { value: 16, comment: 'Ikkinchi marta', effectiveFrom: at }))
      .rejects.toMatchObject({ response: { status: 409, data: { message: 'Shu vaqtga bu sozlama allaqachon kiritilgan' } } });

    await expect(cancelLeadSetting('booking_minutes', { effectiveFrom: at } as never)).rejects.toMatchObject(validation(COMMENT_MISSING, 'comment'));
    await cancelLeadSetting('booking_minutes', { effectiveFrom: at, comment: 'Xato kiritildi' });
    expect((await getLeadSettings()).states.find((state) => state.key === 'booking_minutes')?.scheduled).toEqual([]);
    await expect(cancelLeadSetting('booking_minutes', { effectiveFrom: at, comment: 'Yana bir bor' }))
      .rejects.toMatchObject({ response: { status: 404, data: { message: 'Rejalashtirilgan qiymat topilmadi yoki allaqachon kuchga kirgan' } } });

    const [cancel, update] = await getSettingsAudit('LeadSetting', 'booking_minutes');
    expect(cancel).toMatchObject({ action: 'lead.setting.cancel', meta: { before: 15, after: 10, effectiveFrom: at, comment: 'Xato kiritildi' } });
    expect(cancel.meta).not.toHaveProperty('cancelled');
    expect(update).toMatchObject({ action: 'lead.setting.update', meta: { before: 10, after: 15, effectiveFrom: at, comment: 'Operatorlar so‘rovi' } });
  });

  it('qo‘ng‘iroq oynasi: boshi oxiridan keyin — maydon xatosi vaqt bilan', async () => {
    const at = tomorrow();
    await expect(saveLeadSetting('call_window_start', { value: 1_300, comment: 'Sinov izohi', effectiveFrom: at }))
      .rejects.toMatchObject(validation([`call_window_start qo‘ng‘iroq oynasi boshi oxiridan oldin bo‘lishi kerak: 21:40–21:00 (${at} dan)`], 'call_window_start'));
  });

  it('narx sozlamasi: o‘tgan vaqt — 400; rejalashtirilgan `scheduled[]` da; bekor qilish — 204, keyin 404', async () => {
    await expect(savePricingPolicy({ visibleCenter: 25_000, visibleAddress: 45_000, comment: 'Sinov izohi', effectiveFrom: '2020-01-01T00:00:00.000Z' }))
      .rejects.toMatchObject({ response: { status: 400, data: { message: 'Kuchga kirish vaqti o‘tmishda bo‘lmaydi — o‘tgan hisoblar o‘zgarmaydi' } } });
    await expect(savePricingPolicy({ visibleCenter: 45_000, comment: 'Sinov izohi' }))
      .rejects.toMatchObject({ response: { status: 400, data: { message: 'Ko‘rinadigan yetkazish (markazgacha) Elchi tarifidan (40000) oshmaydi' } } });
    const at = tomorrow();
    await savePricingPolicy({ visibleCenter: 25_000, visibleAddress: 45_000, comment: 'Elchi kelishuvi', effectiveFrom: at });
    const policy = await getPricingPolicy();
    expect(policy.visibleCenter).toBe(30_000);
    expect(policy.scheduled).toMatchObject([{ values: { visibleCenter: 25_000, visibleAddress: 45_000 }, effectiveFrom: at, comment: 'Elchi kelishuvi' }]);
    await expect(cancelPolicySchedule({ effectiveFrom: at } as never)).rejects.toMatchObject(validation(COMMENT_MISSING, 'comment'));
    await expect(cancelPolicySchedule({ effectiveFrom: at, comment: 'Kechiktirildi' })).resolves.toBeUndefined();
    expect((await getPricingPolicy()).scheduled).toEqual([]);
    await expect(cancelPolicySchedule({ effectiveFrom: at, comment: 'Kechiktirildi' }))
      .rejects.toMatchObject({ response: { status: 404, data: { message: 'Rejalashtirilgan sozlama topilmadi yoki allaqachon kuchga kirgan' } } });
  });

  it('Elchi tarifi: kelgusini tuzatish (204, izoh va vaqt majburiy) va bekor qilish (204, izoh ixtiyoriy); kuchga kirgani — 409', async () => {
    const at = tomorrow();
    await addElchiTariff({ centerBase: 45_000, baseWeightGrams: 3_000, perExtraKg: 5_000, addressExtra: 25_000, effectiveFrom: at, comment: 'Elchi xati' });
    const next = (await getElchiTariffs()).find((row) => row.effectiveFrom === at);
    expect(next).toBeDefined();
    const id = next?.id ?? '';
    await expect(updateElchiTariff(id, { centerBase: 44_000, baseWeightGrams: 3_000, perExtraKg: 5_000, addressExtra: 25_000, comment: 'Tuzatish' }))
      .rejects.toMatchObject(validation(['effectiveFrom must be a valid ISO 8601 date string'], 'effectiveFrom'));
    await expect(updateElchiTariff(id, { centerBase: 44_000, baseWeightGrams: 3_000, perExtraKg: 5_000, addressExtra: 25_000, effectiveFrom: at, comment: 'Tuzatish' })).resolves.toBeUndefined();
    expect((await getElchiTariffs()).find((row) => row.id === id)?.centerBase).toBe(44_000);
    await expect(updateElchiTariff('1', { centerBase: 44_000, baseWeightGrams: 3_000, perExtraKg: 5_000, addressExtra: 25_000, effectiveFrom: at, comment: 'Tuzatish' }))
      .rejects.toMatchObject({ response: { status: 409, data: { message: 'Kuchga kirgan tarif o‘zgartirilmaydi — yangi tarif kiriting' } } });
    await expect(cancelElchiTariff('1', {})).rejects.toMatchObject({ response: { status: 409, data: { message: 'Kuchga kirgan tarif bekor qilinmaydi' } } });
    await expect(cancelElchiTariff(id, { comment: 'ab' })).rejects.toMatchObject(validation(['comment must be longer than or equal to 3 characters'], 'comment'));
    await expect(cancelElchiTariff(id, {})).resolves.toBeUndefined();
    expect((await getElchiTariffs()).some((row) => row.id === id)).toBe(false);
    const [cancel, update, add] = await getSettingsAudit('ElchiTariff', id);
    expect(cancel).toMatchObject({ action: 'pricing.elchi-tariff.cancel', meta: { centerBase: 44_000, effectiveFrom: at, comment: null } });
    expect(update).toMatchObject({ action: 'pricing.elchi-tariff.update', meta: { fields: ['centerBase'], before: { centerBase: 45_000 }, after: { centerBase: 44_000 }, comment: 'Tuzatish' } });
    expect(add).toMatchObject({ action: 'pricing.elchi-tariff.add', meta: { before: { id: '1', centerBase: 40_000 }, after: { id, centerBase: 45_000 }, comment: 'Elchi xati' } });
  });

  it('moliya sozlamasi: faqat ikki kalit; noma’lum kalit — 400', async () => {
    await expect(saveFinanceSetting('markup_affiliate_share', { value: 80, comment: 'Sinov izohi' }))
      .rejects.toMatchObject({ response: { status: 400, data: { message: 'Validation failed (enum string is expected)' } } });
    await expect(saveFinanceSetting('withdrawal_min', { value: 0, comment: 'Sinov izohi' }))
      .rejects.toMatchObject({ response: { status: 400, data: { message: 'Minimal yechish 0 dan katta bo‘lishi kerak' } } });
  });
});
