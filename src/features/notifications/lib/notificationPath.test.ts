import { describe, expect, it } from 'vitest';
import type { AppNotification } from '../model/notificationTypes';
import { getNotificationPath } from './notificationPath';

const item = (type: string, data: Record<string, unknown> = {}): AppNotification => ({
  id: '1', type, title: '', body: '', isRead: false, data, createdAt: '2027-01-14T08:42:00.000Z',
});

describe('bildirishnoma bosilsa ochiladigan sahifa (umumiy-bildirishnomalar §4)', () => {
  it('sotuvchi: lid, balans qatori, pul so‘rovi, offer kartasi', () => {
    expect(getNotificationPath(item('seller_new_sale', { leadId: 'L-1201' }), 'AFFILIATE')).toBe('/affiliate/leads?lead=L-1201');
    expect(getNotificationPath(item('seller_refused', { orderId: '9098' }), 'AFFILIATE')).toBe('/affiliate/leads');
    expect(getNotificationPath(item('seller_delivered', { orderId: 9183 }), 'AFFILIATE')).toBe('/affiliate/balance?order=9183');
    expect(getNotificationPath(item('withdrawal_paid', { withdrawalId: '77' }), 'AFFILIATE')).toBe('/affiliate/balance?withdrawal=77');
    expect(getNotificationPath(item('withdrawal_failed'), 'AFFILIATE')).toBe('/affiliate/balance');
    expect(getNotificationPath(item('offer_out_of_stock', { productId: '504' }), 'AFFILIATE')).toBe('/affiliate/offers/504');
    expect(getNotificationPath(item('offer_out_of_stock'), 'AFFILIATE')).toBe('/affiliate/offers');
  });

  it('admin va superadmin: qoldiq tugadi → «Qoldiq»; boshqa tur va rol — sahifasiz', () => {
    expect(getNotificationPath(item('offer_out_of_stock', { productId: '504' }), 'ADMIN')).toBe('/admin/inventory');
    expect(getNotificationPath(item('offer_out_of_stock', { productId: '504' }), 'SUPERADMIN')).toBe('/admin/inventory');
    expect(getNotificationPath(item('seller_delivered', { orderId: '9183' }), 'ADMIN')).toBeNull();
    expect(getNotificationPath(item('inbound_received', { shipmentId: '5' }), 'WHOLESALER')).toBeNull();
    expect(getNotificationPath(item('return_submitted'), 'AFFILIATE')).toBeNull();
  });
});
