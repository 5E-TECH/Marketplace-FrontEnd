import { describe, expect, it } from 'vitest';
import type { UserRole } from '../../auth/model/authTypes';
import type { AppNotification } from '../model/notificationTypes';
import { getNotificationPath, withdrawalsPath } from './notificationPath';

const item = (type: string, data: Record<string, unknown> = {}): AppNotification => ({
  id: '1', type, title: '', body: '', isRead: false, data, createdAt: '2027-01-14T08:42:00.000Z',
});

// Backend `data` shakllari (apps/notification-service, be908a7): order-sms.controller.ts sellerMessage va
// onWithdrawalPaid/onWithdrawalFailed, cabinet-messages.controller.ts onStockDepleted.
const ORDER = { orderId: '9183', orderNumber: 'L-1183', status: 'DELIVERED' };

describe('bildirishnoma bosilsa ochiladigan sahifa (umumiy-bildirishnomalar §4)', () => {
  it('QA 12-16: «Pul o‘tkazildi» va «To‘lov o‘tmadi» — «Pul yechish so‘rovlari» tabi, shu so‘rov', () => {
    expect(getNotificationPath(item('withdrawal_paid', { withdrawalId: '4' }), 'AFFILIATE')).toBe('/affiliate/balance?tab=withdrawals&withdrawal=4');
    expect(getNotificationPath(item('withdrawal_failed', { withdrawalId: '77' }), 'AFFILIATE')).toBe('/affiliate/balance?tab=withdrawals&withdrawal=77');
    // backend hali yubormaydi (taklif) — kelsa ham shu tab
    expect(getNotificationPath(item('withdrawal_rejected', { withdrawalId: '78' }), 'AFFILIATE')).toBe('/affiliate/balance?tab=withdrawals&withdrawal=78');
    // ID raqam bo'lib kelsa ham, bo'sh joy bilan kelsa ham
    expect(getNotificationPath(item('withdrawal_paid', { withdrawalId: 12 }), 'AFFILIATE')).toBe('/affiliate/balance?tab=withdrawals&withdrawal=12');
    expect(getNotificationPath(item('withdrawal_paid', { withdrawalId: ' 13 ' }), 'AFFILIATE')).toBe('/affiliate/balance?tab=withdrawals&withdrawal=13');
  });

  it('QA 12-16: so‘rov ID si yo‘q yoki yaroqsiz — baribir «Pul yechish so‘rovlari» tabi', () => {
    for (const data of [{}, { withdrawalId: '' }, { withdrawalId: '   ' }, { withdrawalId: null }, { withdrawalId: { id: 4 } }]) {
      expect(getNotificationPath(item('withdrawal_paid', data), 'AFFILIATE')).toBe('/affiliate/balance?tab=withdrawals');
      expect(getNotificationPath(item('withdrawal_failed', data), 'AFFILIATE')).toBe('/affiliate/balance?tab=withdrawals');
    }
    expect(withdrawalsPath('a&b=c')).toBe('/affiliate/balance?tab=withdrawals&withdrawal=a%26b%3Dc');
  });

  it('sotuvchi: buyurtma xabarlari — backend `leadId` yubormaydi, Lidlar filtrsiz; «Yetkazildi» — Balans, shu buyurtma', () => {
    expect(getNotificationPath(item('seller_new_sale', { ...ORDER, status: 'CONFIRMED' }), 'AFFILIATE')).toBe('/affiliate/leads');
    expect(getNotificationPath(item('seller_refused', { ...ORDER, status: 'REFUSED' }), 'AFFILIATE')).toBe('/affiliate/leads');
    expect(getNotificationPath(item('seller_delivered', ORDER), 'AFFILIATE')).toBe('/affiliate/balance?order=9183');
    expect(getNotificationPath(item('seller_delivered', { orderId: 9183 }), 'AFFILIATE')).toBe('/affiliate/balance?order=9183');
    expect(getNotificationPath(item('seller_delivered'), 'AFFILIATE')).toBe('/affiliate/balance');
    // taklif: `leadId` kelsa — shu lid
    expect(getNotificationPath(item('seller_new_sale', { ...ORDER, leadId: '7001' }), 'AFFILIATE')).toBe('/affiliate/leads?lead=7001');
  });

  it('sotuvchi: offer qoldig‘i tugadi — offer kartasi; productId yo‘q — offerlar', () => {
    expect(getNotificationPath(item('offer_out_of_stock', { productId: '504' }), 'AFFILIATE')).toBe('/affiliate/offers/504');
    expect(getNotificationPath(item('offer_out_of_stock'), 'AFFILIATE')).toBe('/affiliate/offers');
  });

  it('b0e9ab7: sotuvchi — firibgarlik chorasi (`{action, streamId, streamCode}`) → «Sifat va choralar», chora ID siz', () => {
    expect(getNotificationPath(item('fraud_measure', { action: 'WARN', streamId: '501', streamCode: 'm5t8kd' }), 'AFFILIATE')).toBe('/affiliate/quality');
    expect(getNotificationPath(item('fraud_measure', { action: 'BLOCK_AFFILIATE', streamId: null, streamCode: null }), 'AFFILIATE')).toBe('/affiliate/quality');
    expect(getNotificationPath(item('fraud_measure', { action: 'WARN' }), 'ADMIN')).toBeNull();
  });

  it('b0e9ab7: yangi turlar — sahifasi bor bo‘lsa shu sahifa, rol mos bo‘lmasa yoki sahifa yo‘q bo‘lsa — sahifasiz', () => {
    // BE-68: offer narxi o'zgardi → sotuvchiga offer kartasi
    expect(getNotificationPath(item('offer_price_changed', { productId: '504', previousPrice: 185000, price: 199000 }), 'AFFILIATE')).toBe('/affiliate/offers/504');
    expect(getNotificationPath(item('offer_price_changed'), 'AFFILIATE')).toBe('/affiliate/offers');
    // BE-66: qayta qo'ng'iroq vaqti yaqin → operatorga «Ish joyi» (§4: vaqtida lid navbatda birinchi)
    expect(getNotificationPath(item('lead_callback_reminder', { leadId: '1284', callbackAt: '2027-01-14T09:35:00.000Z' }), 'OPERATOR_LEAD')).toBe('/operator');
    expect(getNotificationPath(item('lead_callback_reminder', { leadId: '1284' }), 'SUPERVISOR')).toBeNull();
    // BE-65: ushlangan haq muddati o'tdi → admin va superadminga «Ushlangan haqlar»
    expect(getNotificationPath(item('fraud_fee_overdue', { mode: 'REMIND', maxDays: 30, leadIds: ['1242'] }), 'ADMIN')).toBe('/admin/fraud/fees');
    expect(getNotificationPath(item('fraud_fee_overdue', { mode: 'RELEASED', maxDays: 30, leadIds: ['1242'] }), 'SUPERADMIN')).toBe('/admin/fraud/fees');
    expect(getNotificationPath(item('fraud_fee_overdue', { mode: 'REMIND' }), 'AFFILIATE')).toBeNull();
    // BE-101: Elchi prognozi yuborilmadi → admin va superadminga «Elchi prognozi» (backend `path` boshqa yo'l)
    const forecastFailed = item('elchi_forecast_failed', { date: '2026-12-22', channel: 'stub', path: '/admin/elchi-forecast' });
    expect(getNotificationPath(forecastFailed, 'ADMIN')).toBe('/admin/integrations/forecast');
    expect(getNotificationPath(forecastFailed, 'SUPERADMIN')).toBe('/admin/integrations/forecast');
    expect(getNotificationPath(forecastFailed, 'FINANCE')).toBeNull();
    // BE-58: partiya sotuvdan chiqdi → admin va superadminga «Qoldiq»
    expect(getNotificationPath(item('lot_blocked', { lots: ['31'] }), 'ADMIN')).toBe('/admin/inventory');
    expect(getNotificationPath(item('lot_blocked', { lots: ['31'] }), 'SUPERADMIN')).toBe('/admin/inventory');
    // BE-68: bazaviy narx so'rovi ko'rib chiqildi → optovikka shu mahsulot
    expect(getNotificationPath(item('base_price_approved', { requestId: '7', productId: '88', decision: 'APPROVED' }), 'WHOLESALER')).toBe('/wholesaler/products/88');
    expect(getNotificationPath(item('base_price_rejected', { requestId: '8', productId: 89, decision: 'REJECTED' }), 'WHOLESALER')).toBe('/wholesaler/products/89');
    expect(getNotificationPath(item('base_price_rejected', { requestId: '8' }), 'WHOLESALER')).toBe('/wholesaler/products');
    expect(getNotificationPath(item('base_price_approved', { productId: '88' }), 'ADMIN')).toBeNull();
    // BE-58/BE-57: optovik partiyasi → «Qoldiq» (§4: «Qoldiq → «Muddat»; partiya»)
    for (const type of ['lot_expiry_warning', 'lot_blocked_wholesaler', 'lot_return_scheduled', 'lot_return_rejected']) {
      expect(getNotificationPath(item(type, { lotId: '12' }), 'WHOLESALER')).toBe('/wholesaler/stock');
    }
    // BE-98: haftalik sotilmayotgan partiyalar → «Qoldiq» → «Sekin sotilayotgan» (backend `listPath` bilan bir xil)
    expect(getNotificationPath(item('lot_stale_weekly', { lotCount: 2, listPath: '/wholesaler/stock/stale-lots' }), 'WHOLESALER')).toBe('/wholesaler/stock/stale-lots');
    expect(getNotificationPath(item('lot_stale_weekly', {}), 'WHOLESALER')).toBe('/wholesaler/stock/stale-lots');
    // BE-57: optovikka topshirish akti → «Qaytgan tovar va brak» (OT-aktlar)
    for (const type of ['wholesaler_return_ready', 'wholesaler_return_handed', 'wholesaler_return_cancelled']) {
      expect(getNotificationPath(item(type, { actId: 'OT-000012' }), 'WHOLESALER')).toBe('/wholesaler/returns');
      expect(getNotificationPath(item(type, { actId: 'OT-000012' }), 'ADMIN')).toBeNull();
    }
    // BE-96 (FE-74): nazoratchiga kunlik muammoli buyurtmalar → «Buyurtmalar» → «Muammoli» (backend `path` emas)
    expect(getNotificationPath(item('problem_orders_daily', { date: '2026-12-16', total: 4, path: '/supervisor/problem-orders' }), 'SUPERVISOR')).toBe('/supervisor/orders/problems');
    expect(getNotificationPath(item('problem_orders_daily', { path: '/supervisor/problem-orders' }), 'ADMIN')).toBeNull();
    // BE-89 (FE-64): haftalik baho kvotasi bajarilmadi → «Qo‘ng‘iroq yozuvlari» (kvota kartasi; backend `path` emas)
    const quota = item('call_review_quota_weekly', { weekStart: '2026-12-14', weekEnd: '2026-12-20', required: 5, operators: [{ operatorId: '22', reviews: 2 }], path: '/supervisor/call-reviews' });
    expect(getNotificationPath(quota, 'SUPERVISOR')).toBe('/supervisor/recordings');
    expect(getNotificationPath(quota, 'ADMIN')).toBe('/admin/recordings');
    expect(getNotificationPath(quota, 'SUPERADMIN')).toBe('/admin/recordings');
    expect(getNotificationPath(quota, 'OPERATOR_LEAD')).toBeNull();
    // sahifasi yo'q turlar — matni backenddan, havolasiz (backend `path` ham ishlatilmaydi)
    for (const [type, role] of [['broadcast', 'AFFILIATE'], ['broadcast', 'ADMIN'], ['broadcast', 'SUPERVISOR'], ['lot_return_requested', 'ADMIN'], ['lot_blocked', 'WHOLESALER'], ['lot_expiry_warning', 'ADMIN']] as const) {
      expect(getNotificationPath(item(type, { path: '/supervisor/problem-orders' }), role)).toBeNull();
    }
  });

  it('admin va superadmin: qoldiq tugadi → «Qoldiq»; boshqa tur va rol — sahifasiz', () => {
    expect(getNotificationPath(item('offer_out_of_stock', { productId: '504' }), 'ADMIN')).toBe('/admin/inventory');
    expect(getNotificationPath(item('offer_out_of_stock', { productId: '504' }), 'SUPERADMIN')).toBe('/admin/inventory');
    expect(getNotificationPath(item('seller_delivered', ORDER), 'ADMIN')).toBeNull();
    expect(getNotificationPath(item('inbound_received', { shipmentId: '5' }), 'WHOLESALER')).toBeNull();
    expect(getNotificationPath(item('return_submitted'), 'AFFILIATE')).toBeNull();
  });

  it('optovik: «Pul o‘tkazildi» (`wholesaler_paid`, `{settlementId, number}`) — shu akt; ID yo‘q — aktlar ro‘yxati', () => {
    expect(getNotificationPath(item('wholesaler_paid', { settlementId: '12', number: 'AS-000012' }), 'WHOLESALER'))
      .toBe('/wholesaler/payments/acts/12');
    expect(getNotificationPath(item('wholesaler_paid', { settlementId: 12 }), 'WHOLESALER')).toBe('/wholesaler/payments/acts/12');
    expect(getNotificationPath(item('wholesaler_paid'), 'WHOLESALER')).toBe('/wholesaler/payments/acts');
    for (const role of ['AFFILIATE', 'FINANCE', 'ADMIN', 'SUPERADMIN', undefined] as (UserRole | undefined)[]) {
      expect(getNotificationPath(item('wholesaler_paid', { settlementId: '12' }), role)).toBeNull();
    }
  });

  it('pul xabari boshqa rolda (moliya, admin, rolsiz) — sotuvchi Balansiga olib bormaydi', () => {
    const roles: (UserRole | undefined)[] = ['FINANCE', 'ADMIN', 'SUPERADMIN', 'WHOLESALER', undefined];
    for (const role of roles) {
      expect(getNotificationPath(item('withdrawal_paid', { withdrawalId: '4' }), role)).toBeNull();
      expect(getNotificationPath(item('withdrawal_payout_failed', { withdrawalId: '4' }), role)).toBeNull();
    }
  });
});
