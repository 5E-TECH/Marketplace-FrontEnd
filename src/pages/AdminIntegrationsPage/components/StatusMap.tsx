import { STATUS_MAP } from '../../../features/adminIntegrations/lib/integrationView';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import styles from '../AdminIntegrationsPage.module.css';
import { CardHead, ElchiChip, OrderBadge } from './parts';

/** «Holatlar mosligi» — Elchi webhook lug'ati → buyurtma holati (backend `targetOf` bo'yicha). */
export function StatusMap({ phone }: { phone: boolean }) {
  const { t } = useTranslation();
  const ours = (status: (typeof STATUS_MAP)[number]['ours']) => (status ? <OrderBadge status={status} /> : <span className={styles.cellSub}>{t('itg.map.noEffect')}</span>);
  return (
    <section className={`${styles.card} ${styles.flushCard}`} aria-labelledby="itg-m-h" data-testid="status-map">
      <div className={styles.cardPad} style={phone ? undefined : { display: 'contents' }}>
        <CardHead id="itg-m-h" title={t('itg.map.title')} sub={t('itg.map.sub')} />
      </div>
      {phone ? (
        <ul className={`${styles.mapList} ${styles.cardPad}`}>
          {STATUS_MAP.map((row) => (
            <li key={row.meaning} className={styles.mapItem}>
              <span className={styles.chips}>{row.raw.map((raw) => <ElchiChip key={raw} status={raw} />)}</span>
              <span className={styles.badges}>{ours(row.ours)}</span>
              <span className={styles.cellSub}>{t(`itg.map.${row.meaning}`)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className={styles.tableScroll}>
          <table className={styles.table}>
            <caption className={styles.visuallyHidden}>{t('itg.map.caption')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('itg.col.elchiStatus')}</th>
                <th scope="col">{t('itg.col.ours')}</th>
                <th scope="col">{t('itg.col.meaning')}</th>
              </tr>
            </thead>
            <tbody>
              {STATUS_MAP.map((row) => (
                <tr key={row.meaning}>
                  <td><span className={styles.chips}>{row.raw.map((raw) => <ElchiChip key={raw} status={raw} />)}</span></td>
                  <td>{ours(row.ours)}</td>
                  <td><span className={styles.cellSub}>{t(`itg.map.${row.meaning}`)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className={styles.foot}>{t('itg.map.foot')}</p>
    </section>
  );
}
