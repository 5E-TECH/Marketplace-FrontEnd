import { Ban, CircleCheck, CircleDot, CircleMinus, CirclePause, CircleX, Lock, LockOpen, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { addDays, tashkentClock, tashkentDate, tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import { formatMoneyNbsp } from '../../../shared/ui/MoneyText/formatMoney';
import { FRAUD_RULES } from '../../adminFraud/model/fraudTypes';
import type { UserRole } from '../../auth/model/authTypes';
import type { AppNotification } from '../model/notificationTypes';

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

export type NotificationTone = 'success' | 'info' | 'danger' | 'neutral' | 'warning';

/** Holat belgisi (umumiy-bildirishnomalar «Qoidalar»): matn + ikonka + rang. */
export interface NotificationKind {
  label: TranslationKey;
  tone: NotificationTone;
  icon: LucideIcon;
}

/**
 * Backend turlari (BE-47, `apps/notification-service`): sotuvchiga «Yangi sotuv, yetkazildi, rad etildi»
 * (`order-sms.ts` SELLER_MESSAGES), «Pul o‘tkazildi» va «o‘tmadi» (BE-24, BE-32), sotuvchi va adminga «Offer qoldig‘i
 * tugadi» (`cabinet-messages.controller.ts`). `withdrawal_rejected` — taklif (fe-30 §3): backend hali yubormaydi.
 * Qolgan turlar (optovik, moliya, nazoratchi — boshqa kartalar) belgisiz: sarlavha va matn backenddan.
 */
const KINDS: Record<string, NotificationKind> = {
  seller_new_sale: { label: 'notifications.kind.newSale', tone: 'info', icon: CircleDot },
  seller_delivered: { label: 'notifications.kind.delivered', tone: 'success', icon: CircleCheck },
  seller_refused: { label: 'notifications.kind.refused', tone: 'danger', icon: CircleX },
  withdrawal_paid: { label: 'notifications.kind.paid', tone: 'success', icon: CircleCheck },
  withdrawal_failed: { label: 'notifications.kind.payFailed', tone: 'danger', icon: CircleX },
  withdrawal_rejected: { label: 'notifications.kind.refused', tone: 'danger', icon: CircleX },
  offer_out_of_stock: { label: 'notifications.kind.outOfStock', tone: 'neutral', icon: CircleMinus },
};

export const notificationKind = (type: string): NotificationKind | null => KINDS[type] ?? null;

/**
 * Firibgarlik chorasi (taklif fe-46 §4, `fraud_measure`; xabar-sotuvchi «3 · Choralar»): belgi chora turidan — nomi
 * FE-21 admin qarori bilan bir xil. Backend hozir bu xabarni yubormaydi.
 */
const FRAUD_KINDS: Record<string, NotificationKind> = {
  WARN: { label: 'fr.action.WARN', tone: 'warning', icon: TriangleAlert },
  STOP_STREAM: { label: 'fr.action.STOP_STREAM', tone: 'neutral', icon: CirclePause },
  HOLD_FEE: { label: 'fr.action.HOLD_FEE', tone: 'warning', icon: Lock },
  RELEASE_FEE: { label: 'fr.action.RELEASE_FEE', tone: 'success', icon: LockOpen },
  BLOCK_AFFILIATE: { label: 'fr.action.BLOCK_AFFILIATE', tone: 'danger', icon: Ban },
};

/** Panel qatori: holat belgisi, nima bo'ldi (sarlavha), summa (o'ngda) va izoh. */
export interface NotificationView {
  kind: NotificationKind | null;
  heading: string;
  amount: string | null;
  text: string | null;
  /** Oyna ro'yxati uchun qisqa nom: «k7m2qa» (sahifa kodi) yoki sarlavha. */
  short: string;
}

const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null);
const amountOf = (value: unknown): number | null => {
  const number = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof number === 'number' && Number.isFinite(number) ? number : null;
};

/** «8600 **** **** 7731» → «Uzcard ···· 7731» (karta niqobi BE-32 `cardMask`; brend taklif `cardBrand` yoki prefiksdan). */
export function cardLabel(data: Record<string, unknown>, t: Translate): string | null {
  const mask = text(data.cardMask);
  const digits = mask?.replace(/\D/g, '') ?? '';
  if (digits.length < 4) return null;
  const brandCode = text(data.cardBrand)?.toUpperCase() ?? (digits.startsWith('9860') ? 'HUMO' : digits.startsWith('8600') || digits.startsWith('5614') ? 'UZCARD' : null);
  const brand = brandCode === 'HUMO' ? 'Humo' : brandCode === 'UZCARD' ? 'Uzcard' : t('notifications.cardOther');
  return t('notifications.card', { brand, last4: digits.slice(-4) });
}

const money = (value: number, t: Translate) => t('notifications.sum', { amount: formatMoneyNbsp(value) });

/**
 * Bildirishnoma → panel qatori (xabar-sotuvchi, xabar-pul, xabar-xodim). Taklif maydonlari (`productName`,
 * `streamCode`, `fee`, `net`, `cardMask` …, docs/api-taklif/fe-30-bildirishnomalar.md) kelsa — dizayndagi matn;
 * kelmasa — backend `body` (unda buyurtma raqami, tovar va haq bor), sarlavha ostida turning izohi.
 */
export function describeNotification(notification: AppNotification, role: UserRole | undefined, t: Translate): NotificationView {
  const { data } = notification;
  const kind = notificationKind(notification.type);
  const body = text(notification.body);
  const product = text(data.productName);
  const stream = text(data.streamCode);
  const productLine = product ? (stream ? `${product} · ${stream}` : product) : null;

  switch (notification.type) {
    case 'seller_new_sale': {
      const fee = amountOf(data.fee);
      return {
        kind, amount: null, short: stream ?? product ?? text(data.orderNumber) ?? '',
        heading: productLine ?? body ?? '',
        text: productLine && fee !== null ? t('notifications.text.newSale', { fee: money(fee, t) }) : t('notifications.text.newSaleShort'),
      };
    }
    case 'seller_delivered': {
      const fee = amountOf(data.fee);
      const markup = amountOf(data.markup);
      const order = text(data.orderNumber);
      const detail = !productLine || !order ? t('notifications.text.deliveredShort')
        : markup && fee !== null && fee > markup
          ? t('notifications.text.deliveredMarkup', { order, base: formatMoneyNbsp(fee - markup), markup: formatMoneyNbsp(markup) })
          : t('notifications.text.delivered', { order });
      return {
        kind, short: stream ?? product ?? order ?? '',
        heading: productLine ?? body ?? '',
        amount: productLine && fee !== null ? `+${money(fee, t)}` : null,
        text: detail,
      };
    }
    case 'seller_refused':
      return { kind, amount: null, short: stream ?? product ?? text(data.orderNumber) ?? '', heading: productLine ?? body ?? '', text: t('notifications.text.refused') };
    case 'withdrawal_paid': {
      const net = amountOf(data.net);
      const requested = amountOf(data.amount);
      const tax = amountOf(data.tax);
      const card = cardLabel(data, t);
      const date = text(data.requestedAt);
      const full = card && date && requested !== null && tax !== null;
      return {
        kind, heading: t('notifications.head.paid'), short: card ?? t('notifications.head.paid'),
        amount: net !== null ? money(net, t) : null,
        text: full ? t('notifications.text.paid', { card, date: tashkentDay(date), amount: money(requested, t), tax: money(tax, t) }) : body,
      };
    }
    case 'withdrawal_failed':
    case 'withdrawal_rejected': {
      const failed = notification.type === 'withdrawal_failed';
      const requested = amountOf(data.amount) ?? amountOf(data.net);
      const card = cardLabel(data, t);
      const date = text(data.requestedAt);
      const reason = text(data.reason) ?? t('notifications.reasonTbd');
      // xabar-pul: «so‘rov 14.01.2027, 12:47» — so'rov vaqti bilan (bir kunda bitta so'rov bo'lsa ham).
      const params = card && date ? { card, date: tashkentDateTime(date), reason } : null;
      return {
        kind, heading: t(failed ? 'notifications.head.payFailed' : 'notifications.head.rejected'), short: card ?? t(failed ? 'notifications.head.payFailed' : 'notifications.head.rejected'),
        amount: requested !== null ? money(requested, t) : null,
        text: params ? t(failed ? 'notifications.text.payFailed' : 'notifications.text.rejected', params) : body,
      };
    }
    case 'offer_out_of_stock': {
      const staff = role === 'ADMIN' || role === 'SUPERADMIN';
      const wholesaler = text(data.wholesalerName);
      return {
        kind, amount: null, short: product ?? body ?? '',
        heading: product ?? body ?? '',
        text: !staff ? t('notifications.text.outOfStock')
          : wholesaler ? t('notifications.text.outOfStockAdmin', { wholesaler }) : t('notifications.text.outOfStockAdminShort'),
      };
    }
    case 'fraud_measure': {
      const action = text(data.action) ?? '';
      const rule = text(data.rule);
      const ruleName = rule && (FRAUD_RULES as readonly string[]).includes(rule) ? t(`fr.rule.${rule as (typeof FRAUD_RULES)[number]}`) : null;
      const ruleLower = ruleName ? ruleName.charAt(0).toLocaleLowerCase('uz') + ruleName.slice(1) : null;
      const lead = text(typeof data.leadId === 'number' ? String(data.leadId) : data.leadId);
      const heading = lead && stream ? t('sq.notif.headingLead', { lead, code: stream })
        : stream && ruleLower ? t('sq.notif.headingStream', { code: stream, rule: ruleLower })
          : text(notification.title) ?? body ?? '';
      const next = action === 'WARN' && rule === 'QUALITY' ? t('sq.notif.warnNext')
        : action === 'STOP_STREAM' ? t('sq.notif.stopNext')
          : action === 'HOLD_FEE' ? (typeof data.maxDays === 'number' && data.maxDays > 0 ? t('sq.notif.holdNext', { days: data.maxDays }) : t('sq.notif.holdNextShort')) : null;
      return {
        kind: FRAUD_KINDS[action] ?? null, amount: null, short: stream ?? (lead ? `L-${lead}` : heading),
        heading, text: [body ? (/[.!?…]$/.test(body) ? body : `${body}.`) : null, next].filter(Boolean).join(' ') || null,
      };
    }
    default:
      // Boshqa kartalarning turlari: backend sarlavhasi va matni o'zgarishsiz.
      return { kind: null, heading: text(notification.title) ?? body ?? '', amount: null, text: text(notification.title) ? body : null, short: text(notification.title) ?? body ?? '' };
  }
}

export interface NotificationGroup {
  /** `YYYY-MM-DD` (Toshkent). */
  day: string;
  label: string;
  items: AppNotification[];
}

/** Yangisi tepada, kunlar bo'yicha: «Bugun», «Kecha», keyin sana (Toshkent kuni). */
export function groupNotifications(items: readonly AppNotification[], now: number, t: Translate): NotificationGroup[] {
  const today = tashkentDate(now);
  const yesterday = addDays(today, -1);
  const sorted = [...items].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const groups: NotificationGroup[] = [];
  for (const item of sorted) {
    const time = Date.parse(item.createdAt);
    const day = Number.isNaN(time) ? '' : tashkentDate(time);
    let group = groups.at(-1);
    if (!group || group.day !== day) {
      const label = day === today ? t('notifications.today') : day === yesterday ? t('notifications.yesterday') : tashkentDay(item.createdAt);
      group = { day, label, items: [] };
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}

/** «13:42» — Toshkent vaqti, 24 soatlik. */
export const notificationTime = (createdAt: string): string => {
  const time = Date.parse(createdAt);
  return Number.isNaN(time) ? '' : tashkentClock(time);
};

/**
 * Qo'ng'iroqcha `title`i (karkas-E 1.7): «Bildirishnomalar: 2 — Simsiz quloqchinlar · k7m2qa — yetkazildi, +65 000 so‘m; …».
 * Faqat o'qilmaganlar; son 0 bo'lsa — «Bildirishnomalar: 0».
 */
export function bellTitle(items: readonly AppNotification[], unread: number, role: UserRole | undefined, t: Translate): string {
  const head = t('notifications.bell', { count: unread });
  if (!unread) return head;
  const parts = items.filter((item) => !item.isRead).slice(0, 5).map((item) => {
    const view = describeNotification(item, role, t);
    const label = view.kind ? t(view.kind.label).toLocaleLowerCase('uz') : null;
    return [view.heading, [label, view.amount].filter(Boolean).join(', ')].filter(Boolean).join(' — ');
  });
  return parts.length ? `${head} — ${parts.join('; ')}` : head;
}
