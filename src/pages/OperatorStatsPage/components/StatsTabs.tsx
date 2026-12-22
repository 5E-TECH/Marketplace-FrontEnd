import { Link } from 'react-router-dom';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import styles from './StatsTabs.module.css';

/** «Ko‘rsatkichlar · Sifat baholarim» — Statistikam ichidagi tablar (karkas-E: «Baholarim» — Statistikam tabi). */
export function StatsTabs({ current }: { current: 'stats' | 'evaluations' }) {
  const { t } = useTranslation();
  return (
    <nav className={styles.tabs} aria-label={t('cev.op.tabs')} data-testid="stats-tabs">
      <Link to="/operator/stats" className={styles.tab} aria-current={current === 'stats' ? 'page' : undefined}>{t('cev.op.tab.stats')}</Link>
      <Link to="/operator/stats/evaluations" className={styles.tab} aria-current={current === 'evaluations' ? 'page' : undefined}>{t('cev.op.tab.evaluations')}</Link>
    </nav>
  );
}
