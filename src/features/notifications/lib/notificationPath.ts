import type { UserRole } from '../../auth/model/authTypes';
import type { AppNotification } from '../model/notificationTypes';

const id = (value: unknown): string | null => {
  const textValue = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  return textValue ? textValue : null;
};
const withQuery = (path: string, key: string, value: string | null) => (value ? `${path}?${key}=${encodeURIComponent(value)}` : path);

/**
 * Bildirishnoma bosilganda ochiladigan sahifa (umumiy-bildirishnomalar §4 «Bosilsa ochiladi»):
 *  - «Yangi sotuv», «Rad etildi» → Lidlar, shu lid (`?lead=`; `leadId` — taklif, fe-30 §1);
 *  - «Yetkazildi» → Balans, shu buyurtmaning harakat qatori (`?order=`);
 *  - «Pul o‘tkazildi / o‘tmadi / rad etildi» → Balans, «Pul yechish so‘rovlari» (`?withdrawal=`);
 *  - «Offer qoldig‘i tugadi» → sotuvchiga offer kartasi, adminga «Qoldiq».
 * Lidlar va Balans sahifalari o'z kartalarida quriladi (FE-06, FE-07) — so'rov parametrini ular o'qiydi.
 * Sahifasi yo'q tur (boshqa rollar) — null: xabar faqat o'qilgan bo'ladi.
 */
export function getNotificationPath(notification: AppNotification, role: UserRole | undefined): string | null {
  const { data } = notification;
  const staff = role === 'ADMIN' || role === 'SUPERADMIN';
  if (role === 'AFFILIATE') {
    switch (notification.type) {
      case 'seller_new_sale':
      case 'seller_refused':
        return withQuery('/affiliate/leads', 'lead', id(data.leadId));
      case 'seller_delivered':
        return withQuery('/affiliate/balance', 'order', id(data.orderId));
      case 'withdrawal_paid':
      case 'withdrawal_failed':
      case 'withdrawal_rejected':
        return withQuery('/affiliate/balance', 'withdrawal', id(data.withdrawalId));
      case 'offer_out_of_stock': {
        const productId = id(data.productId);
        return productId ? `/affiliate/offers/${encodeURIComponent(productId)}` : '/affiliate/offers';
      }
      default:
        return null;
    }
  }
  if (staff && notification.type === 'offer_out_of_stock') return '/admin/inventory';
  return null;
}
