import type { UserRole } from '../../auth/model/authTypes';
import type { AppNotification } from '../model/notificationTypes';

const id = (value: unknown): string | null => {
  const textValue = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  return textValue ? textValue : null;
};
const withQuery = (path: string, key: string, value: string | null) => (value ? `${path}?${key}=${encodeURIComponent(value)}` : path);

/**
 * Balans → «Pul yechish so‘rovlari» tabi (`?tab=withdrawals`); so'rov ID si bo'lsa — `&withdrawal=<id>`, Balans sahifasi
 * shu so'rovni ajratib ko'rsatadi. ID kelmasa ham tab ochiladi (sotuvchi o'z so'rovlarini ko'radi).
 */
export const withdrawalsPath = (withdrawalId: string | null): string =>
  `/affiliate/balance?tab=withdrawals${withdrawalId ? `&withdrawal=${encodeURIComponent(withdrawalId)}` : ''}`;

/**
 * Bildirishnoma bosilganda ochiladigan sahifa (umumiy-bildirishnomalar §4 «Bosilsa ochiladi»). Maydonlar — backend
 * `data` si (`apps/notification-service`):
 *  - «Yangi sotuv», «Rad etildi» (`{orderId, orderNumber, status}`) → Lidlar. Backend `leadId` yubormaydi — filtrsiz
 *    ro'yxat; `leadId` kelsa (taklif, fe-30 §2) — shu lid (`?lead=`);
 *  - «Yetkazildi» (`{orderId, orderNumber, status}`) → Balans, shu buyurtmaning harakat qatori (`?order=`);
 *  - «Pul o‘tkazildi», «To‘lov o‘tmadi» (`{withdrawalId}`) va «rad etildi» (taklif) → Balans, «Pul yechish so‘rovlari»,
 *    shu so'rov ajratilgan (`?tab=withdrawals&withdrawal=`);
 *  - «Offer qoldig‘i tugadi» (`{productId}`) → sotuvchiga offer kartasi, adminga «Qoldiq»;
 *  - firibgarlik chorasi (taklif fe-46, `{actionId}`) → «Sifat va choralar» (`?measure=`).
 * Sahifasi yo'q tur (boshqa rollar va kartalar) — null: xabar faqat o'qilgan bo'ladi.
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
        return withdrawalsPath(id(data.withdrawalId));
      case 'offer_out_of_stock': {
        const productId = id(data.productId);
        return productId ? `/affiliate/offers/${encodeURIComponent(productId)}` : '/affiliate/offers';
      }
      // Firibgarlik chorasi (taklif fe-46 §4) → «Sifat va choralar», shu chora oynasi ochiq.
      case 'fraud_measure':
        return withQuery('/affiliate/quality', 'measure', id(data.actionId));
      default:
        return null;
    }
  }
  if (staff && notification.type === 'offer_out_of_stock') return '/admin/inventory';
  // FE-51: optovikka «Pul o‘tkazildi» (`wholesaler_paid`, `data: { settlementId, number }`) — shu akt sahifasi.
  if (role === 'WHOLESALER' && notification.type === 'wholesaler_paid') {
    const settlementId = id(data.settlementId);
    return settlementId ? `/wholesaler/payments/acts/${encodeURIComponent(settlementId)}` : '/wholesaler/payments/acts';
  }
  return null;
}
