import { describe, expect, it } from 'vitest';
import { translations, type TranslationKey } from '../../../shared/i18n/translations';
import type { AppNotification } from '../model/notificationTypes';
import { announcementOf, collectAnnouncements, isAnnouncement } from './announcements';
import { getNotificationPath } from './notificationPath';
import { describeNotification } from './notificationView';

const t = (key: TranslationKey, params?: Record<string, string | number>) =>
  Object.entries(params ?? {}).reduce<string>((text, [name, value]) => text.replaceAll(`{${name}}`, String(value)), translations.uz[key]);

const notification = (overrides: Partial<AppNotification>): AppNotification => ({
  id: '1', type: 'broadcast', title: 'Yangi offer', body: 'Smart soat ochildi', isRead: false, data: { broadcastId: '7' }, createdAt: '2026-12-20T08:00:00.000Z', ...overrides,
});

describe('e’lon (BE-87 kabinet xabari)', () => {
  it('offerli xabar — «Sahifa yaratish» (backend messageData)', () => {
    const item = notification({ data: { broadcastId: '7', offerId: '501', offerName: 'Simsiz quloqchinlar', action: 'CREATE_STREAM' } });
    expect(isAnnouncement(item)).toBe(true);
    expect(announcementOf(item)).toMatchObject({ offer: { id: '501', name: 'Simsiz quloqchinlar' }, createPage: true });
  });

  it('offersiz xabar — faqat matn; noto‘g‘ri offer ID — offer yo‘q', () => {
    expect(announcementOf(notification({}))).toMatchObject({ offer: null, createPage: false });
    expect(announcementOf(notification({ data: { offerId: 'abc', action: 'CREATE_STREAM' } }))).toMatchObject({ offer: null, createPage: false });
    expect(announcementOf(notification({ data: { offerId: 501 } }))).toMatchObject({ offer: { id: '501', name: '#501' }, createPage: false });
  });

  it('boshqa tur — e’lon emas', () => {
    expect(announcementOf(notification({ type: 'seller_delivered' }))).toBeNull();
  });

  it('sahifalardan yig‘ish: takrorsiz, yangisi tepada, faqat e’lonlar', () => {
    const pages = [
      { items: [notification({ id: '3', createdAt: '2026-12-19T08:00:00.000Z' }), notification({ id: '9', type: 'seller_new_sale' })] },
      { items: [notification({ id: '3', createdAt: '2026-12-19T08:00:00.000Z' }), notification({ id: '5', createdAt: '2026-12-20T09:00:00.000Z' })] },
    ];
    expect(collectAnnouncements(pages).map((item) => item.notification.id)).toEqual(['5', '3']);
  });

  it('qo‘ng‘iroqchada: belgi, sarlavha va matn; havola yo‘q (panel «E’lonlar» tabini ochadi)', () => {
    const offer = notification({ data: { broadcastId: '7', offerId: '501', offerName: 'Simsiz quloqchinlar', action: 'CREATE_STREAM' } });
    const view = describeNotification(offer, 'AFFILIATE', t);
    expect(view.kind ? t(view.kind.label) : null).toBe('Yangi offer');
    expect(view.heading).toBe('Yangi offer');
    expect(view.text).toBe('Smart soat ochildi');
    expect(describeNotification(notification({}), 'AFFILIATE', t).kind?.label).toBe('ann.kind.news');
    expect(t('ann.kind.news')).toBe('E’lon');
    expect(getNotificationPath(offer, 'AFFILIATE')).toBeNull();
  });
});
