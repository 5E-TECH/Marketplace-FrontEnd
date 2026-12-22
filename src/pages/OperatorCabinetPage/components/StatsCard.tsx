import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useOperatorStatsViewQuery } from '../../../features/operator/api/operatorStatsQueries';
import { percentText } from '../../../features/operator/lib/operatorStatsView';
import { money } from '../../../features/sellerFinance/lib/financeFormat';
import type { OperatorEarnings } from '../../../features/operatorMarket/model/operatorMarketTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Tile, TileGrid } from '../../OperatorStatsPage/components/StatsParts';
import bal from '../../AffiliateBalancePage/AffiliateBalancePage.module.css';
import styles from '../OperatorCabinetPage.module.css';

/**
 * «Bu oy»: qo'ng'iroqlar, tasdiqlangan va yetkazilgan buyurtmalar («Statistikam» bilan bir manba — `GET /operator/stats`)
 * va yozilgan haq (balans bilan bir manba — `GET /operator/earnings`).
 */
export function StatsCard({ from, to, earnings }: { from: string; to: string; earnings: OperatorEarnings | null | undefined }) {
  const { t } = useTranslation();
  const stats = useOperatorStatsViewQuery(from, to);
  const data = stats.data;
  const loading = !data && !stats.isError;
  const dash = '—';
  return (
    <section className={`${bal.card} ${styles.stats}`} aria-labelledby="omk-stats" data-testid="cabinet-stats">
      <div className={styles.statsHead}>
        <div className={bal.cardHead}>
          <h2 id="omk-stats" className={bal.h2}>{t('omk.cab.statsTitle')}</h2>
          <span className={bal.lead}>{t('omk.cab.statsLead')}</span>
        </div>
        <Link to="/operator/stats" className={bal.inlineLink}>{t('omk.cab.statsLink')}<ChevronRight aria-hidden /></Link>
      </div>
      <TileGrid className={styles.statsTiles}>
        <Tile skeleton={loading} label={t('omk.cab.calls')} value={data ? String(data.attempts) : dash} testId="cabinet-calls" />
        <Tile skeleton={loading} label={t('omk.cab.confirmed')} value={data ? String(data.confirmed) : dash} sub={data && percentText(data.approveRate) ? t('omk.cab.confirmedSub', { rate: percentText(data.approveRate) ?? '' }) : undefined} testId="cabinet-confirmed" />
        <Tile skeleton={loading} label={t('omk.cab.delivered')} value={data && typeof data.delivered === 'number' ? String(data.delivered) : dash} testId="cabinet-delivered" />
        <Tile
          skeleton={earnings === undefined}
          label={t('omk.cab.fee')}
          value={earnings ? money(earnings.accrued) : dash}
          unit={earnings ? t('omk.som') : undefined}
          sub={earnings ? t('omk.cab.feeSub', { count: earnings.soldOrders, fee: money(earnings.feePerSale) }) : earnings === null ? t('omk.cab.feeMissing') : undefined}
          testId="cabinet-fee"
        />
      </TileGrid>
      {stats.isError && !data ? <p className={bal.small}>{t('omk.cab.statsError')}</p> : null}
    </section>
  );
}
