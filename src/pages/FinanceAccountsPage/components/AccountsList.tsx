import { ArrowDown, ArrowUp, ChevronRight, Search } from 'lucide-react';
import type { Withdrawal } from '../../../features/financeWithdrawals/model/withdrawalTypes';
import { money } from '../../../features/financeAccounts/lib/ledgerView';
import { Pairs, SkeletonRows } from '../../../features/financeAccounts/ui/parts';
import { accountStyles as styles } from '../../../features/financeAccounts/ui/helpers';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { Pager } from '../../../shared/ui/Pager/Pager';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import { ACCOUNTS_PAGE, GROUPS, type AccountListRow, type AccountsListData, type EntriesFilter, type ListState } from '../model/accountsList';

const FILTERS: readonly EntriesFilter[] = ['WITH', 'WITHOUT'];

interface AccountsListProps {
  state: ListState;
  data: AccountsListData | null;
  status: { isPending: boolean; isFetching: boolean; isError: boolean; error: unknown; refetch: () => void };
  /** Sotuvchining oxirgi pul yechish so'rovi (FE-20): `undefined` — yuklanmoqda, `null` — so'rov yo'q. */
  withdrawals: ReadonlyMap<string, Withdrawal | null | undefined>;
  selectedKey: string | null;
  phone: boolean;
  showSkeleton: boolean;
  onSearch: (value: string) => void;
  onState: (patch: Partial<ListState>) => void;
  onSelect: (row: AccountListRow) => void;
  /** Telefon: «Yana 9 ta hisob» (sahifalash o'rniga). */
  onMore?: () => void;
}

/** «Pul yechish» ustuni: oxirgi so'rov holati (FE-20) — ikkinchi tasdiq kutilayotgani alohida. */
export function WithdrawalCell({ last }: { last: Withdrawal | null | undefined }) {
  const { t } = useTranslation();
  if (last === undefined) return <span className={styles.muted}>…</span>;
  if (!last) return <span className={styles.muted}>{t('fac.list.noRequest')}</span>;
  if (last.status === 'REQUESTED' && last.approvals.length > 0 && last.approvals.length < last.requiredApprovals) return <StatusBadge family="payout" code="SECOND_APPROVAL" />;
  return <StatusBadge family="payout" code={last.status === 'PAYING' ? 'PROCESSING' : last.status} />;
}

/**
 * «Hisoblar» ro'yxati: guruh (sotuvchilar, optovik, platforma hisoblari), «Yozuvi bor / yo‘q», qidiruv, «Mavjud»
 * bo'yicha tartib, jami va sahifalash. Qator bosilsa — o'ngdagi hisob kartasi (telefonda — to'liq sahifa). Egalar
 * ro'yxati bitta sahifaga sig'masa — tartib server bo'yicha (balans kamayishi), qidiruv faqat ID, «Yozuvi yo‘q» yo'q.
 */
export function AccountsList({ state, data, status, withdrawals, selectedKey, phone, showSkeleton, onSearch, onState, onSelect, onMore }: AccountsListProps) {
  const { t } = useTranslation();
  const sellers = state.group === 'SELLERS';
  const owners = state.group !== 'PLATFORM';
  const complete = data?.complete ?? true;
  const firstCol = sellers ? t('fac.col.seller') : state.group === 'WHOLESALERS' ? t('fac.col.wholesaler') : t('fac.col.account');
  const name = (row: AccountListRow) => (row.ref.type === 'AFFILIATE' ? shortPersonName(row.name) : row.name);
  const withoutUnknown = owners && data !== null && data.counts.WITHOUT === null;

  const groupTabs = (
    <div className={`${styles.tabs} ${styles.groupTabs}`} role="tablist" aria-label={t('fac.list.groups')}>
      {GROUPS.map((group) => (
        <button key={group} type="button" role="tab" aria-selected={state.group === group} className={styles.pill} onClick={() => onState({ group, page: 1 })}>
          {t(`fac.group.${group}`)}
          {data ? <span className={styles.count}>{data.counts[group]}</span> : null}
        </button>
      ))}
    </div>
  );
  const filterChips = (
    <div className={styles.tabs}>
      {FILTERS.map((filter) => {
        const unknown = filter === 'WITHOUT' && withoutUnknown;
        const count = data ? data.counts[filter] : null;
        return (
          <button
            key={filter}
            type="button"
            aria-pressed={state.entries === filter}
            className={styles.pill}
            disabled={unknown}
            title={unknown ? t('fac.list.withoutUnknown') : undefined}
            onClick={() => onState({ entries: state.entries === filter ? undefined : filter, page: 1 })}
            data-testid={`fac-filter-${filter}`}
          >
            {t(`fac.filter.${filter}`)}
            {count !== null && count !== undefined ? <span className={styles.count}>{count}</span> : null}
          </button>
        );
      })}
    </div>
  );
  const searchLabel = !complete ? t('fac.list.searchId') : sellers ? t('fac.list.searchLabel') : t('fac.list.searchAccount');
  const searchBox = (
    <label className={styles.search}>
      <Search aria-hidden />
      <span className={styles.visuallyHidden}>{searchLabel}</span>
      <input
        type="search"
        value={state.search}
        maxLength={64}
        placeholder={!complete ? t('fac.list.searchIdPlaceholder') : sellers ? t('fac.list.searchPlaceholder') : t('fac.list.searchAccountPlaceholder')}
        onChange={(event) => onSearch(event.target.value)}
        data-testid="fac-search"
      />
    </label>
  );

  let body;
  if (status.isError && !data) {
    body = <LoadError variant="row" title={t('fac.error.title')} error={status.error} onRetry={status.refetch} />;
  } else if (!data) {
    body = showSkeleton ? <SkeletonRows rows={6} label={t('fac.loading.accounts')} /> : null;
  } else if (!data.rows.length) {
    body = <p className={styles.note} role="status">{state.search.trim() ? t('fac.list.nothingFound') : t('fac.list.empty')}</p>;
  } else if (phone) {
    body = (
      <>
        <ul className={styles.mobileList} data-testid="fac-accounts">
          {data.rows.map((row) => (
            <li key={row.key}>
              <button type="button" className={styles.mobileItem} onClick={() => onSelect(row)} data-testid="fac-account-row" data-account={row.key}>
                <span className={styles.mobileItemHead}>
                  <strong>{name(row)}</strong>
                  <span>{sellers ? <WithdrawalCell last={withdrawals.get(row.ref.ownerId ?? '')} /> : null}<span className={styles.chev}><ChevronRight aria-hidden /></span></span>
                </span>
                <Pairs items={[
                  { label: t('fac.view.AVAILABLE'), value: money(row.account.available), tone: row.account.available < 0 ? 'danger' : undefined },
                  { label: t('fac.view.HOLD'), value: money(row.account.hold) },
                ]} />
              </button>
            </li>
          ))}
        </ul>
        <div className={styles.mobileTotal} data-testid="fac-accounts-total">
          <strong>{t('fac.list.total', { count: data.total })}</strong>
          <Pairs items={[
            { label: t('fac.view.AVAILABLE'), value: money(data.totals.available), tone: data.totals.available < 0 ? 'danger' : undefined },
            { label: t('fac.view.HOLD'), value: money(data.totals.hold) },
          ]} />
        </div>
      </>
    );
  } else {
    body = (
      <div className={styles.scroll}>
        <table className={styles.table} data-testid="fac-accounts">
          <caption className={styles.visuallyHidden}>{t(`fac.list.caption.${state.group}`)}</caption>
          <thead>
            <tr>
              <th scope="col">{firstCol}</th>
              <th scope="col" data-align="right">{t('fac.view.HOLD')}</th>
              <th scope="col" data-align="right" aria-sort={complete ? (state.sortDesc ? 'descending' : 'ascending') : undefined}>
                <button
                  type="button"
                  className={styles.sortButton}
                  disabled={!complete}
                  title={complete ? undefined : t('fac.list.sortServer')}
                  onClick={() => onState({ sortDesc: !state.sortDesc, page: 1 })}
                >
                  {t('fac.view.AVAILABLE')}
                  {complete ? state.sortDesc ? <ArrowDown aria-hidden /> : <ArrowUp aria-hidden /> : null}
                </button>
              </th>
              {sellers ? <th scope="col">{t('fac.col.withdrawal')}</th> : null}
              <th scope="col" style={{ width: 48 }}><span className={styles.visuallyHidden}>{t('fac.list.open')}</span></th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((row) => (
              <tr
                key={row.key}
                data-clickable
                data-selected={row.key === selectedKey}
                data-testid="fac-account-row"
                data-account={row.key}
                onClick={() => onSelect(row)}
              >
                <td><strong className={styles.cellMain}>{name(row)}</strong></td>
                <td data-align="right">{money(row.account.hold)}</td>
                <td data-align="right" data-strong><span className={row.account.available < 0 ? styles.negative : undefined}>{money(row.account.available)}</span></td>
                {sellers ? <td><WithdrawalCell last={withdrawals.get(row.ref.ownerId ?? '')} /></td> : null}
                <td data-align="right">
                  <button
                    type="button"
                    className={styles.chev}
                    style={{ border: 0, background: 'transparent', padding: 0, cursor: 'pointer' }}
                    aria-label={t('fac.list.openAccount', { name: name(row) })}
                    onClick={(event) => { event.stopPropagation(); onSelect(row); }}
                  >
                    <ChevronRight aria-hidden />
                  </button>
                </td>
              </tr>
            ))}
            <tr data-total="plain" data-testid="fac-accounts-total">
              <td><strong>{t('fac.list.total', { count: data.total })}</strong></td>
              <td data-align="right"><strong>{money(data.totals.hold)}</strong></td>
              <td data-align="right"><strong className={data.totals.available < 0 ? styles.negative : undefined}>{money(data.totals.available)}</strong></td>
              {sellers ? <td /> : null}
              <td />
            </tr>
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <section className={styles.card} aria-labelledby="fac-list-h" data-testid="fac-accounts-card">
      <div className={styles.cardHead}>
        <div className={styles.cardTitle}>
          <h2 id="fac-list-h">{t('fac.list.title')}</h2>
          <span>{phone ? t('fac.list.subPhone') : t('fac.list.sub')}</span>
        </div>
        {phone ? null : <div className={styles.cardHeadEnd}>{searchBox}</div>}
      </div>
      {groupTabs}
      <div className={styles.filters}>
        {filterChips}
        {phone ? <div className={styles.filtersEnd}>{searchBox}</div> : null}
      </div>
      {body}
      {phone && data && data.total > data.rows.length ? (
        <div className={styles.more}>
          {onMore ? (
            <button type="button" className={styles.button} onClick={onMore} disabled={status.isFetching} data-testid="fac-accounts-more">
              {t('fac.list.more', { count: Math.min(ACCOUNTS_PAGE, data.total - data.rows.length) })}
            </button>
          ) : null}
          <p className={styles.note}>{t('fac.list.shown', { shown: data.rows.length, total: data.total })}</p>
        </div>
      ) : null}
      {!phone && data && data.total > ACCOUNTS_PAGE ? (
        <Pager page={state.page} pageSize={ACCOUNTS_PAGE} total={data.total} onPage={(page) => onState({ page })} totalLabel={t('fac.list.pagerTotal', { total: data.total })} />
      ) : null}
      {withoutUnknown ? <p className={styles.note} data-testid="fac-list-without-note">{t('fac.list.withoutNote')}</p> : null}
      {data && !complete ? <p className={styles.note} data-testid="fac-list-server-note">{t('fac.list.serverNote', { count: data.counts[state.group] })}</p> : null}
      {sellers ? <p className={styles.note}>{t('fac.list.note')}</p> : null}
    </section>
  );
}
