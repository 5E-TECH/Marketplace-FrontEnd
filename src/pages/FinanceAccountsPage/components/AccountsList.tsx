import type { UseQueryResult } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, ChevronRight, Search } from 'lucide-react';
import { money } from '../../../features/financeAccounts/lib/ledgerView';
import type { AccountGroup, AccountRow, AccountsPage, AccountsQuery, EntriesFilter, Served } from '../../../features/financeAccounts/model/accountTypes';
import { NotServed, Pairs, SkeletonRows } from '../../../features/financeAccounts/ui/parts';
import { isMissing, accountStyles as styles, useAccountName } from '../../../features/financeAccounts/ui/helpers';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { Pager } from '../../../shared/ui/Pager/Pager';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';

/** Dizayn: «1–9 / 32 ta hisob», 4 sahifa — sahifada 9 ta hisob. */
export const ACCOUNTS_PAGE = 9;
const GROUPS: readonly AccountGroup[] = ['SELLERS', 'WHOLESALERS', 'PLATFORM'];
const FILTERS: readonly EntriesFilter[] = ['WITH', 'WITHOUT'];

interface AccountsListProps {
  query: AccountsQuery;
  result: UseQueryResult<Served<AccountsPage>>;
  search: string;
  selectedId: string | null;
  phone: boolean;
  showSkeleton: boolean;
  onSearch: (value: string) => void;
  onQuery: (patch: Partial<AccountsQuery>) => void;
  onSelect: (row: AccountRow) => void;
  /** Telefon: «Yana 9 ta hisob» (sahifalash o'rniga). */
  onMore?: () => void;
}

/** «Pul yechish» ustuni: oxirgi so'rov holati (FE-20) — ikkinchi tasdiq kutilayotgani alohida. */
export function WithdrawalCell({ row }: { row: AccountRow }) {
  const { t } = useTranslation();
  if (row.entries === 0) return <span className={styles.muted}>{t('fac.list.noEntries')}</span>;
  const last = row.lastWithdrawal;
  if (!last) return <span className={styles.muted}>{t('fac.list.noRequest')}</span>;
  if (last.status === 'REQUESTED' && (last.approvals ?? 0) > 0 && (last.approvals ?? 0) < (last.requiredApprovals ?? 1)) return <StatusBadge family="payout" code="SECOND_APPROVAL" />;
  return <StatusBadge family="payout" code={last.status === 'PAYING' ? 'PROCESSING' : last.status} />;
}

/**
 * «Hisoblar» ro'yxati: guruh (sotuvchilar, optovik, platforma hisoblari), «Yozuvi bor / yo‘q», qidiruv, «Mavjud»
 * bo'yicha tartib, jami va sahifalash. Qator bosilsa — o'ngdagi hisob kartasi (telefonda — to'liq sahifa).
 */
export function AccountsList({ query, result, search, selectedId, phone, showSkeleton, onSearch, onQuery, onSelect, onMore }: AccountsListProps) {
  const { t } = useTranslation();
  const nameOf = useAccountName();
  const data = result.data && !isMissing(result.data) ? result.data : null;
  const sellers = query.group === 'SELLERS';
  const firstCol = sellers ? t('fac.col.seller') : query.group === 'WHOLESALERS' ? t('fac.col.wholesaler') : t('fac.col.account');
  const name = (row: AccountRow) => nameOf(row.type, row.ownerName, shortPersonName);

  const groupTabs = (
    <div className={`${styles.tabs} ${styles.groupTabs}`} role="tablist" aria-label={t('fac.list.groups')}>
      {GROUPS.map((group) => (
        <button key={group} type="button" role="tab" aria-selected={query.group === group} className={styles.pill} onClick={() => onQuery({ group, page: 1 })}>
          {t(`fac.group.${group}`)}
          {data ? <span className={styles.count}>{data.counts[group]}</span> : null}
        </button>
      ))}
    </div>
  );
  const filterChips = (
    <div className={styles.tabs}>
      {FILTERS.map((filter) => (
        <button
          key={filter}
          type="button"
          aria-pressed={query.entries === filter}
          className={styles.pill}
          onClick={() => onQuery({ entries: query.entries === filter ? undefined : filter, page: 1 })}
        >
          {t(`fac.filter.${filter}`)}
          {data ? <span className={styles.count}>{data.counts[filter]}</span> : null}
        </button>
      ))}
    </div>
  );
  const searchBox = (
    <label className={styles.search}>
      <Search aria-hidden />
      <span className={styles.visuallyHidden}>{sellers ? t('fac.list.searchLabel') : t('fac.list.searchAccount')}</span>
      <input type="search" value={search} maxLength={64} placeholder={sellers ? t('fac.list.searchPlaceholder') : t('fac.list.searchAccountPlaceholder')} onChange={(event) => onSearch(event.target.value)} />
    </label>
  );

  let body;
  if (result.isError && !result.data) {
    body = <LoadError variant="row" title={t('fac.error.title')} error={result.error} onRetry={() => void result.refetch()} />;
  } else if (isMissing(result.data)) {
    body = <NotServed text={t('fac.notServed.accounts')} testId="fac-accounts-missing" />;
  } else if (!data) {
    body = showSkeleton ? <SkeletonRows rows={6} label={t('fac.loading.accounts')} /> : null;
  } else if (!data.items.length) {
    body = <p className={styles.note} role="status">{search.trim() ? t('fac.list.nothingFound') : t('fac.list.empty')}</p>;
  } else if (phone) {
    body = (
      <>
        <ul className={styles.mobileList} data-testid="fac-accounts">
          {data.items.map((row) => (
            <li key={row.id}>
              <button type="button" className={styles.mobileItem} onClick={() => onSelect(row)} data-testid="fac-account-row" data-account={row.id}>
                <span className={styles.mobileItemHead}>
                  <strong>{name(row)}</strong>
                  <span>{sellers ? <WithdrawalCell row={row} /> : null}<span className={styles.chev}><ChevronRight aria-hidden /></span></span>
                </span>
                <Pairs items={[
                  { label: t('fac.view.AVAILABLE'), value: money(row.available), tone: row.available < 0 ? 'danger' : undefined },
                  { label: t('fac.view.HOLD'), value: money(row.hold) },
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
    const sortDesc = query.sort === '-available';
    body = (
      <div className={styles.scroll}>
        <table className={styles.table} data-testid="fac-accounts">
          <caption className={styles.visuallyHidden}>{t(`fac.list.caption.${query.group}`)}</caption>
          <thead>
            <tr>
              <th scope="col">{firstCol}</th>
              <th scope="col" data-align="right">{t('fac.view.HOLD')}</th>
              <th scope="col" data-align="right" aria-sort={sortDesc ? 'descending' : 'ascending'}>
                <button type="button" className={styles.sortButton} onClick={() => onQuery({ sort: sortDesc ? 'available' : '-available', page: 1 })}>
                  {t('fac.view.AVAILABLE')}
                  {sortDesc ? <ArrowDown aria-hidden /> : <ArrowUp aria-hidden />}
                </button>
              </th>
              {sellers ? <th scope="col">{t('fac.col.withdrawal')}</th> : null}
              <th scope="col" style={{ width: 48 }}><span className={styles.visuallyHidden}>{t('fac.list.open')}</span></th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((row) => (
              <tr
                key={row.id}
                data-clickable
                data-selected={row.id === selectedId}
                data-testid="fac-account-row"
                data-account={row.id}
                onClick={() => onSelect(row)}
              >
                <td><strong className={styles.cellMain}>{name(row)}</strong></td>
                <td data-align="right">{money(row.hold)}</td>
                <td data-align="right" data-strong><span className={row.available < 0 ? styles.negative : undefined}>{money(row.available)}</span></td>
                {sellers ? <td><WithdrawalCell row={row} /></td> : null}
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
      {phone && data && data.total > data.items.length ? (
        <div className={styles.more}>
          {onMore ? (
            <button type="button" className={styles.button} onClick={onMore} disabled={result.isFetching} data-testid="fac-accounts-more">
              {t('fac.list.more', { count: Math.min(ACCOUNTS_PAGE, data.total - data.items.length) })}
            </button>
          ) : null}
          <p className={styles.note}>{t('fac.list.shown', { shown: data.items.length, total: data.total })}</p>
        </div>
      ) : null}
      {!phone && data && data.total > ACCOUNTS_PAGE ? (
        <Pager page={query.page} pageSize={ACCOUNTS_PAGE} total={data.total} onPage={(page) => onQuery({ page })} totalLabel={t('fac.list.pagerTotal', { total: data.total })} compact={phone} />
      ) : null}
      {sellers ? <p className={styles.note}>{t('fac.list.note')}</p> : null}
    </section>
  );
}
