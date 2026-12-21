import { isAxiosError } from 'axios';
import { History, Loader2, Megaphone, Plus, Tag } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCreateStreamMutation } from '../../../affiliate/api/offersApi';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import type { TranslationKey } from '../../../../shared/i18n/translations';
import { useAnnouncementsQuery } from '../../api/notificationQueries';
import { collectAnnouncements, type Announcement } from '../../lib/announcements';
import { announcementKind, groupNotifications, notificationTime } from '../../lib/notificationView';
import type { AppNotification } from '../../model/notificationTypes';
import { PanelError, PanelSkeleton } from './PanelStates';
import styles from './NotificationPanel.module.css';

interface AnnouncementsListProps {
  /** Shu e’lon ko'rsatiladi va ajratiladi («Hammasi» tabida bosilgan e’lon). */
  focusId: string | null;
  /** Bosildi — o'qilgan bo'ladi (qo'ng'iroqcha `openNotification`). */
  onOpen: (notification: AppNotification) => void;
  /** Sahifa yaratildi — panel yopiladi, «Sahifani sozlash» ochiladi. */
  onLeave: () => void;
}

/** «Sahifa yaratish» xatosi: 409 — qoldiq yo'q yoki offer yopiq; 404 — offer topilmadi; boshqasi — qayta urinish. */
function createErrorKey(error: unknown): TranslationKey {
  const status = isAxiosError(error) ? error.response?.status : null;
  if (status === 409) return 'ann.createClosed';
  if (status === 404) return 'ann.createGone';
  return 'ann.createFailed';
}

/**
 * Sotuvchi «E’lonlar» (sotuvchi-elonlar №91, karkas-E: bildirishnomalar panelidagi tab): admin segment bo'yicha yuborgan
 * yangi offer va aksiya xabarlari, kunlar bo'yicha; o'qilmagani nuqta bilan. Offerli e’londa «Sahifa yaratish» —
 * mavjud oqim (`POST /affiliate/streams`, FE-05): sahifa yaratiladi va «Sahifani sozlash» ochiladi.
 */
export function AnnouncementsList({ focusId, onOpen, onLeave }: AnnouncementsListProps) {
  const { t } = useTranslation();
  const query = useAnnouncementsQuery(true);
  const [now] = useState(() => Date.now());

  if (query.isError && !query.data) return <PanelError error={query.error} retrying={query.isFetching} onRetry={() => void query.refetch()} />;
  if (!query.data) return <PanelSkeleton />;
  const announcements = collectAnnouncements(query.data.pages);
  const byId = new Map(announcements.map((item) => [item.notification.id, item]));
  const more = query.hasNextPage ? (
    <div className={styles.annMore}>
      <button type="button" className={styles.retry} onClick={() => void query.fetchNextPage()} disabled={query.isFetchingNextPage} aria-busy={query.isFetchingNextPage || undefined} data-testid="announcements-more">
        {query.isFetchingNextPage ? <Loader2 aria-hidden className={styles.spin} /> : <History aria-hidden />}
        {t('ann.more')}
      </button>
    </div>
  ) : null;

  if (!announcements.length) {
    return (
      <>
        <div className={styles.state} data-testid="announcements-empty">
          <span className={styles.stateIcon} aria-hidden><Megaphone /></span>
          <p className={styles.stateTitle}>{t('ann.emptyTitle')}</p>
          <p className={styles.stateText}>{t(query.hasNextPage ? 'ann.emptyLoaded' : 'ann.emptyText')}</p>
        </div>
        {more}
      </>
    );
  }
  return (
    <>
      {groupNotifications(announcements.map((item) => item.notification), now, t).map((group) => (
        <div key={group.day || group.label} className={styles.group}>
          <h3 className={styles.groupTitle}>{group.label}</h3>
          <ul className={styles.list}>
            {group.items.map((item) => {
              const announcement = byId.get(item.id);
              return announcement ? <AnnouncementRow key={item.id} announcement={announcement} focused={item.id === focusId} onOpen={onOpen} onLeave={onLeave} /> : null;
            })}
          </ul>
        </div>
      ))}
      {more}
    </>
  );
}

function AnnouncementRow({ announcement, focused, onOpen, onLeave }: { announcement: Announcement; focused: boolean; onOpen: (notification: AppNotification) => void; onLeave: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const create = useCreateStreamMutation();
  const rowRef = useRef<HTMLLIElement>(null);
  const { notification, offer, createPage } = announcement;
  // Bosilgan e’lon darhol o'qilgan ko'rinadi (server javobini kutmasdan).
  const [read, setRead] = useState(notification.isRead);
  const unread = !read && !notification.isRead;
  const kind = announcementKind(notification);
  const Icon = kind.icon;
  const title = notification.title.trim();

  useEffect(() => {
    if (focused) rowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [focused]);

  const open = () => {
    if (unread) {
      setRead(true);
      onOpen(notification);
    }
  };
  const createStream = () => {
    if (!offer || create.isPending) return;
    open();
    create.mutate(offer.id, {
      onSuccess: (stream) => {
        onLeave();
        void navigate(`/affiliate/pages/${encodeURIComponent(stream.id)}`, { state: { created: true } });
      },
    });
  };

  return (
    <li ref={rowRef} className={styles.item} data-testid="announcement-item" data-unread={unread || undefined} data-focused={focused || undefined}>
      <button type="button" className={styles.row} data-unread={unread || undefined} onClick={open}>
        {unread ? <span className={styles.dot} role="img" aria-label={t('notifications.unread')} /> : <span aria-hidden />}
        <span className={styles.content}>
          <span className={styles.top}>
            <span className={styles.chip} data-tone={kind.tone}><Icon aria-hidden />{t(kind.label)}</span>
            <time dateTime={notification.createdAt} className={styles.time}>{notificationTime(notification.createdAt)}</time>
          </span>
          <span className={styles.heading}>{title || notification.body}</span>
          {title && notification.body ? <span className={`${styles.text} ${styles.annBody}`}>{notification.body}</span> : null}
          {offer ? <span className={styles.annOffer}><Tag aria-hidden />{t('ann.offer', { name: offer.name })}</span> : null}
        </span>
      </button>
      {createPage ? (
        <div className={styles.annActions}>
          <button type="button" className={styles.annCreate} onClick={createStream} aria-busy={create.isPending || undefined} data-testid="announcement-create">
            {create.isPending ? <Loader2 aria-hidden className={styles.spin} /> : <Plus aria-hidden />}
            {create.isPending ? t('offers.creating') : create.isError ? t('offers.retry') : t('offers.create')}
          </button>
          {create.isError ? <p className={styles.annError} role="alert">{t(createErrorKey(create.error))}</p> : null}
        </div>
      ) : null}
    </li>
  );
}
