import { Dropdown } from 'antd';
import { ArrowDown, ArrowUpDown, Ban, CirclePause, Ellipsis, Lock, LockOpen, SearchX, TriangleAlert, Unlock, UserRound } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { DASH, num, pct } from '../../../features/adminMetrics/lib/format';
import { lowApproveRate, lowValidRate, maskSellerPhone } from '../../../features/adminSellers/lib/sellerRules';
import type { SellerRow, SellerSort } from '../../../features/adminSellers/model/sellerTypes';
import { SE_SUB, SelfEmployedBadge, SellerStatusBadge } from '../../../features/adminSellers/ui/SellerBadges';
import { Avatar } from '../../../features/staff/ui/StaffBadges';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import { tashkentDay } from '../../../shared/lib/tashkentTime';
import rowMenu from '../../../shared/ui/RowMenu/RowMenu.module.css';
import styles from '../AdminSellersPage.module.css';

export type SellerRowAction = 'card' | 'warn' | 'hold' | 'release' | 'pause' | 'block' | 'unblock';

export const sellerPath = (id: string) => `/admin/sellers/${encodeURIComponent(id)}`;

const money = (value: number | null | undefined) => (typeof value === 'number' ? `${value < 0 ? '−' : ''}${num(Math.abs(value))}` : null);

/** «1 sahifa · oferta 1.0», «sahifa yo‘q», «1 sahifa to‘xtatilgan»; server bermasa — telefon (niqoblangan). */
function useRowSub() {
  const { t } = useTranslation();
  return (row: SellerRow) => {
    const parts: string[] = [];
    if (row.streams !== null) {
      if (row.streams === 0) parts.push(t('sel.row.noPages'));
      else parts.push(t(row.stoppedStreams && row.stoppedStreams === row.streams ? 'sel.row.pagesStopped' : 'sel.row.pages', { count: row.streams }));
    }
    if (row.offerVersion) parts.push(t('sel.row.offer', { version: row.offerVersion }));
    return parts.length ? parts.join(' · ') : maskSellerPhone(row.phone);
  };
}

function RowMenu({ row, onAction }: { row: SellerRow; onAction: (action: SellerRowAction) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const blocked = row.status === 'BLOCKED';
  const items = [
    { key: 'card', icon: <UserRound aria-hidden />, label: t('sel.menu.card') },
    ...(blocked ? [] : [
      { key: 'warn', icon: <TriangleAlert aria-hidden />, label: t('sel.menu.warn') },
      row.status === 'HOLD'
        ? { key: 'release', icon: <LockOpen aria-hidden />, label: t('sel.menu.release') }
        : { key: 'hold', icon: <Lock aria-hidden />, label: t('sel.menu.hold') },
      { key: 'pause', icon: <CirclePause aria-hidden />, label: t('sel.menu.pause') },
    ]),
    { type: 'divider' as const },
    blocked
      ? { key: 'unblock', icon: <Unlock aria-hidden />, label: t('sel.menu.unblock') }
      : { key: 'block', icon: <Ban aria-hidden />, label: t('sel.menu.block'), danger: true },
  ];
  const label = t('sel.menu.aria', { name: shortPersonName(row.name) });
  return (
    <Dropdown
      trigger={['click']}
      placement="bottomRight"
      rootClassName={`${rowMenu.root} ${styles.menu}`}
      open={open}
      onOpenChange={setOpen}
      menu={{
        items,
        onClick: ({ key, domEvent }) => {
          domEvent.stopPropagation();
          setOpen(false);
          window.setTimeout(() => onAction(key as SellerRowAction));
        },
      }}
    >
      <button type="button" className={styles.iconButton} aria-label={label} title={label} aria-expanded={open} onClick={(event) => event.stopPropagation()} data-testid={`seller-menu-${row.id}`}>
        <Ellipsis aria-hidden />
      </button>
    </Dropdown>
  );
}

const SORT_COLUMNS: ReadonlyArray<{ sort: SellerSort; key: TranslationKey; tabletHidden?: boolean }> = [
  { sort: 'leads', key: 'sel.col.leads' },
  { sort: 'validRate', key: 'sel.col.valid' },
  { sort: 'approveRate', key: 'sel.col.approve' },
  { sort: 'saleRate', key: 'sel.col.sale', tabletHidden: true },
];

interface ListProps {
  rows: SellerRow[];
  sort: SellerSort;
  tablet: boolean;
  empty: ReactNode;
  onSort: (sort: SellerSort) => void;
  onAction: (row: SellerRow, action: SellerRowAction) => void;
  onOpen: (row: SellerRow) => void;
}

/**
 * Jadval (admin-sotuvchilar №150): sotuvchi, holat (qachondan), JShShIR, lidlar, yaroqli, tasdiq, sotilish, balans, ⋯.
 * Planshetda JShShIR holat katagida, sotilish yo'q, balansdan faqat «mavjud». Qizil — chegaradan past (≥ 50 lidda).
 */
export function SellersTable({ rows, sort, tablet, empty, onSort, onAction, onOpen }: ListProps) {
  const { t } = useTranslation();
  const rowSub = useRowSub();
  const sortHead = (column: (typeof SORT_COLUMNS)[number] | { sort: SellerSort; key: TranslationKey }) => (
    <th key={column.sort} scope="col" data-num aria-sort={sort === column.sort ? (column.sort === 'leads' || column.sort === 'balance' ? 'descending' : 'ascending') : undefined}>
      <button type="button" className={styles.sortButton} data-active={sort === column.sort || undefined} onClick={() => onSort(column.sort)}>
        {t(column.key)}
        {/* Planshetda saralash «Saralash» tanlovida — faqat joriy ustun belgisi (admin-sotuvchilar.planshet). */}
        {sort === column.sort ? <ArrowDown aria-hidden /> : tablet ? null : <ArrowUpDown aria-hidden />}
      </button>
    </th>
  );
  const seCell = (row: SellerRow) => {
    const sub = row.selfEmployed ? SE_SUB[row.selfEmployed.status] : null;
    return (
      <>
        <SelfEmployedBadge value={row.selfEmployed} />
        {sub ? <span className={styles.since}>{t(sub)}</span> : null}
      </>
    );
  };
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table} data-testid="sellers-table" data-layout={tablet ? 'tablet' : 'desktop'}>
        <caption className={styles.visuallyHidden}>{t('sel.caption')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('sel.col.seller')}</th>
            <th scope="col">{t('sel.col.status')}</th>
            {tablet ? null : <th scope="col">{t('sel.col.se')}</th>}
            {SORT_COLUMNS.filter((column) => !(tablet && column.tabletHidden)).map(sortHead)}
            {sortHead({ sort: 'balance', key: tablet ? 'sel.col.available' : 'sel.col.balance' })}
            <th scope="col" className={styles.actionsCol}><span className={styles.visuallyHidden}>{t('sel.col.actions')}</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const name = shortPersonName(row.name);
            const stats = row.stats;
            const available = money(row.balance?.available);
            return (
              <tr key={row.id} className={styles.row} onClick={() => onOpen(row)} data-testid={`seller-row-${row.id}`}>
                <td className={styles.personCell}>
                  <span className={styles.person}>
                    <Avatar name={row.name} tone="dark" />
                    <span className={styles.personText}>
                      <Link to={sellerPath(row.id)} className={styles.personName} onClick={(event) => event.stopPropagation()}>{name}</Link>
                      <span className={styles.personSub}>{rowSub(row)}</span>
                    </span>
                  </span>
                </td>
                <td className={styles.stackCell}>
                  <SellerStatusBadge status={row.status} />
                  {row.statusSince && row.status !== 'ACTIVE' ? <span className={styles.since}>{t('sel.row.since', { date: tashkentDay(row.statusSince) })}</span> : null}
                  {tablet ? (
                    row.selfEmployed ? (
                      <span className={styles.since} data-tone={row.selfEmployed.status === 'VERIFIED' ? undefined : 'warning'}>
                        {row.selfEmployed.status === 'VERIFIED' ? t('sel.se.lineVerified') : t('sel.se.line', { state: t(SE_SUB[row.selfEmployed.status] ?? 'sel.se.NONE') })}
                      </span>
                    ) : null
                  ) : null}
                </td>
                {tablet ? null : <td className={styles.stackCell}>{seCell(row)}</td>}
                <td data-num>{stats ? num(stats.leads) : 0}</td>
                <td data-num data-danger={lowValidRate(stats) || undefined}>{pct(stats?.validLeadRate)}</td>
                <td data-num data-danger={lowApproveRate(stats) || undefined}>{pct(stats?.approveRate)}</td>
                {tablet ? null : <td data-num>{pct(stats?.saleRate)}</td>}
                <td data-num className={styles.stackCell}>
                  {available === null ? <span className={styles.muted} title={t('sel.balance.missing')}>{DASH}</span> : (
                    <span className={styles.money} data-danger={(row.balance?.available ?? 0) < 0 || undefined}>{t('sel.sum', { amount: available })}</span>
                  )}
                  {!tablet && row.balance?.hold != null ? <span className={styles.since}>{t('sel.row.hold', { amount: money(row.balance.hold) ?? DASH })}</span> : null}
                </td>
                <td className={styles.actionsCol} onClick={(event) => event.stopPropagation()}>
                  <RowMenu row={row} onAction={(action) => onAction(row, action)} />
                </td>
              </tr>
            );
          })}
          {rows.length ? null : <tr><td colSpan={tablet ? 7 : 9} className={styles.emptyCell}>{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

/** Telefon kartalari (admin-sotuvchilar.mobil R5): ism + holat, «80 lid · yaroqli 85% · tasdiq 50%», JShShIR, mavjud. */
export function SellersCards({ rows, empty }: { rows: SellerRow[]; empty: ReactNode }) {
  const { t } = useTranslation();
  if (!rows.length) return <div className={styles.cardsEmpty}>{empty}</div>;
  return (
    <ul className={styles.cards} aria-label={t('sel.caption')} data-testid="sellers-cards">
      {rows.map((row) => {
        const stats = row.stats;
        const available = money(row.balance?.available);
        const se = row.selfEmployed;
        return (
          <li key={row.id}>
            <Link to={sellerPath(row.id)} className={styles.cardLink} data-testid={`seller-card-${row.id}`}>
              <span className={styles.cardTop}>
                <span className={styles.cardName}>{shortPersonName(row.name)}</span>
                <SellerStatusBadge status={row.status} />
              </span>
              <span className={styles.cardStats}>
                <strong>{t('sel.card.leads', { count: stats ? stats.leads : 0 })}</strong>
                {' · '}{t('sel.card.valid')} <span data-danger={lowValidRate(stats) || undefined}>{pct(stats?.validLeadRate)}</span>
                {' · '}{t('sel.card.approve')} <span data-danger={lowApproveRate(stats) || undefined}>{pct(stats?.approveRate)}</span>
              </span>
              <span className={styles.cardBottom}>
                <span data-tone={se && se.status !== 'VERIFIED' ? 'warning' : undefined}>
                  {se ? (se.status === 'VERIFIED' ? t('sel.se.lineVerified') : t('sel.se.line', { state: t(SE_SUB[se.status] ?? 'sel.se.NONE') })) : t('sel.se.unknown')}
                </span>
                <span>
                  {t('sel.card.available')}{' '}
                  {available === null ? <strong>{DASH}</strong> : <strong data-danger={(row.balance?.available ?? 0) < 0 || undefined}>{t('sel.sum', { amount: available })}</strong>}
                </span>
              </span>
              <span className={styles.visuallyHidden}>{maskSellerPhone(row.phone)}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Bo'sh natija (filtr yoki qidiruv): jadval ichida ixcham qator, «Tozalash» bilan (komponentlar-E §13). */
export function FilterEmpty({ search, onClear }: { search: string; onClear: () => void }) {
  const { t } = useTranslation();
  return (
    <div className={styles.emptyRow} data-testid="sellers-filter-empty">
      <span className={styles.emptyIcon} aria-hidden><SearchX /></span>
      <span className={styles.emptyText}>
        <span className={styles.emptyTitle}>{t('sel.empty.filterTitle')}</span>
        <span className={styles.emptyHint}>{search.trim() ? t('sel.empty.filterSearch', { query: search.trim() }) : t('sel.empty.filterText')}</span>
      </span>
      <button type="button" className={styles.ghostButton} onClick={onClear}>{t('sel.filter.clearShort')}</button>
    </div>
  );
}

