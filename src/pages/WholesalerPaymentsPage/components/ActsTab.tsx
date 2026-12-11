import type { UseQueryResult } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useSettlementActsQueries } from '../../../features/wholesalerCabinet/api/paymentsQueries';
import { settlementPath } from '../../../features/wholesalerCabinet/lib/cabinetPaths';
import { dayLabel, nextSettlementDay, periodLabel } from '../../../features/wholesalerCabinet/lib/panelStats';
import { signedMoney } from '../../../features/wholesalerCabinet/lib/moneyView';
import { actView, lastDispute, openDispute, payoutOf } from '../../../features/wholesalerCabinet/lib/settlementView';
import type { CabinetSettlement, CabinetSettlementAct } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { ActBadge } from '../../../features/wholesalerCabinet/ui/settlement/ActBadge';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import styles from '../WholesalerPaymentsPage.module.css';

const COLUMNS = 7;

/**
 * «Akt-sverkalar» (optovik-aktlar — chizilmagan, optovik-tolovlar uslubida): hamma aktlar, holat (BE-33 + optovik javobi),
 * summalar va javobingiz. Qator — akt sahifasi (qatorlar, PDF, qabul, e'tiroz).
 */
export function ActsTab({ settlements }: { settlements: UseQueryResult<CabinetSettlement[]> }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const items = settlements.data ?? [];
  const acts = useSettlementActsQueries(items.map((item) => item.id));
  const actOf = (index: number): CabinetSettlementAct | null => acts[index]?.data ?? null;
  const sum = (value: number) => t('wp.sum', { amount: formatMoney(value) });

  const response = (settlement: CabinetSettlement, act: CabinetSettlementAct | null) => {
    if (settlement.status === 'VOID' || settlement.status === 'NETTED') return <span className={styles.response}>{t('wp.acts.response.void')}</span>;
    if (!act) return <span className={styles.response}>…</span>;
    const open = openDispute(act);
    if (open) return <span className={styles.response} data-tone="warning">{t('wp.acts.response.disputed', { when: tashkentDateTime(open.createdAt) })}</span>;
    if (act.acceptedAt) return <span className={styles.response}>{t('wp.acts.response.accepted', { when: tashkentDateTime(act.acceptedAt) })}</span>;
    const answered = lastDispute(act);
    if (answered?.answeredAt) return <span className={styles.response}>{t('wp.acts.response.answered', { when: tashkentDateTime(answered.answeredAt) })}</span>;
    return <span className={styles.response}>{t('wp.acts.response.none')}</span>;
  };

  const head = (
    <div className={styles.head}>
      <div className={styles.headTitle}>
        <h2 id="wp-acts-title">{t('wp.acts.title')}</h2>
        <span>{t('wp.acts.sub')}</span>
      </div>
    </div>
  );

  if (settlements.isError && !settlements.data) {
    return (
      <section className={cabinet.card} aria-labelledby="wp-acts-title" data-testid="payments-acts">
        {head}
        <LoadError error={settlements.error} onRetry={() => void settlements.refetch()} heading={t('wp.acts.error')} body={t('wp.mov.errorText')} />
      </section>
    );
  }

  if (!settlements.isPending && items.length === 0) {
    return (
      <section className={cabinet.card} aria-labelledby="wp-acts-title" data-testid="payments-acts">
        {head}
        <div className={styles.empty}>
          <span className={styles.emptyIcon} aria-hidden><FileText /></span>
          <h3>{t('wp.acts.empty')}</h3>
          <p>{t('wp.acts.emptyText', { date: dayLabel(nextSettlementDay()) })}</p>
        </div>
      </section>
    );
  }

  const phoneList = (
    <div className={styles.phoneCard}>
      <ul className={styles.phoneList} data-testid="acts-list">
        {settlements.isPending ? (
          <li className={styles.loadingRow}><span className={styles.spinner} aria-hidden />{t('wp.mov.loading')}</li>
        ) : items.map((settlement, index) => {
          const act = actOf(index);
          return (
            <li key={settlement.id}>
              <Link to={settlementPath(settlement.id)} className={styles.phoneItem} data-testid={`act-row-${settlement.id}`}>
                <span className={styles.phoneTop}><span className={styles.phoneDay}>{settlement.number}</span><ActBadge view={actView(settlement, act)} /></span>
                <span className={styles.phoneName}>{periodLabel(settlement.periodStart, settlement.periodEnd)}</span>
                <span className={styles.phoneBottom}><span>{response(settlement, act)}</span><span>{sum(payoutOf(settlement))}</span></span>
              </Link>
            </li>
          );
        })}
      </ul>
      {settlements.isPending ? null : <div className={styles.phoneFoot}><span>{t('wp.acts.footer', { count: items.length })}</span></div>}
    </div>
  );

  const table = (
    <div className={cabinet.tableWrap}>
      <table className={`${cabinet.table} ${styles.table}`} aria-busy={settlements.isPending || undefined} data-testid="acts-table">
        <caption className={cabinet.visuallyHidden}>{t('wp.acts.caption')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('wp.acts.col.act')}</th>
            <th scope="col" data-wide>{t('wp.acts.col.period')}</th>
            <th scope="col">{t('wp.acts.col.state')}</th>
            <th scope="col" data-end data-wide>{t('wp.acts.col.counted')}</th>
            <th scope="col" data-end data-wide>{t('wp.acts.col.debt')}</th>
            <th scope="col" data-end>{t('wp.acts.col.payout')}</th>
            <th scope="col">{t('wp.acts.col.response')}</th>
          </tr>
        </thead>
        <tbody>
          {settlements.isPending ? (
            <>
              <tr><td colSpan={COLUMNS}><span className={styles.loadingRow}><span className={styles.spinner} aria-hidden />{t('wp.mov.loading')}</span></td></tr>
              {[0, 1].map((index) => <tr key={index}>{[...Array(COLUMNS).keys()].map((cell) => <td key={cell}><span className={styles.bone} data-size="line" /></td>)}</tr>)}
            </>
          ) : items.map((settlement, index) => {
            const act = actOf(index);
            return (
              <tr key={settlement.id} className={cabinet.clickRow} onClick={() => void navigate(settlementPath(settlement.id))} data-testid={`act-row-${settlement.id}`}>
                <td>
                  <span className={styles.stack}>
                    <Link to={settlementPath(settlement.id)} className={styles.dayLink} onClick={(event) => event.stopPropagation()}>{settlement.number}</Link>
                    <span className={`${styles.sub} ${styles.compactOnly}`}>{periodLabel(settlement.periodStart, settlement.periodEnd)}</span>
                  </span>
                </td>
                <td data-wide>{periodLabel(settlement.periodStart, settlement.periodEnd)}</td>
                <td><ActBadge view={actView(settlement, act)} /></td>
                <td data-end data-wide>{sum(settlement.totalAmount)}</td>
                <td data-end data-wide>{settlement.debtDeducted ? t('wp.sum', { amount: signedMoney(-settlement.debtDeducted) }) : t('wp.dash')}</td>
                <td data-end><span className={styles.strong}>{sum(payoutOf(settlement))}</span></td>
                <td>{response(settlement, act)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  return (
    <section className={`${cabinet.card} ${styles.listCard}`} aria-labelledby="wp-acts-title" data-testid="payments-acts">
      {head}
      {phone ? phoneList : table}
      {!phone && !settlements.isPending ? <div className={styles.foot}><span>{t('wp.acts.footer', { count: items.length })}</span></div> : null}
      <p className={styles.note}>{t('wp.acts.note')}</p>
    </section>
  );
}
