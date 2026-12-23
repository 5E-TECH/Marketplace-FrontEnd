import { Link } from 'react-router-dom';
import tabs from '../../adminFraud/ui/SectionTabs.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { usePageBack } from '../../../shared/ui/PageHeader/pageTitle';
import styles from './Tabs.module.css';

export type SiteContentTab = 'repeat';

const TABS: readonly { value: SiteContentTab; path: string; label: 'rp.siteTab.repeat' }[] = [
  { value: 'repeat', path: '/admin/site-content/repeat-purchase', label: 'rp.siteTab.repeat' },
];

/**
 * «Sayt kontenti» bo'limi yorliqlari (karkas-E: admin-takroriy-xarid №189 — «Sayt kontenti» ichidagi «Takroriy xarid»
 * tabi). Hozir bitta yorliq; bo'limning boshqa yorliqlari o'z kartalari bilan shu ro'yxatga qo'shiladi.
 */
export function SiteContentTabs({ current }: { current: SiteContentTab }) {
  const { t } = useTranslation();
  usePageBack('none');
  return (
    <div role="tablist" aria-label={t('rp.siteTabs')} className={tabs.tabs} data-testid="site-content-tabs">
      {TABS.map((tab) => (
        <Link
          key={tab.value}
          to={tab.path}
          role="tab"
          aria-selected={current === tab.value}
          className={`${tabs.tab} ${styles.link}`}
          data-testid={`site-content-tab-${tab.value}`}
        >
          {t(tab.label)}
        </Link>
      ))}
    </div>
  );
}
