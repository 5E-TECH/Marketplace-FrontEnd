import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { RatingRules } from '../../../features/sellerRating/model/ratingTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import q from '../../AffiliateQualityPage/AffiliateQualityPage.module.css';

/** «Reyting qanday hisoblanadi» (SOT-8): hisob vaqti, davr, uch chegara, «hisoblanmagan» sharti va jazo zinasi. */
export function RatingRulesCard({ rules, holdDays }: { rules: RatingRules; holdDays: number }) {
  const { t } = useTranslation();
  return (
    <section className={q.card} aria-labelledby="rating-rules" data-testid="rating-rules">
      <div className={q.cardHead}>
        <div className={q.cardTitle}><h2 id="rating-rules">{t('srt.rules.title')}</h2></div>
        <Link className={q.headLink} to="/profile/offer">{t('sq.rules.offer')}<ChevronRight aria-hidden /></Link>
      </div>
      <ul className={q.rules}>
        <li><b>{t('srt.rules.when.title')}</b><span>{t('srt.rules.when.text', { time: rules.calcTime, days: rules.windowDays })}</span></li>
        <li>
          <b>{t('srt.rules.limits.title')}</b>
          <span>{t('srt.rules.limits.text', { valid: rules.validPercent, confirm: rules.confirmPercent, sale: rules.salePercent, orders: rules.minSaleOrders })}</span>
        </li>
        <li><b>{t('srt.rules.notRated.title')}</b><span>{t('srt.rules.notRated.text', { min: rules.minLeads, days: rules.windowDays })}</span></li>
        <li><b>{t('srt.rules.low.title')}</b><span>{t('srt.rules.low.text', { days: holdDays })}</span></li>
      </ul>
    </section>
  );
}
