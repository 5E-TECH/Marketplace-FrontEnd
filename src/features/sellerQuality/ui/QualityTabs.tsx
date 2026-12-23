import { Link } from 'react-router-dom';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { usePageBack } from '../../../shared/ui/PageHeader/pageTitle';
import tabs from '../../adminFraud/ui/SectionTabs.module.css';
import styles from './QualityTabs.module.css';

export type QualityTab = 'measures' | 'rating';

const TABS: readonly { value: QualityTab; path: string; label: 'srt.tab.measures' | 'srt.tab.rating' }[] = [
  { value: 'measures', path: '/affiliate/quality', label: 'srt.tab.measures' },
  { value: 'rating', path: '/affiliate/quality/rating', label: 'srt.tab.rating' },
];

/**
 * «Sifat va choralar» bo'limi yorliqlari (karkas-E: sotuvchi-reyting — «Sifat va choralar» ichidagi «Reyting» tabi):
 * «Choralar» (FE-46, №87) va «Reyting» (FE-58, №88). Har yorliq — alohida manzil; yuqori qatorda «orqaga» yo'q.
 */
export function QualityTabs({ current }: { current: QualityTab }) {
  const { t } = useTranslation();
  usePageBack('none');
  return (
    <div role="tablist" aria-label={t('srt.tabs')} className={tabs.tabs} data-testid="quality-tabs">
      {TABS.map((tab) => (
        <Link
          key={tab.value}
          to={tab.path}
          role="tab"
          aria-selected={current === tab.value}
          className={`${tabs.tab} ${styles.link}`}
          data-testid={`quality-tab-${tab.value}`}
        >
          {t(tab.label)}
        </Link>
      ))}
    </div>
  );
}
