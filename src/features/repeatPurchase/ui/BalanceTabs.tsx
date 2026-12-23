import { Link } from 'react-router-dom';
import tabs from '../../adminFraud/ui/SectionTabs.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { usePageBack } from '../../../shared/ui/PageHeader/pageTitle';
import styles from './Tabs.module.css';

export type BalanceTab = 'balance' | 'repeat';

const TABS: readonly { value: BalanceTab; path: string; label: 'rp.tab.balance' | 'rp.tab.repeat' }[] = [
  { value: 'balance', path: '/affiliate/balance', label: 'rp.tab.balance' },
  { value: 'repeat', path: '/affiliate/balance/repeat-share', label: 'rp.tab.repeat' },
];

/**
 * «Balans» bo'limi yorliqlari (karkas-E: sotuvchi-takroriy-ulush №94 — «Balans» ichidagi «Takroriy xarid» tabi):
 * «Balans» (FE-07) va «Takroriy xarid» (FE-83). Har yorliq — alohida manzil; yuqori qatorda «orqaga» yo'q.
 */
export function BalanceTabs({ current }: { current: BalanceTab }) {
  const { t } = useTranslation();
  usePageBack('none');
  return (
    <div role="tablist" aria-label={t('rp.balanceTabs')} className={tabs.tabs} data-testid="balance-tabs">
      {TABS.map((tab) => (
        <Link
          key={tab.value}
          to={tab.path}
          role="tab"
          aria-selected={current === tab.value}
          className={`${tabs.tab} ${styles.link}`}
          data-testid={`balance-tab-${tab.value}`}
        >
          {t(tab.label)}
        </Link>
      ))}
    </div>
  );
}
