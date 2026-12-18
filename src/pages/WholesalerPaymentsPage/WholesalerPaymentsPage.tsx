import { Link, useLocation } from 'react-router-dom';
import { useAllSettlementsQuery } from '../../features/wholesalerCabinet/api/paymentsQueries';
import { PAYMENT_SECTIONS, paymentSectionOf, type PaymentSection } from '../../features/wholesalerCabinet/lib/cabinetPaths';
import { isTransfer } from '../../features/wholesalerCabinet/lib/settlementView';
import cabinet from '../../features/wholesalerCabinet/ui/cabinet.module.css';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { loadingCountText } from '../../shared/lib/countText';
import { usePageBack } from '../../shared/ui/PageHeader/pageTitle';
import { ActsTab } from './components/ActsTab';
import { PaymentsTab } from './components/PaymentsTab';
import { TransfersTab } from './components/TransfersTab';
import styles from './WholesalerPaymentsPage.module.css';

/**
 * «To'lovlar va aktlar» (FE-24, TZ 6.8 MOL-7, 6.9 OPT-3): «To'lovlar» — pul holati (moliya hisobidan), keyingi akt,
 * oxirgi akt-sverka va pul harakatlari (optovik-tolovlar); «Akt-sverkalar» va «Bank o'tkazmalari» — chizilmagan
 * (optovik-aktlar, optovik-otkazmalar), shu dizayn tilida. Tablar — alohida manzil (havola bilan ulashiladi).
 */
export default function WholesalerPaymentsPage() {
  const { t } = useTranslation();
  const section = paymentSectionOf(useLocation().pathname);
  // Tablar bitta bo'lim: «‹ To'lovlar va aktlar» orqaga havolasi chiqmaydi.
  usePageBack(section === 'payments' ? null : 'none');
  const settlements = useAllSettlementsQuery();
  const counts: Record<PaymentSection, number | null> = {
    payments: null,
    acts: settlements.data ? settlements.data.length : null,
    transfers: settlements.data ? settlements.data.filter(isTransfer).length : null,
  };

  return (
    <div className={cabinet.page}>
      <nav className={styles.sections} aria-label={t('wp.tabs')}>
        {(Object.keys(PAYMENT_SECTIONS) as PaymentSection[]).map((key) => (
          <Link
            key={key}
            to={PAYMENT_SECTIONS[key]}
            className={styles.tab}
            aria-current={section === key ? 'page' : undefined}
            data-count={key === 'payments' ? undefined : true}
            replace
          >
            {t(`wp.tab.${key}`)}
            {key === 'payments' ? null : <span className={styles.count}>{loadingCountText(counts[key], settlements.isError)}</span>}
          </Link>
        ))}
      </nav>
      {section === 'payments' ? <PaymentsTab settlements={settlements} /> : null}
      {section === 'acts' ? <ActsTab settlements={settlements} /> : null}
      {section === 'transfers' ? <TransfersTab settlements={settlements} /> : null}
    </div>
  );
}
