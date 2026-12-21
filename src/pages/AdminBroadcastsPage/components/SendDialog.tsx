import { CircleAlert, Send } from 'lucide-react';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import styles from '../AdminBroadcastsPage.module.css';

interface SendDialogProps {
  count: number;
  title: string;
  segment: string;
  offer: string | null;
  channels: string;
  sending: boolean;
  error: unknown;
  onConfirm: () => void;
  onClose: () => void;
}

/**
 * «Yuborish tasdig‘i» (admin-ommaviy-xabarlar · oyna): kimga, nechta sotuvchiga, offer va kanallar — yuborilgan xabarni
 * qaytarib bo'lmaydi. Server xatosi (409 dan tashqari — u formaga qaytaradi) oyna ichida.
 */
export function SendDialog({ count, title, segment, offer, channels, sending, error, onConfirm, onClose }: SendDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog
      open
      title={t('bc.confirm.title')}
      description={t('bc.confirm.text', { count })}
      icon={<Send />}
      tone="warning"
      locked={sending}
      onClose={onClose}
      testId="broadcast-send-dialog"
      footer={
        <>
          <DialogCancel onClick={onClose} disabled={sending}>{t('common.cancel')}</DialogCancel>
          <DialogPrimary shortcut={false} saving={sending} savingLabel={t('bc.confirm.sending')} icon={<Send aria-hidden />} onClick={onConfirm}>
            {t('bc.confirm.send', { count })}
          </DialogPrimary>
        </>
      }
    >
      <dl className={styles.summary}>
        <div><dt>{t('bc.confirm.titleRow')}</dt><dd>{title}</dd></div>
        <div><dt>{t('bc.confirm.segment')}</dt><dd>{segment}</dd></div>
        <div><dt>{t('bc.confirm.offer')}</dt><dd>{offer ?? t('bc.field.offerNone')}</dd></div>
        <div><dt>{t('bc.confirm.channels')}</dt><dd>{channels}</dd></div>
      </dl>
      {error ? <p className={`${styles.error} ${styles.dialogError}`} role="alert"><CircleAlert aria-hidden />{t('bc.sendFailed')}: {getApiErrorMessage(error)}</p> : null}
    </Dialog>
  );
}
