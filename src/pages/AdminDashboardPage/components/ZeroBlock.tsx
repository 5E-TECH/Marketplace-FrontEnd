import { Inbox } from 'lucide-react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { MoreLink, SectionCard } from '../../../features/adminMetrics/ui/MetricsParts';
import shared from '../../../features/adminMetrics/ui/metrics.module.css';
import styles from '../AdminDashboardPage.module.css';

const STEPS = [
  { key: 'step1', to: '/admin/products' },
  { key: 'step2', to: '/admin/inventory' },
  { key: 'step3', to: '/admin/sellers' },
] as const;

/** Yangi platforma (admin-panel holatlar «hammasi 0»): lid hali kelmagan — ishga tushirish qadamlari. */
export function ZeroBlock() {
  const { t } = useTranslation();
  return (
    <SectionCard id="zero-title" title={t('dsh.zero.title')} className={styles.flowSlot} testId="zero-block">
      <div className={shared.stateBody}>
        <span className={shared.stateIcon} aria-hidden><Inbox /></span>
        <p className={shared.stateTitle}>{t('dsh.zero.heading')}</p>
        <p className={styles.zeroText}>{t('dsh.zero.text')}</p>
      </div>
      <ol className={styles.steps}>
        {STEPS.map((step, index) => (
          <li key={step.key}>
            <span className={styles.stepNumber} aria-hidden>{index + 1}</span>
            <span className={styles.stepText}>
              <span className={styles.stepTitle}>{t(`dsh.zero.${step.key}`)}</span>
              <span className={styles.stepSub}>{t(`dsh.zero.${step.key}.sub`)}</span>
            </span>
            <MoreLink to={step.to}>{t(`dsh.zero.${step.key}.link`)}</MoreLink>
          </li>
        ))}
      </ol>
    </SectionCard>
  );
}
