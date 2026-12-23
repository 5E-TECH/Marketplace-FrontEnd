import { useNavigate } from 'react-router-dom';
import ld from '../../leadDistribution/ui/leadDistribution.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';

/**
 * Nazoratchi «Qo‘ng‘iroq yozuvlari» bo'limlari (karkas-E §3.2.4: `nazoratchi-jonli` — «Qo‘ng‘iroq yozuvlari» ichidagi
 * «Jonli» yorlig'i, FE-67): «Yozuvlar | Jonli». Ko'rinishi — «Navbat | Taqsimot» (FE-56) nusxasi.
 */
export function RecordingsSectionTabs({ current }: { current: 'recordings' | 'live' }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const tabs = [
    { key: 'recordings', path: '/supervisor/recordings', label: t('lc.section.recordings') },
    { key: 'live', path: '/supervisor/recordings/live', label: t('lc.section.live') },
  ] as const;
  return (
    <div className={ld.sections} role="tablist" aria-label={t('lc.sections')} data-testid="recordings-sections">
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          role="tab"
          className={ld.sectionTab}
          aria-selected={tab.key === current}
          onClick={tab.key === current ? undefined : () => void navigate(tab.path)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
