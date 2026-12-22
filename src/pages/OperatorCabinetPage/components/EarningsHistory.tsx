import { useState } from 'react';
import { useOperatorMovementsQuery, useOperatorWithdrawalsQuery } from '../../../features/operatorMarket/api/operatorMarketQueries';
import type { OperatorMovement, OperatorWithdrawal } from '../../../features/operatorMarket/model/operatorMarketTypes';
import { dayTimeOf, money, signedMoney } from '../../../features/sellerFinance/lib/financeFormat';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { Pager } from '../../../shared/ui/Pager/Pager';
import { MovementBadge, StageBadge } from '../../AffiliateBalancePage/components/financeParts';
import bal from '../../AffiliateBalancePage/AffiliateBalancePage.module.css';
import styles from '../OperatorCabinetPage.module.css';
import { MissingBlock } from './MissingBlock';

export type EarningsTab = 'movements' | 'withdrawals';
const PAGE_SIZE = 10;

/**
 * «Tarix» (sotuvchi-balans tarixi kabi): «Haq yozuvlari» — har yetkazilgan buyurtma haqi, teskari yozuvlar va
 * yechishlar; «Pul yechish so‘rovlari» — holati bilan. Server bermasa — tab ichida halol izoh.
 */
export function EarningsHistory({ tab, onTab }: { tab: EarningsTab; onTab: (tab: EarningsTab) => void }) {
  const { t } = useTranslation();
  const [movementsPage, setMovementsPage] = useState(1);
  const [withdrawalsPage, setWithdrawalsPage] = useState(1);
  const movements = useOperatorMovementsQuery(movementsPage, PAGE_SIZE);
  const withdrawals = useOperatorWithdrawalsQuery(withdrawalsPage, PAGE_SIZE);
  const count = (value: number | undefined | null) => (value === undefined || value === null ? '—' : String(value));
  const tabs: { key: EarningsTab; label: string; count: string }[] = [
    { key: 'movements', label: t('omk.hist.movements'), count: count(movements.data?.total) },
    { key: 'withdrawals', label: t('omk.hist.withdrawals'), count: count(withdrawals.data?.total) },
  ];
  const query = tab === 'movements' ? movements : withdrawals;

  let body;
  if (query.isError && !query.data) {
    body = <LoadError variant="row" title={t('omk.hist.loadError')} error={query.error} onRetry={() => void query.refetch()} />;
  } else if (query.data === undefined) {
    body = <span className={bal.skeleton} data-size="main" aria-label={t('omk.loading')} />;
  } else if (query.data === null) {
    body = <MissingBlock title={t('omk.hist.missingTitle')} text={t('omk.hist.missingText')} testId={`history-missing-${tab}`} />;
  } else if (tab === 'movements' && movements.data) {
    body = movements.data.items.length ? (
      <>
        <MovementRows items={movements.data.items} />
        <Pager page={movementsPage} pageSize={PAGE_SIZE} total={movements.data.total} onPage={setMovementsPage} totalLabel={t('omk.hist.total', { total: movements.data.total })} compact />
      </>
    ) : <p className={styles.empty}>{t('omk.hist.movementsEmpty')}</p>;
  } else if (withdrawals.data) {
    body = withdrawals.data.items.length ? (
      <>
        <WithdrawalRows items={withdrawals.data.items} />
        <Pager page={withdrawalsPage} pageSize={PAGE_SIZE} total={withdrawals.data.total} onPage={setWithdrawalsPage} totalLabel={t('omk.hist.total', { total: withdrawals.data.total })} compact />
      </>
    ) : <p className={styles.empty}>{t('omk.hist.withdrawalsEmpty')}</p>;
  }

  return (
    <section id="tarix" className={`${bal.card} ${bal.history}`} aria-labelledby="omk-history" tabIndex={-1} data-testid="history">
      <div className={bal.cardHead}>
        <h2 id="omk-history" className={bal.h2}>{t('omk.hist.title')}</h2>
        <span className={bal.lead}>{tab === 'movements' ? t('omk.hist.leadMovements') : t('omk.hist.leadWithdrawals')}</span>
      </div>
      <div className={bal.historyBar}>
        <div className={bal.tabs} role="tablist" aria-label={t('omk.hist.title')}>
          {tabs.map((item) => (
            <button key={item.key} type="button" role="tab" id={`omk-tab-${item.key}`} aria-selected={tab === item.key} aria-controls="omk-tabpanel" className={bal.pill} onClick={() => onTab(item.key)}>
              {item.label}
              <span className={bal.pillCount}>{item.count}</span>
            </button>
          ))}
        </div>
      </div>
      <div id="omk-tabpanel" role="tabpanel" aria-labelledby={`omk-tab-${tab}`} className={bal.tabPanel}>{body}</div>
    </section>
  );
}

function MovementRows({ items }: { items: readonly OperatorMovement[] }) {
  const { t } = useTranslation();
  return (
    <ul className={styles.rows} aria-label={t('omk.hist.movements')} data-testid="movement-rows">
      <li className={`${styles.row} ${styles.rowHead}`} aria-hidden>
        <span>{t('omk.hist.colDate')}</span><span>{t('omk.hist.colWhat')}</span><span>{t('omk.hist.colState')}</span><span className={styles.rowSum}>{t('omk.hist.colAmount')}</span>
      </li>
      {items.map((item) => (
        <li key={item.id} className={styles.row}>
          <span className={styles.rowWhen}>{dayTimeOf(item.at)}</span>
          <span className={styles.rowMain}>
            <span>{t(`omk.kind.${item.kind}`)}{item.orderNumber ? ` · ${item.orderNumber}` : ''}</span>
            {item.productName ? <span>{item.productName}</span> : null}
          </span>
          <span className={styles.rowState}><MovementBadge state={item.state} /></span>
          <span className={styles.rowSum} data-negative={item.amount < 0 || undefined}>{t('omk.money', { amount: signedMoney(item.amount) })}</span>
        </li>
      ))}
    </ul>
  );
}

function WithdrawalRows({ items }: { items: readonly OperatorWithdrawal[] }) {
  const { t } = useTranslation();
  return (
    <ul className={styles.rows} aria-label={t('omk.hist.withdrawals')} data-testid="withdrawal-rows">
      <li className={`${styles.row} ${styles.rowHead}`} aria-hidden>
        <span>{t('omk.hist.colDate')}</span><span>{t('omk.hist.colAccount')}</span><span>{t('omk.hist.colState')}</span><span className={styles.rowSum}>{t('omk.hist.colAmount')}</span>
      </li>
      {items.map((item) => (
        <li key={item.id} className={styles.row}>
          <span className={styles.rowWhen}>{dayTimeOf(item.createdAt)}</span>
          <span className={styles.rowMain}>
            <span>{item.accountLast4 ? `···· ${item.accountLast4}` : '—'}</span>
            {item.status === 'REJECTED' && item.rejectReason ? <span>{item.rejectReason}</span> : item.status === 'FAILED' && item.failReason ? <span>{item.failReason}</span> : null}
          </span>
          <span className={styles.rowState}><StageBadge withdrawal={item} /></span>
          <span className={styles.rowSum}>{t('omk.money', { amount: money(item.amount) })}</span>
        </li>
      ))}
    </ul>
  );
}
