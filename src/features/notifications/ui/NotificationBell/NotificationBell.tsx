import { App, Drawer } from 'antd';
import { Bell } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { UserRole } from '../../../auth/model/authTypes';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { useMarkAllNotificationsReadMutation, useMarkNotificationReadMutation, useNotificationsQuery } from '../../api/notificationQueries';
import { getNotificationPath } from '../../lib/notificationPath';
import { bellTitle } from '../../lib/notificationView';
import type { AppNotification } from '../../model/notificationTypes';
import { MarkAllDialog } from '../NotificationPanel/MarkAllDialog';
import { NotificationPanel } from '../NotificationPanel/NotificationPanel';
import styles from './NotificationBell.module.css';

/** Karkas ko'rinishi (`useShellLayout`): telefon — varaq, qolgani — qo'ng'iroqcha ostidagi panel. */
type BellLayout = 'desktop' | 'tablet' | 'phone' | 'rail';

interface NotificationBellProps {
  role: UserRole | undefined;
  layout: BellLayout;
}

/** Panel pastki cheti oynadan chiqmasin (Qoidalar: «balandligi oynaga sig‘adi, ro‘yxat ichida aylanadi»). */
const VIEWPORT_GAP = 16;

/**
 * Yuqori qatordagi qo'ng'iroqcha (karkas-E 1.7, umumiy-bildirishnomalar): o'qilmaganlar soni qizil belgida, `title`da
 * o'qilmagan xabarlar. Desktop va planshetda 400 px panel yuqori qator ostida (o'ngdan 24 / 12 px), telefonda to'liq
 * ekran varaq. Panel Esc, tashqariga bosish yoki qo'ng'iroqchani qayta bosish bilan yopiladi; Esc da fokus
 * qo'ng'iroqchaga qaytadi [taklif]. Xabar bosilsa — o'qilgan bo'ladi va tegishli sahifa ochiladi.
 */
export function NotificationBell({ role, layout }: NotificationBellProps) {
  const { message } = App.useApp();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const headingId = useId();
  const query = useNotificationsQuery(Boolean(role));
  const markRead = useMarkNotificationReadMutation();
  const markAll = useMarkAllNotificationsReadMutation();
  const phone = layout === 'phone';
  const touch = layout !== 'desktop';
  const unread = query.data?.unreadCount ?? 0;
  const items = query.data?.items ?? [];

  const close = useCallback((focusBell = false) => {
    setOpen(false);
    if (focusBell) buttonRef.current?.focus();
  }, []);

  // Panel (desktop, planshet): tashqariga bosish va Esc. Oyna ochiq bo'lsa — uning o'zi boshqaradi.
  useEffect(() => {
    if (!open || phone || confirmOpen) return undefined;
    const onPointer = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close(true);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, phone, confirmOpen, close]);

  useLayoutEffect(() => {
    if (!open || phone) return undefined;
    // Yuqori qator balandligi (o'ralgan bo'lsa ham) panel joyidan o'lchanadi — DOM ga to'g'ridan-to'g'ri.
    const measure = () => {
      const node = popoverRef.current;
      if (node) node.style.maxHeight = `${Math.max(240, window.innerHeight - node.getBoundingClientRect().top - VIEWPORT_GAP)}px`;
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [open, phone]);

  const openNotification = (notification: AppNotification) => {
    if (!notification.isRead) {
      markRead.mutate(notification.id, { onError: () => void message.warning(t('notifications.readError')) });
    }
    // Sahifasi bor xabar — havola o'zi ochadi; panel yopiladi.
    if (getNotificationPath(notification, role)) close();
  };

  const confirmMarkAll = () => {
    markAll.mutate(undefined, {
      onSuccess: () => setConfirmOpen(false),
      onError: () => void message.error(t('notifications.readAllError')),
    });
  };

  const panel = (variant: 'panel' | 'sheet') => (
    <NotificationPanel
      variant={variant}
      touch={touch}
      role={role}
      id={panelId}
      headingId={headingId}
      data={query.data}
      error={query.isError ? query.error : null}
      retrying={query.isFetching}
      onRetry={() => void query.refetch()}
      onOpen={openNotification}
      onMarkAll={() => setConfirmOpen(true)}
      onShowAll={() => close()}
      onClose={() => close(true)}
      onLeave={() => close()}
    />
  );

  return (
    <div ref={rootRef} className={styles.root}>
      <button
        ref={buttonRef}
        type="button"
        className={styles.bell}
        data-touch={touch || undefined}
        aria-label={t('notifications.bell', { count: unread })}
        title={bellTitle(items, unread, role, t)}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-haspopup="dialog"
        onClick={() => (open ? close() : setOpen(true))}
        data-testid="notification-bell"
      >
        <Bell aria-hidden />
        {unread ? <span className={styles.count} aria-hidden data-testid="notification-count">{unread > 99 ? '99+' : unread}</span> : null}
      </button>
      {open && !phone ? (
        <div ref={popoverRef} className={styles.popover} data-layout={layout}>
          {panel('panel')}
        </div>
      ) : null}
      {phone ? (
        <Drawer
          open={open}
          placement="bottom"
          size="100%"
          closable={false}
          onClose={() => close(true)}
          destroyOnHidden
          rootClassName={styles.sheetRoot}
          aria-labelledby={headingId}
        >
          {panel('sheet')}
        </Drawer>
      ) : null}
      <MarkAllDialog
        open={confirmOpen}
        role={role}
        unreadCount={unread}
        unread={items.filter((item) => !item.isRead)}
        saving={markAll.isPending}
        onConfirm={confirmMarkAll}
        onClose={() => setConfirmOpen(false)}
      />
    </div>
  );
}
