import { CalendarDays, ChevronDown, ChevronRight, ListFilter, PlugZap, ReceiptText } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAffiliateStreamsQuery } from '../../../features/affiliate/api/affiliateApi';
import { clockOf, dayOf, dayTimeOf, money, signedMoney } from '../../../features/sellerFinance/lib/financeFormat';
import type { BalanceMovement, MovementStateFilter } from '../../../features/sellerFinance/model/sellerFinanceTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { CodeBadge } from '../../../shared/ui/Badge/Badge';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { Pager } from '../../../shared/ui/Pager/Pager';
import { PillSelect } from '../../../shared/ui/PillSelect/PillSelect';
import styles from '../AffiliateBalancePage.module.css';
import { MovementBadge } from './financeParts';
import { filterCount, MOVEMENTS_PAGE_SIZE, PERIODS, STATE_FILTERS, useMovementsQuery, type MovementFilterState, type Period } from '../lib/movementFilters';
import { movementSub, movementTitle } from '../lib/balanceText';
import { MovementDetailDialog } from './MovementDetailDialog';

/** Filtrlar: desktop va planshetda — 3 pill; telefonda — «Filtrlar» tugmasi va varaq (R4), natija soni asosiy tugmada. */
export function MovementFiltersBar({ state, phone, total }: { state: MovementFilterState; phone: boolean; total: number }) {
  const { t } = useTranslation();
  const [sheet, setSheet] = useState(false);
  const streams = useAffiliateStreamsQuery();
  const { filters, change, clear } = state;
  const filtered = filterCount(filters) > 0;
  const stateOptions = useMemo(() => [{ value: '', label: t('sfin.filter.all') }, ...STATE_FILTERS.map((value) => ({ value, label: t(`sfin.mstate.${value}`) }))], [t]);
  const streamOptions = useMemo(
    () => [{ value: '', label: t('sfin.filter.all') }, ...(streams.data?.items ?? []).map((stream) => ({ value: stream.code, label: stream.code }))],
    [streams.data, t],
  );
  const periodOptions = useMemo(
    () => PERIODS.map((period) => ({ value: period, label: period === 'all' ? t('sfin.filter.allTime') : t(`sfin.filter.${period}`) })),
    [t],
  );
  const pills = (block: boolean) => (
    <>
      <PillSelect label={t('sfin.filter.state')} value={filters.state} options={stateOptions} onChange={(value) => change({ state: value as MovementStateFilter | '' })} className={block ? styles.pillBlock : undefined} />
      <PillSelect label={t('sfin.filter.stream')} value={filters.stream} options={streamOptions} onChange={(value) => change({ stream: value })} className={block ? styles.pillBlock : undefined} />
      <PillSelect label={t('sfin.filter.period')} icon={CalendarDays} value={filters.period} options={periodOptions} onChange={(value) => change({ period: value as Period })} className={block ? styles.pillBlock : undefined} />
    </>
  );
  if (!phone) return <div className={styles.filters}>{pills(false)}</div>;
  return (
    <div className={styles.phoneFilterRow}>
      <button type="button" className={styles.filterButton} onClick={() => setSheet(true)} aria-haspopup="dialog" data-active={filtered || undefined}>
        <ListFilter aria-hidden />
        {t('sfin.filter.button')}
        {filtered ? <span className={styles.filterCount}>{filterCount(filters)}</span> : null}
      </button>
      <span className={styles.count}>{t('sfin.history.total', { count: total })}</span>
      <Dialog
        open={sheet}
        title={t('sfin.filter.button')}
        description={t('sfin.tab.movements')}
        icon={<ListFilter />}
        tone="neutral"
        onClose={() => setSheet(false)}
        testId="movement-filters"
        footer={(
          <>
            <DialogCancel onClick={clear} disabled={!filtered}>{t('sfin.filter.clear')}</DialogCancel>
            <DialogPrimary onClick={() => setSheet(false)} shortcut={false}>{t('sfin.filter.show', { count: total })}</DialogPrimary>
          </>
        )}
      >
        <div className={styles.sheetFilters}>{pills(true)}</div>
      </Dialog>
    </div>
  );
}

/**
 * «Balans harakatlari» tabi (sotuvchi-balans «Tarix»): har yozuv buyurtma raqamiga bog'langan — haq, teskari yozuv,
 * pul yechish. Backendda hali yo'q (taklif §2): 404 — «hali ulanmagan», balans va so'rovlar ishlaydi.
 */
export function MovementsTab({ state, phone, available, delivered, confirmed, onOpenWithdrawal }: {
  state: MovementFilterState;
  phone: boolean;
  available: number | null;
  delivered: number;
  confirmed: number;
  onOpenWithdrawal: (withdrawalId: string) => void;
}) {
  const { t } = useTranslation();
  const [openId, setOpenId] = useState<string | null>(null);
  const query = useMovementsQuery(state, phone);
  const { filters, clear, page, setPage, setPhoneLimit } = state;
  const data = query.data;
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const filtered = filterCount(filters) > 0;
  const opened = items.find((item) => item.id === openId) ?? null;

  // 404 — taklif endpoint hali yo'q: tab o'rnida izoh, qolgan sahifa ishlaydi.
  if (data === null) {
    return (
      <div className={styles.emptyState} data-testid="movements-unavailable">
        <span className={styles.emptyIcon} aria-hidden><PlugZap /></span>
        <div className={styles.emptyText}>
          <p className={styles.emptyTitle}>{t('sfin.movements.unavailableTitle')}</p>
          <p>{t('sfin.movements.unavailableText')}</p>
        </div>
      </div>
    );
  }

  let body;
  if (query.isError && !data) {
    body = <LoadError variant="row" title={t('sfin.movements.error')} note={t('sfin.movements.errorText')} error={query.error} onRetry={() => void query.refetch()} />;
  } else if (data && total === 0) {
    body = filtered ? (
      <div className={styles.emptyState}>
        <span className={styles.emptyIcon} aria-hidden><ListFilter /></span>
        <div className={styles.emptyText}>
          <p className={styles.emptyTitle}>{t('sfin.empty.filtered')}</p>
          <p>{t('sfin.empty.filteredText')}</p>
        </div>
        <button type="button" className={styles.btnSecondary} onClick={clear}>{t('sfin.filter.clear')}</button>
      </div>
    ) : (
      <div className={styles.emptyState} data-testid="movements-empty">
        <span className={styles.emptyIcon} aria-hidden><ReceiptText /></span>
        <div className={styles.emptyText}>
          <p className={styles.emptyTitle}>{delivered === 0 && confirmed > 0 ? t('sfin.empty.zeroTitle') : t('sfin.empty.noneTitle')}</p>
          <p>{delivered === 0 && confirmed > 0 ? t('sfin.empty.zeroText', { count: confirmed }) : t('sfin.empty.noneText')}</p>
        </div>
        {delivered === 0 && confirmed > 0
          ? <Link to="/affiliate/leads" className={styles.btnSecondary}>{t('sfin.empty.zeroLeads')}</Link>
          : <Link to="/affiliate/pages" className={styles.btnSecondary}>{t('sfin.empty.nonePages')}</Link>}
      </div>
    );
  } else if (phone) {
    const more = Math.min(MOVEMENTS_PAGE_SIZE, total - items.length);
    body = (
      <>
        <ul className={styles.cardList} aria-label={t('sfin.tab.movements')} aria-busy={!data || undefined} data-testid="movements-list">
          {!data ? [0, 1, 2].map((key) => <li key={key} className={styles.skeletonCard}><span className={styles.skeleton} /><span className={styles.skeleton} /><span className={styles.skeleton} /></li>) : items.map((item) => (
            <li key={item.id}>
              <button type="button" className={styles.mobileCard} onClick={() => setOpenId(item.id)} data-testid="movement-row">
                <span className={styles.mobileTop}><strong className={styles.mobileTitle}>{movementTitle(item, t)}</strong><MovementBadge state={item.state} /></span>
                <span className={styles.mobileProduct}>{movementSub(item, t)}</span>
                <span className={styles.mobileBottom}>
                  <span>{[item.streamCode, dayTimeOf(item.at)].filter(Boolean).join(' · ')}</span>
                  <span className={styles.mobileAmount}>
                    <strong data-negative={item.amount < 0 || undefined}>{t('sfin.money', { amount: signedMoney(item.amount) })}</strong>
                    {item.kind === 'FEE' && item.markup && item.baseFee !== null ? <small>{t('sfin.entry.markup', { base: money(item.baseFee), markup: money(item.markup) })}</small> : null}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {data ? (
          <div className={styles.moreFoot}>
            {more > 0 ? <button type="button" className={styles.btnSecondaryBlock} onClick={() => setPhoneLimit((value) => value + MOVEMENTS_PAGE_SIZE)} disabled={query.isFetching}><ChevronDown aria-hidden />{t('sfin.more', { count: more })}</button> : null}
            <p className={styles.count} role="status">{t('sfin.shown', { shown: items.length, total })}</p>
          </div>
        ) : null}
      </>
    );
  } else {
    body = (
      <>
        <div className={styles.tableWrap}>
          <table className={`${styles.table} ${styles.movementsTable}`} aria-busy={!data || undefined} data-testid="movements-table">
            <caption className={styles.srOnly}>{t('sfin.tab.movements')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('sfin.col.date')}</th>
                <th scope="col">{t('sfin.col.entry')}</th>
                <th scope="col" data-wide>{t('sfin.col.stream')}</th>
                <th scope="col" data-num>{t('sfin.col.amount')}</th>
                <th scope="col">{t('sfin.col.state')}</th>
                <th scope="col" data-wide>{t('sfin.col.released')}</th>
                <th scope="col" className={styles.chevCol}><span className={styles.srOnly}>{t('sfin.col.detail')}</span></th>
              </tr>
            </thead>
            <tbody>
              {!data ? [0, 1, 2, 3].map((key) => (
                <tr key={key} aria-hidden>{Array.from({ length: 7 }, (_, cell) => <td key={cell} data-wide={cell === 2 || cell === 5 ? true : undefined}><span className={styles.skeleton} /></td>)}</tr>
              )) : items.map((item) => <MovementRow key={item.id} item={item} onOpen={() => setOpenId(item.id)} />)}
            </tbody>
          </table>
        </div>
        {data && total > MOVEMENTS_PAGE_SIZE ? (
          <Pager page={page} pageSize={MOVEMENTS_PAGE_SIZE} total={total} onPage={setPage} totalLabel={t('sfin.history.totalLabel', { total })} />
        ) : data ? <span className={styles.count}>{t('sfin.history.total', { count: total })}</span> : null}
      </>
    );
  }

  return (
    <>
      {body}
      {opened ? (
        <MovementDetailDialog
          movement={opened}
          available={available}
          onClose={() => setOpenId(null)}
          onOpenWithdrawal={opened.withdrawalId ? () => { const id = opened.withdrawalId; setOpenId(null); if (id) onOpenWithdrawal(id); } : undefined}
        />
      ) : null}
    </>
  );
}

/** Jadval qatori: sana, yozuv (L-raqam · mahsulot), sahifa, summa (ustama bilan), holat, Elchi o'tkazgan kun. */
function MovementRow({ item, onOpen }: { item: BalanceMovement; onOpen: () => void }) {
  const { t } = useTranslation();
  const title = movementTitle(item, t);
  const label = t('sfin.movements.rowLabel', { entry: item.leadId ?? title });
  const released = item.kind === 'FEE' && item.state === 'HOLD'
    ? <span className={styles.muted}>{t('sfin.entry.waiting')}</span>
    : item.kind === 'FEE' && item.releasedAt ? dayOf(item.releasedAt) : '—';
  const stateSub = item.kind === 'FEE' && item.state === 'HOLD' ? t('sfin.state.holdSub')
    : item.kind === 'FEE' && item.state === 'AVAILABLE' && item.releasedAt ? t('sfin.state.releasedSub', { date: dayOf(item.releasedAt) }) : null;
  return (
    <tr className={styles.clickRow} onClick={onOpen} data-testid="movement-row" data-kind={item.kind}>
      <td><span className={styles.cellStack}><strong>{dayOf(item.at)}</strong><span>{clockOf(item.at)}</span></span></td>
      <td><span className={styles.cellStack}><strong>{title}</strong><span>{movementSub(item, t)}</span></span></td>
      <td data-wide>{item.streamCode ? <CodeBadge>{item.streamCode}</CodeBadge> : '—'}</td>
      <td data-num>
        <span className={styles.cellStack} data-end>
          <strong data-negative={item.amount < 0 || undefined}>{t('sfin.money', { amount: signedMoney(item.amount) })}</strong>
          {item.kind === 'FEE' && item.markup && item.baseFee !== null ? <span className={styles.markupSub}>{t('sfin.entry.markup', { base: money(item.baseFee), markup: money(item.markup) })}</span> : null}
        </span>
      </td>
      <td className={styles.stateCell}>
        <span className={styles.stateStack}>
          <MovementBadge state={item.state} />
          {stateSub ? <span className={`${styles.stateSub} ${styles.tabletOnly}`}>{stateSub}</span> : null}
        </span>
      </td>
      <td data-wide>{released}</td>
      <td className={styles.chevCol}>
        <button type="button" className={styles.chevButton} aria-label={label} title={label} onClick={(event) => { event.stopPropagation(); onOpen(); }}>
          <ChevronRight aria-hidden />
        </button>
      </td>
    </tr>
  );
}
