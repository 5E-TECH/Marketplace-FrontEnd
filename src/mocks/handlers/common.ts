import { http } from 'msw';
import { db, type MockNotification } from '../db';
import { categoryTree } from '../fixtures/adminProducts';
import {
  fraudMeasureNotification,
  MOCK_STAFF_RECIPIENTS,
  mockNotifications,
  outOfStockNotification,
  publicNotification,
  sellerOrderNotification,
  withdrawalNotification,
  type FraudMeasureEvent,
  type SellerOrderEvent,
  type WithdrawalResultEvent,
} from '../fixtures/notifications';
import { REGION_TREE } from '../fixtures/regions';
import { API, fail, ok, pageOf } from '../utils';
import { currentMockUser } from './auth';

let notificationSeq = 200;

/** E2E: xabarlarni qat'iy vaqtga nisbatan qayta qurish (soatga bog'liq bo'lmasin; `resetMockDb` dan keyin). */
export function resetMockNotifications(now: number): void {
  notificationSeq = 200;
  db.notifications = mockNotifications(now);
}

/**
 * Backend `order.status.changed` → sotuvchi xabari (BE-47 TC1): faqat shu buyurtma sotuvchisiga. E2E va dev da
 * «buyurtma yetkazildi» hodisasini takrorlaydi — keyingi so'rovda (polling) qo'ng'iroqchada ko'rinadi.
 */
export function pushMockSellerOrderNotification(event: SellerOrderEvent): MockNotification {
  const item = sellerOrderNotification(String((notificationSeq += 1)), event);
  db.notifications.push(item);
  return item;
}

/**
 * Backend `finance.withdrawal.paid` / `finance.withdrawal.failed` → sotuvchiga «Pul o‘tkazildi» / «Pul kartaga o‘tmadi»
 * (SMS va kabinet; `data: { withdrawalId }`). E2E: so'rov — sotuvchi moliyasi mockidagi so'rov ID si.
 */
export function pushMockWithdrawalNotification(result: 'PAID' | 'FAILED', event: WithdrawalResultEvent): MockNotification {
  const item = withdrawalNotification(String((notificationSeq += 1)), result, event);
  db.notifications.push(item);
  return item;
}

/** Firibgarlik chorasi (BE-66): admin qarori (WARN, STOP_STREAM, BLOCK_AFFILIATE) → shu sotuvchiga kabinet xabari. */
export function pushMockFraudMeasureNotification(event: FraudMeasureEvent): MockNotification {
  const item = fraudMeasureNotification(String((notificationSeq += 1)), event);
  db.notifications.push(item);
  return item;
}

/** Tayyor kabinet xabari (shablon matni chaqiruvchida) — masalan BE-98 `lot_stale_weekly` (FE-76). */
export function pushMockNotification(item: Omit<MockNotification, 'id'>): MockNotification {
  const created = { ...item, id: String((notificationSeq += 1)) };
  db.notifications.push(created);
  return created;
}

/**
 * Backend `finance.wholesaler.paid` → optovikka «Pul o‘tkazildi» (FE-51, BE-47): `dedupeKey` `settlement:<id>:PAID` —
 * «To‘landi» takror bosilsa ham bitta xabar (bor bo'lsa — o'sha qaytadi).
 */
export function pushMockWholesalerPaidNotification(item: Omit<MockNotification, 'id'> & { data: { settlementId: string } }): MockNotification {
  const existing = db.notifications.find((entry) => entry.userId === item.userId && entry.type === item.type && entry.data.settlementId === item.data.settlementId);
  if (existing) return existing;
  const created = { ...item, id: String((notificationSeq += 1)) };
  db.notifications.push(created);
  return created;
}

/**
 * Offer qoldig'i 0 (backend `stock.depleted` → onStockDepleted): offer yopiladi, admin, superadmin va shu offerda
 * sahifasi bor sotuvchilarga «Offer qoldig‘i tugadi» (mock sahifalari — Jasur U-0001 niki).
 */
export function depleteMockOfferStock(productId: string, at = new Date().toISOString()): void {
  const offer = db.offers.find((item) => item.productId === productId);
  if (!offer) return;
  offer.stock = 0;
  offer.state = 'OUT_OF_STOCK';
  const owners = db.streams.some((stream) => stream.productId === productId) ? ['U-0001'] : [];
  for (const userId of new Set<string>([...MOCK_STAFF_RECIPIENTS, ...owners]))
    db.notifications.push(outOfStockNotification(String((notificationSeq += 1)), userId, { productId, name: offer.name }, at));
}

/**
 * Ommaviy xabar (BE-87) → sotuvchiga kabinet e’loni: `type: 'broadcast'`, sarlavha va matn — xabarniki, `data` — backend
 * `messageData` (`broadcastId`; offerli bo'lsa `offerId`, `offerName`, `action: 'CREATE_STREAM'`).
 */
export function pushMockBroadcastNotification(userId: string, message: { title: string; body: string; data: Record<string, unknown> }, at = new Date().toISOString()): MockNotification {
  const item: MockNotification = { id: String((notificationSeq += 1)), userId, type: 'broadcast', title: message.title, body: message.body, isRead: false, data: message.data, createdAt: at };
  db.notifications.push(item);
  return item;
}

/** Faqat joriy foydalanuvchiniki — boshqasining xabari ro'yxatda ham, `:id/read` da ham yo'q (backend 404). */
const own = (userId: string) => db.notifications.filter((item) => item.userId === userId);

/** Bildirishnomalar, viloyatlar va kategoriyalar (foydalanuvchilar — `staff.ts`; qoldiq, audit — `admin.ts`). */
export const commonHandlers = [
  http.get(`${API}/notifications`, ({ request, cookies }) => {
    const user = currentMockUser(request, cookies);
    if (!user) return fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan');
    const items = own(user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(publicNotification);
    return ok({ ...pageOf(items, new URL(request.url)), unreadCount: items.filter((item) => !item.isRead).length });
  }),
  http.patch(`${API}/notifications/read-all`, ({ request, cookies }) => {
    const user = currentMockUser(request, cookies);
    if (!user) return fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan');
    const unread = own(user.id).filter((item) => !item.isRead);
    unread.forEach((item) => { item.isRead = true; });
    return ok({ updated: unread.length });
  }),
  http.patch(`${API}/notifications/:id/read`, ({ request, cookies, params }) => {
    const user = currentMockUser(request, cookies);
    if (!user) return fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan');
    const item = own(user.id).find((notification) => notification.id === params.id);
    if (!item) return fail(404, 'NOT_FOUND', 'Xabarnoma topilmadi');
    item.isRead = true;
    return ok(publicNotification(item));
  }),

  http.get(`${API}/regions/tree`, () => ok(REGION_TREE)),

  // Ochiq kategoriyalar daraxti (offerlar filtri, optovik taklifi): faol kategoriyalar, BAD va muddat belgilari bilan.
  http.get(`${API}/categories`, () => ok(categoryTree(db.categories.filter((item) => item.isActive)))),
];
