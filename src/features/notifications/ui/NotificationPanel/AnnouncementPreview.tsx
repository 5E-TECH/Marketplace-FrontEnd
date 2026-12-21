import { Plus, Tag } from 'lucide-react';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { CREATE_STREAM_ACTION } from '../../lib/announcements';
import { announcementKind } from '../../lib/notificationView';
import type { AppNotification } from '../../model/notificationTypes';
import styles from './NotificationPanel.module.css';

interface AnnouncementPreviewProps {
  title: string;
  body: string;
  offer: { id: string; name: string } | null;
}

/**
 * Admin ko'radigan namuna (admin-ommaviy-xabarlar «qoralama»): sotuvchi «E’lonlar» tabidagi qator aynan shunday —
 * o'qilmagan nuqta, belgi, sarlavha, matn, offer va «Sahifa yaratish» (bu yerda bosilmaydi).
 */
export function AnnouncementPreview({ title, body, offer }: AnnouncementPreviewProps) {
  const { t } = useTranslation();
  const sample: AppNotification = {
    id: 'preview',
    type: 'broadcast',
    title,
    body,
    isRead: false,
    data: offer ? { offerId: offer.id, offerName: offer.name, action: CREATE_STREAM_ACTION } : {},
    createdAt: new Date().toISOString(),
  };
  const kind = announcementKind(sample);
  const Icon = kind.icon;
  return (
    <div className={styles.previewFrame} role="group" aria-label={t('ann.previewLabel')} data-testid="announcement-preview">
      <p className={styles.previewHead}>{t('ann.tab.announcements')}</p>
      <div className={styles.item}>
        <div className={styles.row} data-unread>
          <span className={styles.dot} aria-hidden />
          <span className={styles.content}>
            <span className={styles.top}>
              <span className={styles.chip} data-tone={kind.tone}><Icon aria-hidden />{t(kind.label)}</span>
              <span className={styles.time}>{t('ann.previewNow')}</span>
            </span>
            <span className={styles.heading}>{title || t('ann.previewTitle')}</span>
            <span className={`${styles.text} ${styles.annBody}`}>{body || t('ann.previewBody')}</span>
            {offer ? <span className={styles.annOffer}><Tag aria-hidden />{t('ann.offer', { name: offer.name })}</span> : null}
          </span>
        </div>
        {offer ? (
          <div className={styles.annActions}>
            <span className={styles.annCreate} aria-hidden><Plus aria-hidden />{t('offers.create')}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
