import { ArrowDown, ArrowUpDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { DASH, num, pct } from '../../../features/adminMetrics/lib/format';
import { RATING_METRICS, isLow, metricOf, type RatingMetric } from '../../../features/sellerRating/lib/ratingRules';
import type { AdminRatingRow, RatingSort } from '../../../features/sellerRating/model/ratingTypes';
import { RatingLevelBadge, RatingSanctionBadge } from '../../../features/sellerRating/ui/RatingBadges';
import { Avatar } from '../../../features/staff/ui/StaffBadges';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import { sellerPath } from '../../AdminSellersPage/components/SellersList';
import list from '../../AdminSellersPage/AdminSellersPage.module.css';
import styles from '../AdminSellerRatingPage.module.css';

const METRIC_SORT: Record<RatingMetric, RatingSort> = { valid: 'validRate', confirm: 'confirmRate', sale: 'saleRate' };
const METRIC_COL: Record<RatingMetric, TranslationKey> = { valid: 'srt.metric.valid', confirm: 'srt.metric.confirm', sale: 'srt.metric.sale' };
const REASON_KEY: Record<AdminRatingRow['lowReasons'][number], TranslationKey> = { VALID: 'srt.reason.VALID', CONFIRM: 'srt.reason.CONFIRM', SALE: 'srt.reason.SALE' };

/** Holat ostidagi izoh: past bo'lsa — qaysi ko'rsatkich, hisoblanmagan — lid kam. */
function useLevelSub() {
  const { t } = useTranslation();
  return (row: AdminRatingRow) => {
    if (row.quality === 'LOW') return t('srt.admin.lowBy', { reasons: row.lowReasons.map((reason) => t(REASON_KEY[reason])).join(', ') });
    if (row.quality === 'NOT_RATED') return t('srt.admin.fewLeads');
    return null;
  };
}

interface TableProps {
  rows: AdminRatingRow[];
  sort: RatingSort;
  tablet: boolean;
  empty: ReactNode;
  onSort: (sort: RatingSort) => void;
  onOpen: (row: AdminRatingRow) => void;
}

/**
 * Jadval (admin-sifat-reytingi; «Sotuvchilar» jadvali naqshi): sotuvchi (chap ustun qotgan), reyting va sababi, lid,
 * uch foiz (ostida kechagisi), ta'sir, ketma-ket past kunlar. Planshetda past kunlar va kechagi qiymat yo'q.
 */
export function RatingTable({ rows, sort, tablet, empty, onSort, onOpen }: TableProps) {
  const { t } = useTranslation();
  const levelSub = useLevelSub();
  const sortHead = (column: RatingSort, key: TranslationKey) => (
    <th key={column} scope="col" data-num aria-sort={sort === column ? (column === 'leads' || column === 'lowDays' ? 'descending' : 'ascending') : undefined}>
      <button type="button" className={list.sortButton} data-active={sort === column || undefined} onClick={() => onSort(sort === column ? 'quality' : column)}>
        {t(key)}
        {sort === column ? <ArrowDown aria-hidden /> : tablet ? null : <ArrowUpDown aria-hidden />}
      </button>
    </th>
  );
  const rateCell = (row: AdminRatingRow, metric: RatingMetric) => {
    const value = metricOf(row, metric);
    const before = row.previous ? metricOf(row.previous, metric) : null;
    return (
      <td key={metric} data-num className={list.stackCell} data-testid={`rating-cell-${metric}`}>
        <span className={styles.rate} data-low={isLow(row, metric) || undefined}>{pct(value)}</span>
        {tablet || before === null ? null : <span className={list.since}>{t('srt.admin.yesterday', { value: pct(before) })}</span>}
      </td>
    );
  };
  return (
    <div className={`${list.tableWrap} ${styles.tableWrap}`}>
      <table className={`${list.table} ${styles.table}`} data-testid="ratings-table" data-layout={tablet ? 'tablet' : 'desktop'}>
        <caption className={list.visuallyHidden}>{t('srt.admin.caption')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('sel.col.seller')}</th>
            <th scope="col" aria-sort={sort === 'quality' ? 'ascending' : undefined}>
              <button type="button" className={list.sortButton} data-active={sort === 'quality' || undefined} onClick={() => onSort('quality')}>
                {t('srt.col.level')}
                {sort === 'quality' ? <ArrowDown aria-hidden /> : tablet ? null : <ArrowUpDown aria-hidden />}
              </button>
            </th>
            {sortHead('leads', 'srt.kpi.leads')}
            {RATING_METRICS.map((metric) => sortHead(METRIC_SORT[metric], METRIC_COL[metric]))}
            <th scope="col">{t('srt.col.sanction')}</th>
            {tablet ? null : sortHead('lowDays', 'srt.col.lowDays')}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const sub = levelSub(row);
            return (
              <tr key={row.affiliateId} className={list.row} onClick={() => onOpen(row)} data-testid={`rating-row-${row.affiliateId}`} data-level={row.quality}>
                <td className={`${list.personCell} ${styles.sticky}`}>
                  <span className={list.person}>
                    <Avatar name={row.name} tone="dark" />
                    <span className={list.personText}>
                      <Link to={sellerPath(row.affiliateId)} className={list.personName} onClick={(event) => event.stopPropagation()}>{shortPersonName(row.name)}</Link>
                      <span className={list.personSub}>{row.phoneMasked ?? row.affiliateId}</span>
                    </span>
                  </span>
                </td>
                <td className={list.stackCell}>
                  <RatingLevelBadge level={row.quality} />
                  {sub ? <span className={list.since} data-low={row.quality === 'LOW' || undefined}>{sub}</span> : null}
                </td>
                <td data-num>{num(row.leads)}</td>
                {RATING_METRICS.map((metric) => rateCell(row, metric))}
                <td><RatingSanctionBadge sanction={row.sanction} /></td>
                {tablet ? null : (
                  <td data-num data-testid="rating-cell-lowDays">
                    {row.lowDays ? <span className={styles.rate} data-low>{t('srt.admin.days', { count: row.lowDays })}</span> : <span className={list.muted}>{DASH}</span>}
                  </td>
                )}
              </tr>
            );
          })}
          {rows.length ? null : <tr><td colSpan={tablet ? 7 : 8} className={list.emptyCell}>{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

/** Telefon kartalari: ism + reyting, «54 lid · yaroqli 58% · tasdiq 31% · sotilish 47%», ta'sir va past kunlar. */
export function RatingCards({ rows, empty }: { rows: AdminRatingRow[]; empty: ReactNode }) {
  const { t } = useTranslation();
  const levelSub = useLevelSub();
  if (!rows.length) return <div className={list.cardsEmpty}>{empty}</div>;
  return (
    <ul className={list.cards} aria-label={t('srt.admin.caption')} data-testid="ratings-cards">
      {rows.map((row) => {
        const sub = levelSub(row);
        return (
          <li key={row.affiliateId}>
            <Link to={sellerPath(row.affiliateId)} className={list.cardLink} data-testid={`rating-card-${row.affiliateId}`} data-level={row.quality}>
              <span className={list.cardTop}>
                <span className={list.cardName}>{shortPersonName(row.name)}</span>
                <RatingLevelBadge level={row.quality} />
              </span>
              <span className={list.cardStats}>
                <strong>{t('sel.card.leads', { count: row.leads })}</strong>
                {RATING_METRICS.map((metric) => (
                  <span key={metric}>
                    {' · '}{t(METRIC_COL[metric]).toLocaleLowerCase()} <span data-danger={isLow(row, metric) || undefined}>{pct(metricOf(row, metric))}</span>
                  </span>
                ))}
              </span>
              <span className={list.cardBottom}>
                <RatingSanctionBadge sanction={row.sanction} />
                <span>{row.lowDays ? <strong data-danger>{t('srt.admin.lowDays', { count: row.lowDays })}</strong> : sub ?? t('srt.admin.okLine')}</span>
              </span>
              <span className={list.visuallyHidden}>{row.phoneMasked}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
