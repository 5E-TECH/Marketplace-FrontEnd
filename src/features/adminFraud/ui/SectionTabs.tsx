import { useNavigate } from 'react-router-dom';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import styles from './SectionTabs.module.css';

export type FraudSection = 'incidents' | 'blacklist' | 'fees';

interface SectionTabsProps {
  current: FraudSection;
  /** Ochiq hodisalar (filtrsiz); `null` — hali yuklanmagan yoki xato (son ko'rsatilmaydi). */
  incidents: number | null;
  /** Ushlab turilgan haqlar soni. */
  fees: number | null;
  /** Qora ro'yxatdagi faol yozuvlar (faqat shu sahifada ma'lum; boshqa sahifalarda son ko'rsatilmaydi). */
  blacklist?: number | null;
}

/**
 * «Hodisalar · Qora ro‘yxat · Ushlab turilgan haqlar» (admin-firibgarlik va admin-ushlangan-haqlar). Qora ro‘yxat
 * (FE-45, №175 chizilmagan) — shu taxtalar naqshida `/admin/fraud/blacklist`.
 */
export function SectionTabs({ current, incidents, fees, blacklist = null }: SectionTabsProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const count = (value: number | null) => (value === null ? null : <span className={styles.count}>{value}</span>);
  return (
    <div role="tablist" aria-label={t('fr.sections')} className={styles.tabs}>
      <button type="button" role="tab" aria-selected={current === 'incidents'} className={styles.tab} onClick={() => { if (current !== 'incidents') void navigate('/admin/fraud'); }}>
        {t('fr.tab.incidents')}
        {count(incidents)}
      </button>
      <button type="button" role="tab" aria-selected={current === 'blacklist'} className={styles.tab} onClick={() => { if (current !== 'blacklist') void navigate('/admin/fraud/blacklist'); }}>
        {t('fr.tab.blacklist')}
        {count(blacklist)}
      </button>
      <button type="button" role="tab" aria-selected={current === 'fees'} className={styles.tab} onClick={() => { if (current !== 'fees') void navigate('/admin/fraud/fees'); }}>
        {t('fr.tab.fees')}
        {count(fees)}
      </button>
    </div>
  );
}
