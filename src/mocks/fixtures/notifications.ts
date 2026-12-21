/**
 * Kabinet xabarlari (FE-30, BE-47): har foydalanuvchiga o'ziniki — `GET /notifications` faqat joriy foydalanuvchi
 * xabarlarini beradi (backend `recipient.userId`), boshqa foydalanuvchi ID si so'rovda yo'q.
 *
 * Turlar, sarlavha va `body` — backend matni (`apps/notification-service`: `order-sms.ts` SELLER_MESSAGES va
 * `sellerMessageBody`, `cabinet-messages.controller.ts` onStockDepleted, `order-sms.controller.ts` onWithdrawalPaid va
 * onWithdrawalFailed). `data` dagi `productName`, `streamCode`, `fee`, `markup`, `wholesalerName` — faqat ko'rinish
 * uchun taklif (docs/api-taklif/fe-30-bildirishnomalar.md §2–§3): backend hozir `orderId`, `orderNumber`, `status`
 * (buyurtma), `productId` (qoldiq) va `withdrawalId` (pul) yuboradi. Havola maydonlari backenddagidek: `leadId` yo'q,
 * pul xabarida faqat `withdrawalId`.
 *
 * ID — raqam (backend `ParseLeadIdPipe`: raqam bo'lmasa 400).
 * Namuna — umumiy-bildirishnomalar (Jasur T., «2 ta yangi») va xabar-xodim (admin «Qoldiq tugadi»).
 */
export interface MockNotification {
  id: string;
  /** Qabul qiluvchi (backend `recipient.userId`) — javobda yo'q. */
  userId: string;
  type: string;
  title: string;
  body: string;
  isRead: boolean;
  data: Record<string, unknown>;
  createdAt: string;
}

const SELLER = 'U-0001';
const OTHER_SELLER = 'U-0010';
/** Faol admin va superadmin (backend `identity.user.active-by-role`). */
export const MOCK_STAFF_RECIPIENTS = ['U-0007', 'U-0008'] as const;
const WHOLESALER_NAME = 'Namuna Savdo MChJ';

const money = (amount: number) => String(Math.round(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

export type SellerOrderStatus = 'CONFIRMED' | 'DELIVERED' | 'REFUSED';

const SELLER_MESSAGES: Record<SellerOrderStatus, { type: string; title: string }> = {
  CONFIRMED: { type: 'seller_new_sale', title: 'Yangi sotuv' },
  DELIVERED: { type: 'seller_delivered', title: 'Yetkazildi' },
  REFUSED: { type: 'seller_refused', title: 'Rad etildi' },
};

export interface SellerOrderEvent {
  userId?: string;
  status: SellerOrderStatus;
  orderId: string;
  orderNumber: string;
  productId?: string;
  productName: string;
  streamCode: string;
  /** Sotuvchi haqi (ustama bilan), so'm; rad etilganda — yozilmaydi. */
  fee: number;
  markup?: number;
  createdAt: string;
  isRead?: boolean;
}

/** Backend `sellerMessageBody`: «L-1183 · Simsiz quloqchinlar ×1. Sotuvchi haqi: 65 000 so‘m» (rad etilganda haqsiz). */
export function sellerOrderNotification(id: string, event: SellerOrderEvent): MockNotification {
  const kind = SELLER_MESSAGES[event.status];
  const head = `${event.orderNumber} · ${event.productName} ×1`;
  return {
    id,
    userId: event.userId ?? SELLER,
    type: kind.type,
    title: kind.title,
    body: event.status !== 'REFUSED' && event.fee > 0 ? `${head}. Sotuvchi haqi: ${money(event.fee)} so‘m` : head,
    isRead: event.isRead ?? false,
    data: {
      orderId: event.orderId,
      orderNumber: event.orderNumber,
      status: event.status,
      // ko'rinish uchun taklif (fe-30 §2); `leadId` backendda yo'q — mockda ham yo'q (havola Lidlar ro'yxatiga)
      productId: event.productId ?? '501',
      productName: event.productName,
      streamCode: event.streamCode,
      fee: event.status === 'REFUSED' ? null : event.fee,
      markup: event.markup ?? 0,
    },
    createdAt: event.createdAt,
  };
}

/** Backend onStockDepleted: «Offer qoldig‘i tugadi» — har qabul qiluvchiga bittadan. */
export function outOfStockNotification(id: string, userId: string, product: { productId: string; name: string }, createdAt: string, isRead = false): MockNotification {
  return {
    id,
    userId,
    type: 'offer_out_of_stock',
    title: 'Offer qoldig‘i tugadi',
    body: `«${product.name}» omborda qolmadi — yangi buyurtma qoldiq kelguncha yaratilmaydi.`,
    isRead,
    // `productName`, `wholesalerName` — taklif (fe-30 §2)
    data: { productId: product.productId, productName: product.name, wholesalerName: WHOLESALER_NAME },
    createdAt,
  };
}

export interface WithdrawalResultEvent {
  userId?: string;
  /** Sotuvchining so'rovi (`GET /affiliate/withdrawals` dagi `id`); backend hodisasida doim bor. */
  withdrawalId: string;
  /** So'ralgan summa, so'm. */
  amount: number;
  /** Kartaga (soliqdan keyin), so'm. */
  net: number;
  cardMask?: string | null;
  createdAt: string;
  isRead?: boolean;
}

/**
 * Backend onWithdrawalPaid (`finance.withdrawal.paid`) va onWithdrawalFailed (`finance.withdrawal.failed`): sarlavha,
 * `withdrawalPaidText` / `withdrawalFailedText` matni va `data: { withdrawalId }` — aynan shu, boshqa maydon yo'q.
 */
export function withdrawalNotification(id: string, result: 'PAID' | 'FAILED', event: WithdrawalResultEvent): MockNotification {
  const card = event.cardMask ? ` (karta *${event.cardMask.slice(-4)})` : '';
  return {
    id,
    userId: event.userId ?? SELLER,
    type: result === 'PAID' ? 'withdrawal_paid' : 'withdrawal_failed',
    title: result === 'PAID' ? 'Pul o‘tkazildi' : 'Pul kartaga o‘tmadi',
    body: result === 'PAID'
      ? `Pul kartangizga o‘tkazildi: ${money(event.net)} so‘m. So‘rov ${money(event.amount)} so‘m, 1% soliq ${money(event.amount - event.net)} so‘m.`
      : `${money(event.net)} so‘m kartangizga${card} o‘tmadi. Pul balansingizda qoldi — kartani tekshirib, yangi so‘rov yuboring.`,
    isRead: event.isRead ?? false,
    data: { withdrawalId: event.withdrawalId },
    createdAt: event.createdAt,
  };
}

/**
 * Backend `fraud.measure.applied` hodisasi (BE-66, `FraudMeasureEvent`): faqat sotuvchiga ko'rinadigan uch chora —
 * ogohlantirish, sahifani to'xtatish (qaror yoki admin to'xtatishi), bloklash.
 */
export interface FraudMeasureEvent {
  /** Sotuvchi (`affiliateId`). */
  userId: string;
  action: 'WARN' | 'STOP_STREAM' | 'BLOCK_AFFILIATE';
  streamId: string | null;
  streamCode: string | null;
  /** Admin yozgan sabab. */
  reason: string;
  createdAt: string;
}

/** Sahifa kodi — faqat xavfsiz belgilar (backend `streamCodeOf`); boshqasi — kodsiz matn. */
const safeCode = (code: string | null) => (code && /^[A-Za-z0-9_-]{1,32}$/.test(code.trim()) ? code.trim() : null);

/** Backend matni (notification-service `lead-messages.ts` `fraudMeasureMessage`): sarlavha va kabinet matni. */
function fraudMeasureText(action: FraudMeasureEvent['action'], rawReason: string, streamCode: string | null): { title: string; body: string } {
  const reason = rawReason.trim().slice(0, 1000);
  const because = reason ? ` Sabab: ${reason}` : '';
  const dot = reason && !/[.!?]$/.test(reason) ? '.' : '';
  const code = safeCode(streamCode);
  switch (action) {
    case 'WARN':
      return { title: 'Ogohlantirish', body: `${code ? `Sahifa ${code} bo‘yicha sizga` : 'Sizga'} ogohlantirish berildi.${because}${dot} Takrorlansa sahifa to‘xtatilishi mumkin.` };
    case 'STOP_STREAM':
      return { title: 'Sahifa to‘xtatildi', body: `${code ? `Sahifa ${code}` : 'Sahifangiz'} to‘xtatildi — yangi buyurtma qabul qilinmaydi.${because}${dot}` };
    case 'BLOCK_AFFILIATE':
      return { title: 'Hisobingiz bloklandi', body: `Hisobingiz bloklandi, hamma sahifalaringiz to‘xtatildi.${because}${dot} Savol bo‘lsa — qo‘llab-quvvatlashga yozing.` };
  }
}

/**
 * Backend (BE-66, `lead-messages.controller.ts` `onFraudMeasure`): `fraud.measure.applied` → sotuvchiga kabinet xabari
 * `fraud_measure`, `data = {action, streamId, streamCode}` (chora va hodisa ID si, qoida, lid — yo'q).
 */
export function fraudMeasureNotification(id: string, event: FraudMeasureEvent): MockNotification {
  const { userId, action, streamId, streamCode, reason, createdAt } = event;
  return {
    id, userId, type: 'fraud_measure', ...fraudMeasureText(action, reason, streamCode), isRead: false,
    data: { action, streamId, streamCode: safeCode(streamCode) }, createdAt,
  };
}

/** Javobdagi ko'rinish (`NotificationDto`) — qabul qiluvchisiz. */
export function publicNotification({ id, type, title, body, isRead, data, createdAt }: MockNotification): Omit<MockNotification, 'userId'> {
  return { id, type, title, body, isRead, data, createdAt };
}

/** Toshkent soati `hh:mm` — `now` dan `days` kun oldin (UTC+5, yozgi vaqt yo'q). */
function tashkentAt(now: number, days: number, clock: string): string {
  const day = new Date(now + 5 * 3_600_000 - days * 86_400_000).toISOString().slice(0, 10);
  return new Date(`${day}T${clock}:00+05:00`).toISOString();
}

/**
 * Boshlang'ich xabarlar. `now` — e2e da qat'iy vaqt (soatga bog'liq bo'lmasin), dev da `Date.now()`: bugungi xabar
 * hozirdan keyin bo'lib qolmasin — dizayn soati o'tmagan bo'lsa, shuncha daqiqa oldin.
 */
export function mockNotifications(now = Date.now()): MockNotification[] {
  const today = (clock: string, fallbackMinutes: number) => {
    const at = tashkentAt(now, 0, clock);
    return Date.parse(at) <= now ? at : new Date(now - fallbackMinutes * 60_000).toISOString();
  };
  const termos = { productId: '504', name: 'Bolalar termos shishasi' };
  return [
    sellerOrderNotification('101', { status: 'DELIVERED', orderId: '9183', orderNumber: 'L-1183', productName: 'Simsiz quloqchinlar', streamCode: 'k7m2qa', fee: 65_000, createdAt: today('13:42', 4) }),
    sellerOrderNotification('102', { status: 'DELIVERED', orderId: '9157', orderNumber: 'L-1157', productName: 'Simsiz quloqchinlar', streamCode: 'p3v9tx', fee: 86_250, markup: 21_250, createdAt: today('13:05', 41) }),
    sellerOrderNotification('103', { status: 'CONFIRMED', orderId: '9201', orderNumber: 'L-1201', productName: 'Simsiz quloqchinlar', streamCode: 'p3v9tx', fee: 86_250, markup: 21_250, createdAt: today('10:47', 179), isRead: true }),
    sellerOrderNotification('104', { status: 'REFUSED', orderId: '9098', orderNumber: 'L-1098', productName: 'Simsiz quloqchinlar', streamCode: 'k7m2qa', fee: 65_000, createdAt: tashkentAt(now, 1, '16:30'), isRead: true }),
    outOfStockNotification('105', SELLER, termos, tashkentAt(now, 2, '18:02'), true),
    // Admin va superadmin (xabar-xodim): shu hodisa, har biriga o'z xabari.
    ...MOCK_STAFF_RECIPIENTS.map((userId, index) => outOfStockNotification(String(106 + index), userId, termos, tashkentAt(now, 2, '18:02'))),
    // Boshqa sotuvchi (Sevara) — Jasur ko'rmaydi (TC4).
    sellerOrderNotification('110', { userId: OTHER_SELLER, status: 'DELIVERED', orderId: '9244', orderNumber: 'L-1244', productId: '502', productName: 'Oshxona tarozisi', streamCode: 'r8d2wf', fee: 65_000, createdAt: today('12:20', 60) }),
  ];
}
