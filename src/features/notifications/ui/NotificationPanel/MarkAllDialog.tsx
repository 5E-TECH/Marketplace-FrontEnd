import { CheckCheck } from 'lucide-react';
import { Dialog, DialogCancel, DialogPrimary } from '../../../../shared/ui/Dialog/Dialog';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import type { UserRole } from '../../../auth/model/authTypes';
import { describeNotification, notificationTime } from '../../lib/notificationView';
import type { AppNotification } from '../../model/notificationTypes';
import styles from './NotificationPanel.module.css';

const LISTED = 5;

interface MarkAllDialogProps {
  open: boolean;
  role: UserRole | undefined;
  unreadCount: number;
  /** Yuklangan ro'yxatdagi o'qilmaganlar — oynada «Yetkazildi · k7m2qa · 13:42  +65 000 so‘m». */
  unread: readonly AppNotification[];
  saving: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

/**
 * «Hammasini o‘qilgan qilasizmi?» (umumiy-bildirishnomalar 2-bo'lim oynasi [taklif]): qaysi xabarlar o'qilgan bo'lishi,
 * «Xabarlar ro‘yxatda qoladi». Desktopda markazda 440 px, telefonda pastdan varaq (tugmalar 50/50).
 */
export function MarkAllDialog({ open, role, unreadCount, unread, saving, onConfirm, onClose }: MarkAllDialogProps) {
  const { t } = useTranslation();
  const rows = unread.slice(0, LISTED);
  const more = Math.max(0, unreadCount - rows.length);
  return (
    <Dialog
      open={open}
      title={t('notifications.confirm.title')}
      description={t('notifications.confirm.text', { count: unreadCount })}
      icon={<CheckCheck />}
      width={440}
      locked={saving}
      onClose={onClose}
      testId="notification-mark-all"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={saving}>{t('notifications.confirm.cancel')}</DialogCancel>
          <DialogPrimary onClick={onConfirm} saving={saving} savingLabel={t('notifications.confirm.saving')} shortcut={false}>
            {t('notifications.confirm.ok')}
          </DialogPrimary>
        </>
      )}
    >
      {rows.length ? (
        <div className={styles.confirmList}>
          {rows.map((item) => {
            const view = describeNotification(item, role, t);
            const label = view.kind ? t(view.kind.label) : null;
            return (
              <div key={item.id} className={styles.confirmRow}>
                <span>{[label, view.short, notificationTime(item.createdAt)].filter(Boolean).join(' · ')}</span>
                {view.amount ? <strong>{view.amount}</strong> : null}
              </div>
            );
          })}
          {more ? <div className={styles.confirmRow}><span>{t('notifications.confirm.more', { count: more })}</span></div> : null}
        </div>
      ) : null}
      <p className={styles.confirmNote}>{t('notifications.confirm.note')}</p>
    </Dialog>
  );
}
