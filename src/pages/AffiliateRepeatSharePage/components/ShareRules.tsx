import { percentNumber } from '../../../features/repeatPurchase/lib/repeatText';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import q from '../../AffiliateQualityPage/AffiliateQualityPage.module.css';

/**
 * «Qanday ishlaydi» (SAYT-5): kimga, qancha (foiz — serverdan, `lastSharePercent`; yo'q bo'lsa — foizsiz matn), qachon
 * (yetkazilganda avtomatik, HOLD → AVAILABLE), qaytsa va mijoz ma'lumoti ko'rsatilmasligi.
 */
export function ShareRules({ percent }: { percent: number | null }) {
  const { t, language } = useTranslation();
  return (
    <section className={q.card} aria-labelledby="repeat-rules-title" data-testid="repeat-rules">
      <div className={q.cardHead}>
        <div className={q.cardTitle}><h2 id="repeat-rules-title">{t('rp.rules.title')}</h2></div>
      </div>
      <ul className={q.rules}>
        <li><b>{t('rp.rules.who.title')}</b><span>{t('rp.rules.who.text')}</span></li>
        <li>
          <b>{t('rp.rules.amount.title')}</b>
          <span data-testid="repeat-rules-amount">
            {percent !== null ? t('rp.rules.amount.text', { percent: percentNumber(percent, language) }) : t('rp.rules.amount.textNone')}
          </span>
        </li>
        <li><b>{t('rp.rules.when.title')}</b><span>{t('rp.rules.when.text')}</span></li>
        <li><b>{t('rp.rules.return.title')}</b><span>{t('rp.rules.return.text')}</span></li>
        <li><b>{t('rp.rules.privacy.title')}</b><span>{t('rp.rules.privacy.text')}</span></li>
      </ul>
    </section>
  );
}
