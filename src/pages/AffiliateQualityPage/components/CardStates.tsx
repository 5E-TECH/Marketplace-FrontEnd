import { CloudOff, Info, RefreshCw } from 'lucide-react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import styles from '../AffiliateQualityPage.module.css';

/** Yuklanish (sotuvchi-sifat-choralar.holatlar 7): skelet chiziqlari va «Yuklanmoqda…». */
export function CardSkeleton({ widths = [92, 70, 84, 45, 70] }: { widths?: number[] }) {
  const { t } = useTranslation();
  return (
    <div className={styles.skeleton} aria-busy>
      {widths.map((width, index) => <span key={index} className={styles.bar} style={{ width: `${width}%` }} aria-hidden />)}
      <p className={styles.status} role="status"><span className={styles.spinner} aria-hidden />{t('sq.loading')}</p>
    </div>
  );
}

/** Xato: «Ma’lumot kelmadi» — choralar o'zgarmagan, faqat ro'yxat ochilmadi; «Qayta urinish». */
export function CardError({ onRetry, testId }: { onRetry: () => void; testId?: string }) {
  const { t } = useTranslation();
  return (
    <div className={styles.alert} role="alert" data-testid={testId}>
      <span className={styles.alertIcon} aria-hidden><CloudOff /></span>
      <div className={styles.alertBody}>
        <p>{t('sq.error.title')}</p>
        <p>{t('sq.error.text')}</p>
        <div className={styles.alertActions}>
          <button type="button" className={styles.button} onClick={onRetry}><RefreshCw aria-hidden />{t('sq.error.retry')}</button>
        </div>
      </div>
    </div>
  );
}

/** Taklif endpointi hali yo'q (404): ochiq matn, soxta qator yo'q. */
export function CardMissing({ text, testId }: { text: string; testId?: string }) {
  return <p className={styles.info} data-testid={testId}><Info aria-hidden />{text}</p>;
}
