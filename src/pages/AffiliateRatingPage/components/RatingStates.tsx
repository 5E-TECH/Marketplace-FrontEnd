import { CloudOff, RefreshCw } from 'lucide-react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import q from '../../AffiliateQualityPage/AffiliateQualityPage.module.css';

export { CardMissing, CardSkeleton } from '../../AffiliateQualityPage/components/CardStates';

/** Xato («Sifat va choralar» holatlari naqshi): reyting o'zgarmagan, faqat sahifa ochilmadi; «Qayta urinish». */
export function RatingError({ onRetry, testId, text }: { onRetry: () => void; testId?: string; text?: string }) {
  const { t } = useTranslation();
  return (
    <div className={q.alert} role="alert" data-testid={testId}>
      <span className={q.alertIcon} aria-hidden><CloudOff /></span>
      <div className={q.alertBody}>
        <p>{t('sq.error.title')}</p>
        <p>{text ?? t('srt.error.text')}</p>
        <div className={q.alertActions}>
          <button type="button" className={q.button} onClick={onRetry}><RefreshCw aria-hidden />{t('sq.error.retry')}</button>
        </div>
      </div>
    </div>
  );
}
