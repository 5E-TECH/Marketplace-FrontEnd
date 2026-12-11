import type { UseQueryResult } from '@tanstack/react-query';
import { CircleCheck, Landmark } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useCabinetProfileQuery } from '../../../features/wholesalerCabinet/api/cabinetQueries';
import { settlementPath } from '../../../features/wholesalerCabinet/lib/cabinetPaths';
import { accountTail, dayLabel, nextSettlementDay, periodLabel } from '../../../features/wholesalerCabinet/lib/panelStats';
import { isTransfer, payoutOf } from '../../../features/wholesalerCabinet/lib/settlementView';
import type { CabinetSettlement } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import styles from '../WholesalerPaymentsPage.module.css';

const COLUMNS = 6;

/**
 * «Bank o'tkazmalari» (optovik-otkazmalar — chizilmagan, optovik-tolovlar uslubida): bank fayliga tushgan aktlar
 * (BE-33 EXPORTED · PAID) — muzlatilgan summa, fayl va to'lov vaqti. Topshiriqnoma raqami backendda yo'q — taklif.
 */
export function TransfersTab({ settlements }: { settlements: UseQueryResult<CabinetSettlement[]> }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const profile = useCabinetProfileQuery();
  const items = (settlements.data ?? []).filter(isTransfer);
  const total = items.reduce((sum, item) => sum + payoutOf(item), 0);
  const sum = (value: number) => t('wp.sum', { amount: formatMoney(value) });
  const tail = accountTail(profile.data?.bankAccount);

  const badge = (settlement: CabinetSettlement) => (settlement.status === 'PAID'
    ? <Badge tone="success" icon={CircleCheck} testId="transfer-state">{t('wp.tr.state.PAID')}</Badge>
    : <Badge tone="info" icon={Landmark} testId="transfer-state">{t('wp.tr.state.EXPORTED')}</Badge>);
  const paid = (settlement: CabinetSettlement) => (settlement.paidAt
    ? tashkentDateTime(settlement.paidAt)
    : <span className={styles.sub}>{t('wp.tr.notPaid')}</span>);

  const head = (
    <div className={styles.head}>
      <div className={styles.headTitle}>
        <h2 id="wp-tr-title">{t('wp.tr.title')}</h2>
        <span>{t('wp.tr.sub')}</span>
      </div>
    </div>
  );

  if (settlements.isError && !settlements.data) {
    return (
      <section className={cabinet.card} aria-labelledby="wp-tr-title" data-testid="payments-transfers">
        {head}
        <LoadError error={settlements.error} onRetry={() => void settlements.refetch()} heading={t('wp.acts.error')} body={t('wp.mov.errorText')} />
      </section>
    );
  }

  if (!settlements.isPending && items.length === 0) {
    return (
      <section className={cabinet.card} aria-labelledby="wp-tr-title" data-testid="payments-transfers">
        {head}
        <div className={styles.empty}>
          <span className={styles.emptyIcon} aria-hidden><Landmark /></span>
          <h3>{t('wp.tr.empty')}</h3>
          <p>{t('wp.tr.emptyText', { date: dayLabel(nextSettlementDay()) })}</p>
        </div>
      </section>
    );
  }

  const footer = t('wp.tr.footer', { count: items.length, amount: formatMoney(total) });

  const phoneList = (
    <div className={styles.phoneCard}>
      <ul className={styles.phoneList} data-testid="transfers-list">
        {settlements.isPending ? (
          <li className={styles.loadingRow}><span className={styles.spinner} aria-hidden />{t('wp.mov.loading')}</li>
        ) : items.map((settlement) => (
          <li key={settlement.id}>
            <Link to={settlementPath(settlement.id)} className={styles.phoneItem} data-testid={`transfer-row-${settlement.id}`}>
              <span className={styles.phoneTop}><span className={styles.phoneDay}>{settlement.number}</span>{badge(settlement)}</span>
              <span className={styles.phoneName}>{periodLabel(settlement.periodStart, settlement.periodEnd)}</span>
              <span className={styles.phoneBottom}><span>{paid(settlement)}</span><span>{sum(payoutOf(settlement))}</span></span>
            </Link>
          </li>
        ))}
      </ul>
      {settlements.isPending ? null : <div className={styles.phoneFoot}><span>{footer}</span></div>}
    </div>
  );

  const table = (
    <div className={cabinet.tableWrap}>
      <table className={`${cabinet.table} ${styles.table}`} aria-busy={settlements.isPending || undefined} data-testid="transfers-table">
        <caption className={cabinet.visuallyHidden}>{t('wp.tr.caption')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('wp.tr.col.act')}</th>
            <th scope="col" data-wide>{t('wp.tr.col.period')}</th>
            <th scope="col" data-wide>{t('wp.tr.col.file')}</th>
            <th scope="col" data-end>{t('wp.tr.col.amount')}</th>
            <th scope="col">{t('wp.tr.col.state')}</th>
            <th scope="col">{t('wp.tr.col.paid')}</th>
          </tr>
        </thead>
        <tbody>
          {settlements.isPending ? (
            <>
              <tr><td colSpan={COLUMNS}><span className={styles.loadingRow}><span className={styles.spinner} aria-hidden />{t('wp.mov.loading')}</span></td></tr>
              {[0, 1].map((index) => <tr key={index}>{[...Array(COLUMNS).keys()].map((cell) => <td key={cell}><span className={styles.bone} data-size="line" /></td>)}</tr>)}
            </>
          ) : items.map((settlement) => (
            <tr key={settlement.id} className={cabinet.clickRow} onClick={() => void navigate(settlementPath(settlement.id))} data-testid={`transfer-row-${settlement.id}`}>
              <td>
                <span className={styles.stack}>
                  <Link to={settlementPath(settlement.id)} className={styles.dayLink} onClick={(event) => event.stopPropagation()}>{settlement.number}</Link>
                  <span className={`${styles.sub} ${styles.compactOnly}`}>{periodLabel(settlement.periodStart, settlement.periodEnd)}</span>
                </span>
              </td>
              <td data-wide>{periodLabel(settlement.periodStart, settlement.periodEnd)}</td>
              <td data-wide>{settlement.exportedAt ? tashkentDateTime(settlement.exportedAt) : t('wp.dash')}</td>
              <td data-end><span className={styles.strong}>{sum(payoutOf(settlement))}</span></td>
              <td>{badge(settlement)}</td>
              <td>{paid(settlement)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <section className={`${cabinet.card} ${styles.listCard}`} aria-labelledby="wp-tr-title" data-testid="payments-transfers">
      {head}
      {phone ? phoneList : table}
      {!phone && !settlements.isPending ? <div className={styles.foot}><span data-testid="transfers-total">{footer}</span></div> : null}
      <p className={styles.note}>
        {t('wp.tr.note', { account: tail ? `···· ${tail}` : t('wp.dash') })} <span className={styles.tbd}>{t('wp.tr.noteTbd')}</span>
      </p>
    </section>
  );
}
