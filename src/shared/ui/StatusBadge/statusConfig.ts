import { Archive, Ban, CalendarClock, CircleAlert, CircleCheck, CircleDot, CircleMinus, CirclePause, CircleQuestionMark, CircleX, Clock, FileCheck, Package, Pencil, ScanBarcode, TriangleAlert, Undo2, type LucideIcon } from 'lucide-react';
import type { TranslationKey } from '../../i18n/translations';
import type { BadgeTone } from '../Badge/Badge';

/**
 * Holat → rang (komponentlar-E §1, §33): bir holat — bir rang hamma joyda. Ikonka ohangdan:
 * info `CircleDot` · warning `Clock` · success `CircleCheck` · danger `CircleX` · neutral `CircleMinus`.
 * Kod — backend qiymati (T5); nomi — `status.<oila>.<KOD>` tarjimasi.
 */
export const TONE_ICON: Partial<Record<BadgeTone, LucideIcon>> = {
  info: CircleDot,
  warning: Clock,
  success: CircleCheck,
  danger: CircleX,
  neutral: CircleMinus,
  yellow: CircleAlert,
  orange: TriangleAlert,
};

export interface StatusEntry {
  tone: BadgeTone;
  icon?: LucideIcon;
}

export const STATUS_FAMILIES = {
  /** Lid (TZ 5, content-spec 3.4) — 8 holat. */
  lead: {
    NEW: { tone: 'info' },
    BOOKED: { tone: 'warning' },
    CALLBACK: { tone: 'warning' },
    CONFIRMED: { tone: 'success' },
    REJECTED: { tone: 'danger' },
    INVALID: { tone: 'neutral' },
    MERGED: { tone: 'neutral' },
    NO_CONTACT: { tone: 'neutral' },
  },
  /** Buyurtma va posilka (BUY-2, T5) — 13 holat; RETURN_REQUESTED — «Qaytarish so'raldi» (admin-buyurtmalar, FE-26). */
  order: {
    CONFIRMED: { tone: 'info' },
    PICKING: { tone: 'warning' },
    PACKED: { tone: 'warning' },
    HANDED_TO_ELCHI: { tone: 'warning' },
    IN_TRANSIT: { tone: 'warning' },
    DELIVERED: { tone: 'success' },
    REMITTED: { tone: 'success' },
    SETTLED: { tone: 'neutral' },
    REFUSED: { tone: 'danger' },
    RETURNING: { tone: 'danger' },
    RETURNED_GRADED: { tone: 'neutral' },
    CANCELLED: { tone: 'danger' },
    RETURN_REQUESTED: { tone: 'warning', icon: Undo2 },
  },
  /** Narx qarori (TZ 2.6, A.8) — 4 holat; Qizil saqlanmaydi. */
  price: {
    GREEN: { tone: 'success' },
    YELLOW: { tone: 'yellow' },
    ORANGE: { tone: 'orange' },
    RED: { tone: 'danger' },
  },
  /** Pul yechish (MOL-5, T5): PROCESSING ekranda «Tasdiqlandi»; ikkinchi tasdiq — kodsiz ichki bosqich. */
  payout: {
    REQUESTED: { tone: 'warning' },
    SECOND_APPROVAL: { tone: 'warning' },
    APPROVED: { tone: 'info' },
    PROCESSING: { tone: 'info' },
    PAID: { tone: 'success' },
    REJECTED: { tone: 'danger' },
    FAILED: { tone: 'danger' },
  },
  /** Foydalanuvchi (ADM-3): Faol · Nofaol · Bloklangan (`Ban`). */
  user: {
    ACTIVE: { tone: 'success' },
    INACTIVE: { tone: 'neutral' },
    BLOCKED: { tone: 'danger', icon: Ban },
  },
  /** Sotuvchi sahifasi (T3 stream.status; sotuvchi-sahifalarim): OUT_OF_STOCK — offer qoldig'i 0 (offerdan). */
  stream: {
    ACTIVE: { tone: 'success' },
    STOPPED: { tone: 'neutral', icon: CirclePause },
    OUT_OF_STOCK: { tone: 'neutral', icon: Package },
    PAUSED: { tone: 'neutral', icon: CirclePause },
  },
  /** Mahsulot (BE-07 `ProductStatus`; admin-mahsulotlar): BLOCKED — `isBlocked` («To'xtatilgan»). */
  product: {
    PENDING_REVIEW: { tone: 'warning' },
    ACTIVE: { tone: 'success' },
    REJECTED: { tone: 'danger' },
    DRAFT: { tone: 'neutral', icon: Pencil },
    BLOCKED: { tone: 'neutral', icon: CirclePause },
    ARCHIVED: { tone: 'neutral', icon: Archive },
    OUT_OF_STOCK: { tone: 'neutral' },
  },
  /** Postavka (T4 inbound_shipment, admin-postavka «Ariza yo‘li»). */
  shipment: {
    DECLARED: { tone: 'info' },
    IN_TRANSIT: { tone: 'warning' },
    RECEIVED: { tone: 'success' },
    DISCREPANCY: { tone: 'danger' },
    /** Optovik e'londan keyin bekor qilgan (FE-23, taklif §6) — ro'yxatda qoladi. */
    CANCELLED: { tone: 'danger' },
  },
  /** Yig'ish vazifasi (T4 fulfillment_task, ombor-yigish): «Yig'ilmoqda» — boshlangan, hali to'liq emas. */
  task: {
    TO_PICK: { tone: 'neutral' },
    PICKING: { tone: 'warning' },
    PICKED: { tone: 'info' },
    PACKED: { tone: 'success' },
    HANDED_OVER: { tone: 'success' },
  },
  /** Optovik (BE-07 `ShopStatus`, admin-optoviklar): «Tekshiruvda» — M2 da o'zi ro'yxatdan o'tgan. */
  wholesaler: {
    PENDING: { tone: 'warning', icon: Clock },
    ACTIVE: { tone: 'success' },
    SUSPENDED: { tone: 'neutral', icon: CirclePause },
    REJECTED: { tone: 'danger' },
  },
  /** Komissiya shartnomasi (OPT-1): yo'q — mahsulot va postavka yopiq. */
  contract: {
    SIGNED: { tone: 'success', icon: FileCheck },
    MISSING: { tone: 'warning', icon: TriangleAlert },
  },
  /**
   * Inventarizatsiya (FE-75, OMB-7; ombor-inventarizatsiya holatlari): rejalashtirilgan · sanalmoqda · farq > 0,5% ·
   * yakunlandi. OVER_THRESHOLD — server kodi emas: tasdiq kutayotgan (REVIEW) va farqi chegaradan oshgan vazifa.
   */
  inventoryCount: {
    PLANNED: { tone: 'info', icon: CalendarClock },
    COUNTING: { tone: 'warning', icon: ScanBarcode },
    REVIEW: { tone: 'orange', icon: Clock },
    OVER_THRESHOLD: { tone: 'danger', icon: TriangleAlert },
    COMPLETED: { tone: 'success' },
    CANCELLED: { tone: 'neutral', icon: Ban },
  },
} as const satisfies Record<string, Record<string, StatusEntry>>;

export type StatusFamily = keyof typeof STATUS_FAMILIES;
export type StatusCode<F extends StatusFamily> = keyof (typeof STATUS_FAMILIES)[F] & string;

/** Jadvalda yo'q kod (eski backend: `PAID`, `FULFILLED`; yoki keyin qo'shilgan holat) — neytral belgi. */
export const UNKNOWN_STATUS: StatusEntry = { tone: 'neutral', icon: CircleQuestionMark };

/** Kod jadvalda bormi — server kodi kutilganlardan biri ekanini tekshirish uchun. */
export function isKnownStatus<F extends StatusFamily>(family: F, code: unknown): code is StatusCode<F> {
  return typeof code === 'string' && Object.hasOwn(STATUS_FAMILIES[family], code);
}

/** Holat ko'rinishi; noma'lum kod — `UNKNOWN_STATUS` (sahifa qulamaydi). */
export function statusEntry(family: StatusFamily, code: unknown): StatusEntry {
  return isKnownStatus(family, code) ? (STATUS_FAMILIES[family] as Record<string, StatusEntry>)[code] : UNKNOWN_STATUS;
}

/** Holat nomi kaliti: `status.lead.NEW` va hokazo (statusTranslations.ts). */
export function statusKey<F extends StatusFamily>(family: F, code: StatusCode<F>): TranslationKey {
  return `status.${family}.${code}` as TranslationKey;
}
