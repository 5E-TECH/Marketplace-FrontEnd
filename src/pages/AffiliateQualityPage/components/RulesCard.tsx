import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { QualityThresholds } from '../../../features/sellerQuality/model/sellerQualityTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import styles from '../AffiliateQualityPage.module.css';

/** «Qoidalar» (TZ 7, sotuvchi ofertasi): uchta qoida va jazo zinasi; chegaralar — server sozlamasi yoki kod qiymati. */
export function RulesCard({ thresholds }: { thresholds: QualityThresholds }) {
  const { t } = useTranslation();
  return (
    <section className={styles.card} aria-labelledby="sq-rules" data-testid="sq-rules">
      <div className={styles.cardHead}>
        <div className={styles.cardTitle}><h2 id="sq-rules">{t('sq.rules.title')}</h2></div>
        <Link className={styles.headLink} to="/profile/offer">{t('sq.rules.offer')}<ChevronRight aria-hidden /></Link>
      </div>
      <ul className={styles.rules}>
        <li><b>{t('sq.rules.quality.title')}</b><span>{t('sq.rules.quality.text', { min: thresholds.minLeads, valid: thresholds.validPercent, confirm: thresholds.confirmPercent })}</span></li>
        <li><b>{t('sq.rules.self.title')}</b><span>{t('sq.rules.self.text')}</span></li>
        <li><b>{t('sq.rules.ad.title')}</b><span>{t('sq.rules.ad.text')}</span></li>
      </ul>
      <p className={styles.muted}>{t('sq.rules.foot', { days: thresholds.feeHoldMaxDays })}</p>
    </section>
  );
}
