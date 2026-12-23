import type { UserRole } from '../../auth/model/authTypes';
import { PROBLEM_ORDERS_PATH } from '../../problemOrders/lib/problemOrderView';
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
 *  - offer narxi o‘zgardi (BE-68 `offer_price_changed`, `{productId, previousPrice, price}`) → sotuvchiga offer kartasi;
 *  - firibgarlik chorasi (BE-66 `fraud_measure`, `{action, streamId, streamCode}` — chora ID si yo'q) → «Sifat va
 *    choralar»;
 *  - qayta qo‘ng‘iroq vaqti yaqin (BE-66 `lead_callback_reminder`, `{leadId, callbackAt}`) → operatorga «Ish joyi»
 *    (§4: «Ish joyi: vaqtida lid navbatda birinchi»);
 *  - ushlangan haq muddati o‘tdi (BE-65 `fraud_fee_overdue`, `{mode, maxDays, leadIds}`) → admin va superadminga
 *    «Ushlangan haqlar»;
 *  - partiya sotuvdan chiqdi (BE-58 `lot_blocked`, `{lots}`) → admin va superadminga «Qoldiq»;
 *  - bazaviy narx so‘rovi tasdiqlandi / rad etildi (BE-68 `base_price_approved|rejected`, `{requestId, productId}`) →
 *    optovikka shu mahsulot kartasi;
 *  - optovik partiyasi: muddat yaqin, sotuvdan chiqdi, qaytarib olish so‘roviga javob (BE-58, BE-57
 *    `lot_expiry_warning`, `lot_blocked_wholesaler`, `lot_return_scheduled`, `lot_return_rejected`) → optovikka
 *    «Qoldiq» (§4: «Qoldiq → «Muddat»; partiya»); haftalik sotilmayotganlar (BE-98 `lot_stale_weekly`, `{listPath}`)
 *    → «Qoldiq» → «Sekin sotilayotgan» tabi (backend `listPath` bilan bir xil yo'l);
 *  - optovikka topshirish akti tayyor, topshirildi, bekor qilindi (BE-57 `wholesaler_return_ready|handed|cancelled`,
 *    `{actId}`) → optovikka «Qaytgan tovar va brak» (OT-aktlar);
 *  - nazoratchiga kunlik muammoli buyurtmalar (BE-96 `problem_orders_daily`, `{date, total, counts, path}`) →
 *    «Buyurtmalar» → «Muammoli» tabi (FE-74; backend `path` `/supervisor/problem-orders` — frontendda yo'l boshqa);
 *  - Elchi prognozi yuborilmadi (BE-101 `elchi_forecast_failed`, `{date, channel, path}`) → admin va superadminga
 *    Integratsiyalar → «Elchi prognozi» (FE-79; backend `path` `/admin/elchi-forecast` — frontendda yo'l boshqa);
 *  - haftalik baho kvotasi bajarilmadi (BE-89 `call_review_quota_weekly`, `{weekStart, weekEnd, required, operators,
 *    path}`) → nazoratchiga va adminga «Qo‘ng‘iroq yozuvlari» (kvota kartasi; FE-64; backend `path`
 *    `/supervisor/call-reviews` — frontendda yo'l boshqa).
 * Sahifasi yo'q tur (umumiy e’lon `broadcast`, adminga qaytarib olish so‘rovi `lot_return_requested`, boshqa rollar)
 * — null: xabar faqat o'qilgan bo'ladi, matni backenddan.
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
      case 'offer_out_of_stock':
      case 'offer_price_changed': {
        const productId = id(data.productId);
        return productId ? `/affiliate/offers/${encodeURIComponent(productId)}` : '/affiliate/offers';
      }
      // Firibgarlik chorasi → «Sifat va choralar» (backend chora ID sini bermaydi — `?measure=` qo'yilmaydi).
      case 'fraud_measure':
        return '/affiliate/quality';
      default:
        return null;
    }
  }
  if (staff) {
    switch (notification.type) {
      case 'offer_out_of_stock':
      case 'lot_blocked':
        return '/admin/inventory';
      case 'fraud_fee_overdue':
        return '/admin/fraud/fees';
      case 'elchi_forecast_failed':
        return '/admin/integrations/forecast';
      case 'call_review_quota_weekly':
        return '/admin/recordings';
      default:
        return null;
    }
  }
  if (role === 'OPERATOR_LEAD') return notification.type === 'lead_callback_reminder' ? '/operator' : null;
  if (role === 'SUPERVISOR') {
    if (notification.type === 'problem_orders_daily') return PROBLEM_ORDERS_PATH;
    return notification.type === 'call_review_quota_weekly' ? '/supervisor/recordings' : null;
  }
  if (role === 'WHOLESALER') {
    switch (notification.type) {
      case 'base_price_approved':
      case 'base_price_rejected': {
        const productId = id(data.productId);
        return productId ? `/wholesaler/products/${encodeURIComponent(productId)}` : '/wholesaler/products';
      }
      case 'lot_stale_weekly':
        return '/wholesaler/stock/stale-lots';
      case 'lot_expiry_warning':
      case 'lot_blocked_wholesaler':
      case 'lot_return_scheduled':
      case 'lot_return_rejected':
        return '/wholesaler/stock';
      case 'wholesaler_return_ready':
      case 'wholesaler_return_handed':
      case 'wholesaler_return_cancelled':
        return '/wholesaler/returns';
      case 'wholesaler_paid': {
        // FE-51: «Pul o‘tkazildi» (`data: { settlementId, number }`) — shu akt sahifasi.
        const settlementId = id(data.settlementId);
        return settlementId ? `/wholesaler/payments/acts/${encodeURIComponent(settlementId)}` : '/wholesaler/payments/acts';
      }
      default:
        return null;
    }
  }
  return null;
}
