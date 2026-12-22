import { Link } from 'react-router-dom';
import { useStaleLotsQuery } from '../../../features/wholesalerCabinet/api/analyticsQueries';
import { STOCK_SECTIONS, type StockSection } from '../../../features/wholesalerCabinet/lib/cabinetPaths';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { loadingCountText } from '../../../shared/lib/countText';
import styles from '../slowStock.module.css';

/**
 * «Qoldiq | Sekin sotilayotgan N» (karkas-E: «Qoldiq» ichida tab, menyu bandi emas). Son — 90 kundan beri sotilmagan
 * partiyalar (`GET /wholesaler/stock/stale-lots`, bitta so'rov ikkala bo'limda); javob kelmasa — «—».
 */
export function StockSections({ section }: { section: StockSection }) {
  const { t } = useTranslation();
  const stale = useStaleLotsQuery();
  const value = stale.data?.items.length ?? null;
  return (
    <nav className={styles.sections} aria-label={t('ws.sections')} data-testid="stock-sections">
      {(Object.keys(STOCK_SECTIONS) as StockSection[]).map((key) => (
        <Link
          key={key}
          to={STOCK_SECTIONS[key]}
          className={styles.tab}
          aria-current={section === key ? 'page' : undefined}
          data-count={key === 'slow' ? true : undefined}
          data-testid={`stock-section-${key}`}
          replace
        >
          {t(`ws.section.${key}`)}
          {key === 'slow' ? (
            <span className={styles.count} data-tone={value ? 'warning' : undefined} data-testid="stock-slow-count">
              {loadingCountText(value, stale.isError)}
            </span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}
