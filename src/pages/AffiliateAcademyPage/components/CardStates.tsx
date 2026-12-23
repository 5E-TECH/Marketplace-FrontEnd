import { CloudOff, Info, RefreshCw } from 'lucide-react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import styles from '../AffiliateAcademyPage.module.css';

/** Yuklanish (sotuvchi-sifat-choralar.holatlar kabi): skelet chiziqlari va «Yuklanmoqda…». */
export function CardSkeleton({ widths = [92, 70, 84, 45, 70] }: { widths?: number[] }) {
  const { t } = useTranslation();
  return (
    <div className={styles.skeleton} aria-busy>
      {widths.map((width, index) => <span key={index} className={styles.bar} style={{ width: `${width}%` }} aria-hidden />)}
      <p className={styles.status} role="status"><span className={styles.spinner} aria-hidden />{t('acad.loading')}</p>
    </div>
  );
}

/** Xato: «Ma’lumot kelmadi» va «Qayta urinish». */
export function CardError({ onRetry, testId, title, text }: { onRetry: () => void; testId?: string; title?: string; text?: string }) {
  const { t } = useTranslation();
  return (
    <div className={styles.alert} role="alert" data-testid={testId}>
      <span className={styles.alertIcon} aria-hidden><CloudOff /></span>
      <div className={styles.alertBody}>
        <p>{title ?? t('acad.error.title')}</p>
        <p>{text ?? t('acad.error.text')}</p>
        <div className={styles.alertActions}>
          <button type="button" className={styles.button} onClick={onRetry}><RefreshCw aria-hidden />{t('acad.error.retry')}</button>
        </div>
      </div>
    </div>
  );
}

/** Server akademiyani hali bermaydi (404 «Cannot GET»): ochiq matn, soxta kurs yo'q. */
export function CardMissing({ testId }: { testId?: string }) {
  const { t } = useTranslation();
  return <p className={styles.info} data-testid={testId}><Info aria-hidden />{t('acad.missing')}</p>;
}
