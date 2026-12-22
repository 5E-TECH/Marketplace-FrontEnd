import { useNavigate } from 'react-router-dom';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import styles from './leadDistribution.module.css';

/**
 * Nazoratchi «Navbat» bo'limlari (karkas-E: «Taqsimot» — «Navbat» ichidagi yorliq, FE-56): «Navbat | Taqsimot».
 * Ko'rinishi — admin «Buyurtmalar» bo'lim tugmalari nusxasi.
 */
export function QueueSectionTabs({ current }: { current: 'queue' | 'distribution' }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const tabs = [
    { key: 'queue', path: '/supervisor', label: t('ld.sv.queue') },
    { key: 'distribution', path: '/supervisor/distribution', label: t('ld.sv.distribution') },
  ] as const;
  return (
    <div className={styles.sections} role="tablist" aria-label={t('ld.sv.sections')} data-testid="queue-sections">
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          role="tab"
          className={styles.sectionTab}
          aria-selected={tab.key === current}
          onClick={tab.key === current ? undefined : () => void navigate(tab.path)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
