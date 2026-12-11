import { Bell, CheckCheck, ChevronRight, CircleX, RefreshCw, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { getApiRequestId } from '../../../../shared/api/apiError';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import type { TranslationKey } from '../../../../shared/i18n/translations';
import type { UserRole } from '../../../auth/model/authTypes';
import { getNotificationPath } from '../../lib/notificationPath';
import { describeNotification, groupNotifications, notificationTime } from '../../lib/notificationView';
import type { AppNotification, NotificationsPage } from '../../model/notificationTypes';
import styles from './NotificationPanel.module.css';

/** «Barcha bildirishnomalar» (umumiy-bildirishnomalar-hammasi, №50) — sahifasi o'z kartasida; hozir «tayyorlanmoqda». */
export const ALL_NOTIFICATIONS_PATH = '/notifications';
/** Skelet kechikishi (holatlar: «ro‘yxat skeleti (400 ms dan keyin)») — tez javobda miltillamasin. */
const SKELETON_DELAY_MS = 400;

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
}

/**
 * Bildirishnomalar paneli (umumiy-bildirishnomalar №49): sarlavha va yangilar soni, «Hammasi o‘qildi», kunlar
 * bo'yicha ro'yxat («Bugun», «Kecha», sana), pastda saqlanish muddati va «Hammasini ko‘rish». Yuklanish (skelet),
 * xato (son avvalgi so'rovdan qoladi) va bo'sh holat — panel ichida.
 */
export function NotificationPanel({ variant, touch, role, id, headingId, data, error, retrying, onRetry, onOpen, onMarkAll, onShowAll, onClose }: NotificationPanelProps) {
  const { t } = useTranslation();
  const sheet = variant === 'sheet';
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
      <div className={styles.body}>
        <PanelBody role={role} data={data} error={error} retrying={retrying} onRetry={onRetry} onOpen={onOpen} />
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

function PanelSkeleton() {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), SKELETON_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <>
      {visible ? (
        <div aria-hidden data-testid="notification-skeleton">
          <span className={styles.skeletonGroup}><span className={styles.bone} /></span>
          <ul className={styles.list} aria-busy="true">
            {[[232, 288], [196, 240], [252, 268]].map(([first, second]) => (
              <li key={first} className={styles.skeletonRow}>
                <span />
                <span className={styles.skeletonLines}>
                  <span className={styles.skeletonTop}><span className={styles.bone} data-chip /><span className={styles.bone} data-time /></span>
                  <span className={styles.bone} data-line style={{ width: first }} />
                  <span className={styles.bone} data-text style={{ width: second }} />
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <p role="status" className={styles.srOnly}>{t('notifications.loading')}</p>
    </>
  );
}

function PanelError({ error, retrying, onRetry }: { error: unknown; retrying: boolean; onRetry: () => void }) {
  const { t } = useTranslation();
  const code = getApiRequestId(error);
  return (
    <div className={styles.state} data-error role="alert">
      <span className={styles.stateIcon} data-tone="danger" aria-hidden><CircleX /></span>
      <p className={styles.stateTitle}>{t('notifications.errorTitle')}</p>
      <p className={styles.stateText}>{t('notifications.errorText')}</p>
      {code ? <p className={styles.code}>{t('notifications.errorCode')} <span>{code}</span></p> : null}
      <button type="button" className={styles.retry} onClick={onRetry} disabled={retrying} aria-busy={retrying || undefined}>
        <RefreshCw aria-hidden className={retrying ? styles.spin : undefined} />
        {t('common.retry')}
      </button>
    </div>
  );
}
