import { Bell, CheckCheck, ChevronRight, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import type { TranslationKey } from '../../../../shared/i18n/translations';
import type { UserRole } from '../../../auth/model/authTypes';
import { useAnnouncementsQuery } from '../../api/notificationQueries';
import { collectAnnouncements, isAnnouncement } from '../../lib/announcements';
import { getNotificationPath } from '../../lib/notificationPath';
import { describeNotification, groupNotifications, notificationTime } from '../../lib/notificationView';
import type { AppNotification, NotificationsPage } from '../../model/notificationTypes';
import { AnnouncementsList } from './AnnouncementsList';
import { PanelError, PanelSkeleton } from './PanelStates';
import styles from './NotificationPanel.module.css';

/** «Barcha bildirishnomalar» (umumiy-bildirishnomalar-hammasi, №50) — sahifasi o'z kartasida; hozir «tayyorlanmoqda». */
export const ALL_NOTIFICATIONS_PATH = '/notifications';

type PanelTab = 'all' | 'announcements';

const EMPTY_TEXT: Partial<Record<UserRole, TranslationKey>> = {
  AFFILIATE: 'notifications.emptySeller',
  WAREHOUSE: 'notifications.emptyWarehouse',
  ADMIN: 'notifications.emptyAdmin',
  SUPERADMIN: 'notifications.emptyAdmin',
};

interface NotificationPanelProps {
  /** `panel` — desktop va planshet (400 px); `sheet` — telefon, to'liq ekran varaq. */
  variant: 'panel' | 'sheet';
  /** Planshet: qator, «Hammasi o‘qildi» va «Hammasini ko‘rish» 44 px. */
  touch: boolean;
  role: UserRole | undefined;
  id: string;
  headingId: string;
  data: NotificationsPage | undefined;
  error: unknown;
  retrying: boolean;
  onRetry: () => void;
  onOpen: (notification: AppNotification) => void;
  onMarkAll: () => void;
  onShowAll: () => void;
  onClose: () => void;
  /** Panel boshqa sahifaga o'tib yopiladi (fokus qo'ng'iroqchaga qaytmaydi) — e’londan sahifa yaratildi. */
  onLeave: () => void;
}

/**
 * Bildirishnomalar paneli (umumiy-bildirishnomalar №49): sarlavha va yangilar soni, «Hammasi o‘qildi», kunlar
 * bo'yicha ro'yxat («Bugun», «Kecha», sana), pastda saqlanish muddati va «Hammasini ko‘rish». Yuklanish (skelet),
 * xato (son avvalgi so'rovdan qoladi) va bo'sh holat — panel ichida.
 */
export function NotificationPanel({ variant, touch, role, id, headingId, data, error, retrying, onRetry, onOpen, onMarkAll, onShowAll, onClose, onLeave }: NotificationPanelProps) {
  const { t } = useTranslation();
  const sheet = variant === 'sheet';
  // Sotuvchida «Hammasi · E’lonlar» tablari (karkas-E: sotuvchi-elonlar — bildirishnomalar panelidagi tab).
  const seller = role === 'AFFILIATE';
  const [tab, setTab] = useState<PanelTab>('all');
  const [focusId, setFocusId] = useState<string | null>(null);
  const announcements = useAnnouncementsQuery(seller);
  const announcementsUnread = announcements.data ? collectAnnouncements(announcements.data.pages).filter(({ notification }) => !notification.isRead).length : 0;
  // «Hammasi» tabida e’lon bosilsa — o'qilgan bo'ladi va «E’lonlar» tabida shu e’lon ochiladi («Sahifa yaratish» o'sha yerda).
  const openRow = (notification: AppNotification) => {
    onOpen(notification);
    if (seller && isAnnouncement(notification)) {
      setFocusId(notification.id);
      setTab('announcements');
    }
  };
  const listed = !error && data !== undefined;
  const unread = listed ? data.unreadCount : 0;
  // Telefon varag'i: xatoda son avvalgi so'rovdan qoladi («2 ta yangi»), «Hammasi o‘qildi» — yo'q (holatlar, 5-kadr).
  const sheetCount = data?.unreadCount ?? 0;

  const markAll = unread ? (
    <button type="button" className={styles.markAll} onClick={onMarkAll}>
      <CheckCheck aria-hidden />
      {t('notifications.markAll')}
    </button>
  ) : null;

  const footer = listed ? (
    <div className={styles.foot}>
      <span className={styles.keep}>{t('notifications.keep')} <span>{t('notifications.keepTbd')}</span></span>
      <Link to={ALL_NOTIFICATIONS_PATH} className={styles.showAll} onClick={onShowAll}>
        {t('notifications.all')}
        <ChevronRight aria-hidden />
      </Link>
    </div>
  ) : null;

  return (
    <section
      id={id}
      className={sheet ? styles.sheet : styles.panel}
      data-touch={touch || sheet || undefined}
      aria-labelledby={headingId}
      data-testid="notification-panel"
      data-variant={variant}
    >
      {sheet ? (
        <>
          <div className={styles.sheetTop} data-bar={sheetCount ? true : undefined}>
            <button type="button" className={styles.close} aria-label={t('dialog.close')} title={t('dialog.close')} onClick={onClose}>
              <X aria-hidden />
            </button>
            <h2 id={headingId} className={styles.sheetTitle}>{t('notifications.title')}</h2>
          </div>
          {sheetCount ? (
            <div className={styles.sheetBar}>
              <span>{t('notifications.newCount', { count: sheetCount })}</span>
              {markAll}
            </div>
          ) : null}
        </>
      ) : (
        <div className={styles.head}>
          <h2 id={headingId}>
            {t('notifications.title')}
            {unread ? <span className={styles.headCount}> · {t('notifications.newCount', { count: unread })}</span> : null}
          </h2>
          {markAll}
        </div>
      )}
      {seller ? (
        <div className={styles.tabs} role="tablist" aria-label={t('ann.tabs')}>
          {(['all', 'announcements'] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              id={`${id}-tab-${value}`}
              aria-selected={tab === value}
              aria-controls={`${id}-tabpanel`}
              className={styles.tab}
              onClick={() => { setTab(value); setFocusId(null); }}
              data-testid={`notification-tab-${value}`}
            >
              {t(value === 'all' ? 'ann.tab.all' : 'ann.tab.announcements')}
              {value === 'announcements' && announcementsUnread ? <span className={styles.tabCount} aria-label={t('ann.unreadCount', { count: announcementsUnread })}>{announcementsUnread}</span> : null}
            </button>
          ))}
        </div>
      ) : null}
      <div className={styles.body} {...(seller ? { id: `${id}-tabpanel`, role: 'tabpanel', 'aria-labelledby': `${id}-tab-${tab}` } : {})}>
        {seller && tab === 'announcements'
          ? <AnnouncementsList focusId={focusId} onOpen={onOpen} onLeave={onLeave} />
          : <PanelBody role={role} data={data} error={error} retrying={retrying} onRetry={onRetry} onOpen={openRow} />}
      </div>
      {footer}
    </section>
  );
}

function PanelBody({ role, data, error, retrying, onRetry, onOpen }: Pick<NotificationPanelProps, 'role' | 'data' | 'error' | 'retrying' | 'onRetry' | 'onOpen'>) {
  const { t } = useTranslation();
  // «Bugun / Kecha» panel ochilgan paytga nisbatan (panel har ochilishda qayta yaratiladi).
  const [now] = useState(() => Date.now());
  if (error) return <PanelError error={error} retrying={retrying} onRetry={onRetry} />;
  if (!data) return <PanelSkeleton />;
  if (!data.items.length) {
    return (
      <div className={styles.state}>
        <span className={styles.stateIcon} aria-hidden><Bell /></span>
        <p className={styles.stateTitle}>{t('notifications.emptyTitle')}</p>
        <p className={styles.stateText}>{t(EMPTY_TEXT[role ?? 'AFFILIATE'] ?? 'notifications.emptyOther')}</p>
      </div>
    );
  }
  return (
    <>
      {groupNotifications(data.items, now, t).map((group) => (
        <div key={group.day || group.label} className={styles.group}>
          <h3 className={styles.groupTitle}>{group.label}</h3>
          <ul className={styles.list}>
            {group.items.map((item) => <NotificationRow key={item.id} notification={item} role={role} onOpen={onOpen} />)}
          </ul>
        </div>
      ))}
    </>
  );
}

function NotificationRow({ notification, role, onOpen }: { notification: AppNotification; role: UserRole | undefined; onOpen: (notification: AppNotification) => void }) {
  const { t } = useTranslation();
  const view = describeNotification(notification, role, t);
  const path = getNotificationPath(notification, role);
  const unread = !notification.isRead;
  const time = <time dateTime={notification.createdAt} className={styles.time}>{notificationTime(notification.createdAt)}</time>;
  const Icon = view.kind?.icon;
  const content: ReactNode = (
    <>
      {unread ? <span className={styles.dot} role="img" aria-label={t('notifications.unread')} /> : <span aria-hidden />}
      <span className={styles.content}>
        {view.kind && Icon ? (
          <>
            <span className={styles.top}>
              <span className={styles.chip} data-tone={view.kind.tone}><Icon aria-hidden />{t(view.kind.label)}</span>
              {time}
            </span>
            <span className={styles.main}>
              <span className={styles.heading}>{view.heading}</span>
              {view.amount ? <span className={styles.amount}>{view.amount}</span> : null}
            </span>
          </>
        ) : (
          <span className={styles.top}>
            <span className={styles.heading}>{view.heading}</span>
            {time}
          </span>
        )}
        {view.text ? <span className={styles.text}>{view.text}</span> : null}
      </span>
    </>
  );
  return (
    <li className={styles.item} data-testid="notification-item" data-type={notification.type} data-unread={unread || undefined}>
      {path ? (
        <Link to={path} className={styles.row} data-unread={unread || undefined} onClick={() => onOpen(notification)}>{content}</Link>
      ) : (
        <button type="button" className={styles.row} data-unread={unread || undefined} onClick={() => onOpen(notification)}>{content}</button>
      )}
    </li>
  );
}
