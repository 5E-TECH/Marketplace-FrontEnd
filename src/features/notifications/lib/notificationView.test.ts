import { describe, expect, it } from 'vitest';
import { fraudMeasureNotification, mockNotifications, outOfStockNotification, publicNotification, sellerOrderNotification } from '../../../mocks/fixtures/notifications';
import { translations, type TranslationKey } from '../../../shared/i18n/translations';
import type { AppNotification } from '../model/notificationTypes';
import { bellTitle, cardLabel, describeNotification, groupNotifications, notificationKind } from './notificationView';

// Namuna vaqti (umumiy-bildirishnomalar): 14.01.2027, 14:39 Toshkent.
const NOW = Date.parse('2027-01-14T09:39:00.000Z');

const t = (key: TranslationKey, params?: Record<string, string | number>) =>
  Object.entries(params ?? {}).reduce<string>((text, [name, value]) => text.replaceAll(`{${name}}`, String(value)), translations.uz[key]);
/** Summalardagi bo'linmas bo'shliq — oddiy bo'shliq (o'qishga qulay). */
const plain = (value: string | null) => value?.replace(/\u00a0/g, ' ') ?? null;
const view = (notification: AppNotification, role: Parameters<typeof describeNotification>[1] = 'AFFILIATE') => {
  const result = describeNotification(notification, role, t);
  return { label: result.kind ? t(result.kind.label) : null, tone: result.kind?.tone ?? null, heading: result.heading, amount: plain(result.amount), text: plain(result.text), short: result.short };
};
const notification = (overrides: Partial<AppNotification>): AppNotification => ({
  id: '1', type: 'seller_delivered', title: 'Yetkazildi', body: '', isRead: false, data: {}, createdAt: '2027-01-14T08:42:00.000Z', ...overrides,
});

describe('xabar qatori (xabar-sotuvchi)', () => {
  const delivered = publicNotification(sellerOrderNotification('101', { status: 'DELIVERED', orderId: '9183', orderNumber: 'L-1183', productName: 'Simsiz quloqchinlar', streamCode: 'k7m2qa', fee: 65_000, createdAt: '2027-01-14T08:42:00.000Z' }));

  it('taklif maydonlari bilan — dizayndagi matn', () => {
    expect(view(delivered)).toEqual({
      label: 'Yetkazildi', tone: 'success', heading: 'Simsiz quloqchinlar · k7m2qa', amount: '+65 000 so‘m',
      text: 'L-1183 · ushlab turilgan: odatda 1–2 kunda «mavjud»ga o‘tadi', short: 'k7m2qa',
    });
    const markup = publicNotification(sellerOrderNotification('102', { status: 'DELIVERED', orderId: '9157', orderNumber: 'L-1157', productName: 'Simsiz quloqchinlar', streamCode: 'p3v9tx', fee: 86_250, markup: 21_250, createdAt: '2027-01-14T08:05:00.000Z' }));
    expect(view(markup)).toMatchObject({ amount: '+86 250 so‘m', text: 'L-1157 · 65 000 + ustama 21 250 · ushlab turilgan' });
    const sale = publicNotification(sellerOrderNotification('103', { status: 'CONFIRMED', orderId: '9201', orderNumber: 'L-1201', productName: 'Simsiz quloqchinlar', streamCode: 'p3v9tx', fee: 86_250, createdAt: '2027-01-14T05:47:00.000Z' }));
    expect(view(sale)).toMatchObject({ label: 'Yangi sotuv', tone: 'info', amount: null, text: 'Operator buyurtmani tasdiqladi. Haqingiz 86 250 so‘m — mijoz to‘lagach yoziladi.' });
    const refused = publicNotification(sellerOrderNotification('104', { status: 'REFUSED', orderId: '9098', orderNumber: 'L-1098', productName: 'Simsiz quloqchinlar', streamCode: 'k7m2qa', fee: 65_000, createdAt: '2027-01-13T11:30:00.000Z' }));
    expect(view(refused)).toMatchObject({ label: 'Rad etildi', tone: 'danger', heading: 'Simsiz quloqchinlar · k7m2qa', amount: null, text: 'Mijoz posilkani olmadi. Haq yozilmaydi.' });
    // Backend matni (mock ham shunday): rad etilganda haq yo'q.
    expect(refused.body).toBe('L-1098 · Simsiz quloqchinlar ×1');
  });

  it('real backend (faqat orderId, orderNumber, status) — sarlavha backend matni, summa yo‘q', () => {
    const real = notification({ body: 'L-1183 · Simsiz quloqchinlar ×1. Sotuvchi haqi: 65 000 so‘m', data: { orderId: '9183', orderNumber: 'L-1183', status: 'DELIVERED' } });
    expect(view(real)).toEqual({
      label: 'Yetkazildi', tone: 'success', heading: 'L-1183 · Simsiz quloqchinlar ×1. Sotuvchi haqi: 65 000 so‘m', amount: null,
      text: 'Ushlab turilgan: odatda 1–2 kunda «mavjud»ga o‘tadi', short: 'L-1183',
    });
    expect(view(notification({ type: 'seller_new_sale', title: 'Yangi sotuv', body: 'L-1201 · Simsiz quloqchinlar ×1', data: { orderNumber: 'L-1201' } })))
      .toMatchObject({ heading: 'L-1201 · Simsiz quloqchinlar ×1', text: 'Operator buyurtmani tasdiqladi. Haq mijoz to‘lagach yoziladi.' });
  });
});

describe('pul xabarlari (xabar-pul)', () => {
  it('to‘landi: karta, so‘rov sanasi, soliq; kelmasa — backend matni', () => {
    const paid = notification({
      type: 'withdrawal_paid', title: 'Pul o‘tkazildi', body: 'Pul kartangizga o‘tkazildi: 685 575 so‘m. So‘rov 692 500 so‘m, 1% soliq 6 925 so‘m.',
      data: { withdrawalId: '77', amount: 692_500, tax: 6_925, net: 685_575, cardMask: '8600 **** **** 7731', requestedAt: '2027-01-14T09:37:00.000Z' },
    });
    expect(view(paid)).toEqual({
      label: 'Pul o‘tkazildi', tone: 'success', heading: 'Kartangizga o‘tkazildi', amount: '685 575 so‘m',
      text: 'Uzcard ···· 7731 · so‘rov 14.01.2027: 692 500 so‘m, 1% soliq 6 925 so‘m. SMS ham yuborildi.', short: 'Uzcard ···· 7731',
    });
    expect(view({ ...paid, data: { withdrawalId: '77' } })).toMatchObject({ amount: null, text: paid.body });
  });

  it('o‘tmadi va rad etildi: so‘rov vaqti, sabab (kelmasa o‘rinbosar)', () => {
    const failed = notification({ type: 'withdrawal_failed', data: { amount: 130_000, net: 128_700, cardMask: '9860 **** **** 8825', requestedAt: '2027-01-14T07:47:00.000Z', reason: 'karta bloklangan' } });
    expect(view(failed)).toMatchObject({
      label: 'To‘lov o‘tmadi', heading: 'Pul kartaga o‘tmadi', amount: '130 000 so‘m',
      text: 'Humo ···· 8825 · so‘rov 14.01.2027, 12:47. Sabab: karta bloklangan. Summa balansingizga qaytdi — kartani tekshirib, qayta so‘rov yuboring. SMS ham yuborildi.',
    });
    const rejected = notification({ type: 'withdrawal_rejected', data: { amount: 50_000, cardMask: '8600 **** **** 7731', requestedAt: '2027-01-14T07:47:00.000Z' } });
    expect(view(rejected)).toMatchObject({ label: 'Rad etildi', heading: 'Pul yechish so‘rovi rad etildi', text: 'So‘rov 14.01.2027, 12:47 · Uzcard ···· 7731. Sabab: sabab ko‘rsatilmagan. Summa balansingizda qoldi.' });
  });

  it('karta yorlig‘i: brend taklifdan yoki raqam boshidan; 4 raqamdan kam — yo‘q', () => {
    expect(cardLabel({ cardMask: '8600 **** **** 7731' }, t)).toBe('Uzcard ···· 7731');
    expect(cardLabel({ cardMask: '5614 **** **** 1200' }, t)).toBe('Uzcard ···· 1200');
    expect(cardLabel({ cardMask: '**** 4412', cardBrand: 'humo' }, t)).toBe('Humo ···· 4412');
    expect(cardLabel({ cardMask: '4444 **** **** 0001' }, t)).toBe('Karta ···· 0001');
    expect(cardLabel({ cardMask: '*12' }, t)).toBeNull();
    expect(cardLabel({}, t)).toBeNull();
  });
});

describe('«Offer qoldig‘i tugadi» (sotuvchi va xodim)', () => {
  const stock = publicNotification(outOfStockNotification('105', 'U-0001', { productId: '504', name: 'Bolalar termos shishasi' }, '2027-01-12T13:02:00.000Z'));

  it('sotuvchiga — sahifa ochib bo‘lmaydi; adminga — optovik va yopildi', () => {
    expect(view(stock)).toMatchObject({ label: 'Qoldiq tugadi', tone: 'neutral', heading: 'Bolalar termos shishasi', text: 'Offer qoldig‘i tugadi: yangi sahifa ochib bo‘lmaydi.' });
    expect(view(stock, 'ADMIN')).toMatchObject({ heading: 'Bolalar termos shishasi', text: 'Namuna Savdo MChJ · qoldiq 0 — offer sotuvchilarga yopildi' });
    // Real backend: faqat productId — sarlavha backend matni.
    const real = { ...stock, data: { productId: '504' } };
    expect(view(real, 'SUPERADMIN')).toMatchObject({ heading: stock.body, text: 'Qoldiq 0 — offer sotuvchilarga yopildi' });
  });

  it('boshqa kartalarning turi — belgisiz, backend sarlavhasi va matni', () => {
    expect(notificationKind('inbound_received')).toBeNull();
    expect(view(notification({ type: 'inbound_received', title: 'Postavka qabul qilindi', body: 'Postavka P-12: 40 dona qabul qilindi.' }), 'WHOLESALER'))
      .toEqual({ label: null, tone: null, heading: 'Postavka qabul qilindi', amount: null, text: 'Postavka P-12: 40 dona qabul qilindi.', short: 'Postavka qabul qilindi' });
  });
});

describe('firibgarlik chorasi (xabar-sotuvchi «3 · Choralar»; backend b0e9ab7 BE-66 `data = {action, streamId, streamCode}`)', () => {
  const base = { userId: 'U-0107', streamId: '501', streamCode: 'm5t8kd', createdAt: '2027-01-14T08:42:00.000Z' };

  it('ogohlantirish — backend sarlavhasi va matni, belgi chora turidan, sarlavha — sahifa kodi', () => {
    const warn = publicNotification(fraudMeasureNotification('201', { ...base, action: 'WARN', reason: '51 lid, yaroqli 55% (28 / 51) — chegara 60%' }));
    expect(warn).toMatchObject({ type: 'fraud_measure', title: 'Ogohlantirish', data: { action: 'WARN', streamId: '501', streamCode: 'm5t8kd' } });
    expect(Object.keys(warn.data).sort()).toEqual(['action', 'streamCode', 'streamId']);
    expect(view(warn)).toMatchObject({
      label: 'Ogohlantirish', tone: 'warning', heading: 'Sahifa m5t8kd',
      text: 'Sahifa m5t8kd bo‘yicha sizga ogohlantirish berildi. Sabab: 51 lid, yaroqli 55% (28 / 51) — chegara 60%. Takrorlansa sahifa to‘xtatilishi mumkin.',
    });
  });

  it('sahifa to‘xtatildi — backend matni va kelgan lidlar haqida bitta qo‘shimcha gap', () => {
    const stop = publicNotification(fraudMeasureNotification('202', { ...base, action: 'STOP_STREAM', reason: '11.01 dagi ogohlantirishdan keyin ham yaroqli lid 53%, tasdiq 21% (64 lid).' }));
    expect(view(stop)).toMatchObject({
      label: 'Sahifa to‘xtatildi', tone: 'neutral', heading: 'Sahifa m5t8kd',
      text: 'Sahifa m5t8kd to‘xtatildi — yangi buyurtma qabul qilinmaydi. Sabab: 11.01 dagi ogohlantirishdan keyin ham yaroqli lid 53%, tasdiq 21% (64 lid). Kelgan lidlar operatorlarda qoladi.',
    });
    // sahifa kodi xavfsiz bo'lmasa — backend kodni tashlaydi, sarlavha — backend sarlavhasi
    const noCode = publicNotification(fraudMeasureNotification('203', { ...base, action: 'STOP_STREAM', streamCode: 'a b', reason: 'Sabab' }));
    expect(view(noCode)).toMatchObject({ heading: 'Sahifa to‘xtatildi', text: 'Sahifangiz to‘xtatildi — yangi buyurtma qabul qilinmaydi. Sabab: Sabab. Kelgan lidlar operatorlarda qoladi.' });
  });

  it('bloklash — sahifasiz: sarlavha backend matni; backend yubormaydigan chora va noma’lum tur — belgisiz', () => {
    const block = publicNotification(fraudMeasureNotification('205', { ...base, action: 'BLOCK_AFFILIATE', streamId: null, streamCode: null, reason: 'Reklamada «100% kafolat» va soxta sharhlar' }));
    expect(view(block)).toMatchObject({
      label: 'Sotuvchi bloklandi', tone: 'danger', heading: 'Hisobingiz bloklandi',
      text: 'Hisobingiz bloklandi, hamma sahifalaringiz to‘xtatildi. Sabab: Reklamada «100% kafolat» va soxta sharhlar. Savol bo‘lsa — qo‘llab-quvvatlashga yozing.',
    });
    expect(view(notification({ type: 'fraud_measure', title: 'Chora', body: 'Matn', data: { action: 'HOLD_FEE' } }))).toMatchObject({ label: null, heading: 'Chora', text: 'Matn.' });
    expect(view(notification({ type: 'fraud_measure', title: 'Chora', body: 'Matn', data: { action: 'REVOKE_BONUS' } }))).toMatchObject({ label: null, heading: 'Chora', text: 'Matn.' });
  });

  it('mijoz raqami ko‘rinmaydi (3-mezon) — sabab ichidagi telefon niqoblanadi', () => {
    const phone = publicNotification(fraudMeasureNotification('206', { ...base, action: 'WARN', reason: 'Mijoz +998 90 123 45 67 bir xil' }));
    expect(view(phone).text).toContain('Mijoz ****4567 bir xil');
    expect(view(phone).text).not.toMatch(/90 123 45 67/);
  });
});

describe('guruhlar va qo‘ng‘iroqcha matni', () => {
  const items = mockNotifications(NOW).filter((item) => item.userId === 'U-0001').map(publicNotification);

  it('Bugun, Kecha, sana — yangisi tepada (Toshkent kuni)', () => {
    const groups = groupNotifications([...items].reverse(), NOW, t);
    expect(groups.map((group) => [group.label, group.items.map((item) => item.id)])).toEqual([
      ['Bugun', ['101', '102', '103']],
      ['Kecha', ['104']],
      ['12.01.2027', ['105']],
    ]);
    // 00:10 Toshkent — hali «Bugun» (UTC bo'yicha kecha).
    expect(groupNotifications([notification({ createdAt: '2027-01-13T19:10:00.000Z' })], NOW, t)[0].label).toBe('Bugun');
  });

  it('title: son va o‘qilmaganlar qisqasi', () => {
    expect(plain(bellTitle(items, 2, 'AFFILIATE', t))).toBe(
      'Bildirishnomalar: 2 — Simsiz quloqchinlar · k7m2qa — yetkazildi, +65 000 so‘m; Simsiz quloqchinlar · p3v9tx — yetkazildi, +86 250 so‘m',
    );
    expect(bellTitle([], 0, 'ADMIN', t)).toBe('Bildirishnomalar: 0');
  });
});
