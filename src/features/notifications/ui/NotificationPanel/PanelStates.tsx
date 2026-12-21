import { CircleX, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getApiRequestId } from '../../../../shared/api/apiError';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import styles from './NotificationPanel.module.css';

/** Skelet kechikishi (holatlar: «ro‘yxat skeleti (400 ms dan keyin)») — tez javobda miltillamasin. */
const SKELETON_DELAY_MS = 400;

/** Panel yuklanishi va xatosi (umumiy-bildirishnomalar.holatlar) — «Hammasi» va «E’lonlar» tablarida bir xil. */
export function PanelSkeleton() {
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

export function PanelError({ error, retrying, onRetry }: { error: unknown; retrying: boolean; onRetry: () => void }) {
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
