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

  it('sotuvchi: firibgarlik chorasi — «Sifat va choralar», shu chora oynasi', () => {
    expect(getNotificationPath(item('fraud_measure', { actionId: '4', action: 'WARN' }), 'AFFILIATE')).toBe('/affiliate/quality?measure=4');
    expect(getNotificationPath(item('fraud_measure', { actionId: 7 }), 'AFFILIATE')).toBe('/affiliate/quality?measure=7');
    expect(getNotificationPath(item('fraud_measure'), 'AFFILIATE')).toBe('/affiliate/quality');
    expect(getNotificationPath(item('fraud_measure', { actionId: '4' }), 'ADMIN')).toBeNull();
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
