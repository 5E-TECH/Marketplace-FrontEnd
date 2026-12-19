import { ArrowRight, Check, CircleX, Info } from 'lucide-react';
import type { SellerStage } from '../../../features/sellerQuality/model/sellerQualityTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { nowText, type BannerView } from '../model/qualityText';
import styles from '../AffiliateQualityPage.module.css';
import { CardError, CardSkeleton } from './CardStates';

interface LadderProps {
  /** Belgilangan qadamlar; `null` — server choralarni bermaydi: belgi va «Hozir» yo'q. */
  done: readonly boolean[] | null;
  now: string | null;
  days: number;
}

/** Jazo zinasi: ogohlantirish → haqni 30 kungacha ushlab turish → bloklash; o'tilgan qadam — to'q doira va belgi. */
function Ladder({ done: marks, now, days }: LadderProps) {
  const { t } = useTranslation();
  const steps = [t('sq.step.1'), t('sq.step.2', { days }), t('sq.step.3')];
  return (
    <div className={styles.ladder} data-testid="sq-ladder">
      <span className={styles.ladderLabel}>{t('sq.ladder')}</span>
      <ol className={styles.steps}>
        {steps.flatMap((label, index) => {
          const done = Boolean(marks?.[index]);
          const item = (
            <li key={label} className={styles.step} data-done={done || undefined} data-step={index + 1}>
              <span className={styles.stepMark}>{done ? <Check aria-label={t('sq.stepDone')} /> : index + 1}</span>
              <span className={styles.stepText}>{label}</span>
            </li>
          );
          return index === 0 ? [item] : [<li key={`arrow-${label}`} className={styles.arrow} aria-hidden><ArrowRight /></li>, item];
        })}
      </ol>
      {now ? <span className={styles.now} data-testid="sq-now">{t('sq.now')} <strong>{now}</strong></span> : null}
    </div>
  );
}

interface StatusBannerProps {
  phone: boolean;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  /** Server choralar ro'yxatini bermaydi (404). */
  missing: boolean;
  view: BannerView | null;
  stage: SellerStage;
  /** Zinada belgilangan qadamlar (`ladderDone`). */
  done: readonly boolean[];
  holdDays: number;
  onDetails: () => void;
}

/** Yuqori karta «Hozirgi holat»: eng muhim chora, «Tafsilot», jazo zinasi va «Oxirgi ogohlantirish». */
export function StatusBanner({ phone, loading, error, onRetry, missing, view, stage, done, holdDays, onDetails }: StatusBannerProps) {
  const { t } = useTranslation();
  if (loading || error) {
    return (
      <section className={`${styles.card} ${styles.banner}`} aria-label={t('sq.banner.label')} data-testid="sq-banner">
        {error ? <CardError onRetry={onRetry} testId="sq-banner-error" /> : <CardSkeleton widths={[60, 92, 74]} />}
      </section>
    );
  }
  if (missing || !view) {
    return (
      <section className={`${styles.card} ${styles.banner}`} aria-label={t('sq.banner.label')} data-testid="sq-banner" data-state="missing">
        <div className={styles.bannerHead}>
          <div className={styles.bannerMain}>
            <span className={styles.toneIcon} data-tone="neutral" aria-hidden><Info /></span>
            <div className={styles.bannerText}>
              <h2>{t('sq.banner.missing.title')}</h2>
              <p>{t('sq.banner.missing.text')}</p>
            </div>
          </div>
        </div>
        <Ladder done={null} now={null} days={holdDays} />
      </section>
    );
  }
  const Icon = view.icon;
  const details = view.measure ? (
    <div className={styles.bannerActions}>
      <button type="button" className={styles.button} onClick={onDetails}><Info aria-hidden />{t('sq.details')}</button>
    </div>
  ) : null;
  return (
    <section className={`${styles.card} ${styles.banner}`} aria-label={t('sq.banner.label')} data-testid="sq-banner" data-tone={view.tone}>
      <div className={styles.bannerHead}>
        <div className={styles.bannerMain}>
          <span className={styles.toneIcon} data-tone={view.tone} aria-hidden><Icon /></span>
          <div className={styles.bannerText}>
            <h2>{phone ? view.titleShort : view.title}</h2>
            <p>{phone ? view.textShort : view.text}</p>
          </div>
        </div>
        {phone ? null : details}
      </div>
      <Ladder done={done} now={nowText(t, stage, view.measure, phone)} days={holdDays} />
      {view.finalWarning ? (
        <div className={styles.final} role="alert" data-testid="sq-final">
          <CircleX aria-hidden />
          <div>
            <p>{t('sq.final.title')}</p>
            <p>{t('sq.final.text')}</p>
          </div>
        </div>
      ) : null}
      {phone ? details : null}
    </section>
  );
}
