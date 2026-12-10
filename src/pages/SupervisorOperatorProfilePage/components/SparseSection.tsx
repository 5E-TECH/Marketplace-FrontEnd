import { UserRound, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import styles from '../SupervisorOperatorProfilePage.module.css';

/** «Ma’lumot kam» (holatlar 4): operator hali kirmagan yoki qo'ng'iroq qilmagan — rad foizi va 7 kun o'rnida. */
export function SparseSection({ name }: { name: string }) {
  const { t } = useTranslation();
  return (
    <section className={styles.card} aria-labelledby="opr-sparse" data-order="outcome" data-testid="sparse-section">
      <div className={styles.head}>
        <div className={styles.headText}><h2 id="opr-sparse">{t('opr.sparse.title')}</h2></div>
      </div>
      <div className={styles.empty}>
        <span className={styles.emptyIcon} aria-hidden><UserRound /></span>
        <h3>{t('opr.sparse.empty')}</h3>
        <p>{t('opr.sparse.text', { name })}</p>
        <div><Link to="/supervisor/operators?tab=team" className={styles.secondary}><Users aria-hidden />{t('opr.sparse.team')}</Link></div>
      </div>
    </section>
  );
}
