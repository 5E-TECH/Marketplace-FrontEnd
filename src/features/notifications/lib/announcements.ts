import type { AppNotification } from '../model/notificationTypes';

/**
 * Sotuvchi «E’lonlar» (sotuvchi-elonlar №91; karkas-E: bildirishnomalar panelida «E’lonlar» tabi): admin yuborgan
 * ommaviy xabar (BE-87) — kabinet xabari `type: "broadcast"`, `data`: offerli — `{ broadcastId, offerId, offerName,
 * action: "CREATE_STREAM" }`, offersiz — `{ broadcastId }`. Mijoz ma'lumoti xabarda yo'q.
 */
export const ANNOUNCEMENT_TYPE = 'broadcast';
/** Backend `BROADCAST_OFFER_ACTION`: «Sahifa yaratish» → `POST /affiliate/streams { productId: offerId }`. */
export const CREATE_STREAM_ACTION = 'CREATE_STREAM';

export interface Announcement {
  notification: AppNotification;
  /** Xabardagi offer (bo'lsa); nomi bo'lmasa — null emas, `#id`. */
  offer: { id: string; name: string } | null;
  /** «Sahifa yaratish» tugmasi chiqadimi (`action = CREATE_STREAM` va offer ID bor). */
  createPage: boolean;
}

const idText = (value: unknown): string | null => {
  const raw = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  return /^[1-9]\d{0,18}$/.test(raw) ? raw : null;
};

export const isAnnouncement = (notification: AppNotification): boolean => notification.type === ANNOUNCEMENT_TYPE;

export function announcementOf(notification: AppNotification): Announcement | null {
  if (!isAnnouncement(notification)) return null;
  const { data } = notification;
  const offerId = idText(data.offerId);
  const offerName = typeof data.offerName === 'string' && data.offerName.trim() ? data.offerName.trim() : null;
  const offer = offerId ? { id: offerId, name: offerName ?? `#${offerId}` } : null;
  return { notification, offer, createPage: Boolean(offer) && data.action === CREATE_STREAM_ACTION };
}

/** Bir nechta sahifadan yig'ilgan e’lonlar: takrorsiz (sahifalar orasida siljish bo'lsa), yangisi tepada. */
export function collectAnnouncements(pages: readonly { items: readonly AppNotification[] }[]): Announcement[] {
  const seen = new Set<string>();
  const result: Announcement[] = [];
  for (const page of pages) {
    for (const item of page.items) {
      if (seen.has(item.id)) continue;
      const announcement = announcementOf(item);
      if (!announcement) continue;
      seen.add(item.id);
      result.push(announcement);
    }
  }
  return result.sort((a, b) => Date.parse(b.notification.createdAt) - Date.parse(a.notification.createdAt));
}
