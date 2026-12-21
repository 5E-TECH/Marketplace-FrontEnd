import { ChevronRight, PackageOpen, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { IncomingShipment } from '../../../features/skuCells/lib/skuView';
import type { SkuRow } from '../../../features/skuCells/model/skuCellsTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import styles from '../WarehouseSkuPage.module.css';
import { Skeleton } from './common';
import { dayOf } from './hooks';

interface SkuListProps {
  rows: SkuRow[] | undefined;
  isPending: boolean;
  error: unknown;
  lastSuccessAt: number;
  onRetry: () => void;
  selectedId: string | null;
  incoming: Map<string, IncomingShipment>;
  today: string;
  phone: boolean;
  onSelect: (variantId: string) => void;
}

type Filter = 'all' | 'zero';

/** «Hamma SKU» (ombor-sku): filtr (hammasi / mavjudi tugagan), qidiruv, jadval yoki telefon kartalari. */
export function SkuList({ rows, isPending, error, lastSuccessAt, onRetry, selectedId, incoming, today, phone, onSelect }: SkuListProps) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const all = useMemo(() => rows ?? [], [rows]);
  const zeroCount = all.filter((row) => row.available <= 0).length;
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return all.filter((row) => (filter === 'all' || row.available <= 0)
      && (!needle || [row.name, row.barcode, row.sku, row.cell, row.wholesalerName].some((value) => value?.toLowerCase().includes(needle))));
  }, [all, filter, query]);
  const incomingText = (row: SkuRow) => {
    const next = incoming.get(row.variantId);
    if (!next) return null;
    if (next.expectedAt === today) return t('skc.list.incomingToday', { number: next.number });
    if (next.expectedAt < today) return t('skc.list.incomingLate', { number: next.number });
    return t('skc.list.incomingOn', { number: next.number, date: dayOf(next.expectedAt) });
  };

  const title = phone ? (
    <div className={styles.footRow}>
      <h2 id="skc-list-title" className={styles.listTitle}>{t('skc.list.title')}</h2>
      <span className={styles.sub}>{rows ? t('skc.list.count', { count: all.length }) : '—'}</span>
    </div>
  ) : <h2 id="skc-list-title" className={styles.listTitle}>{t('skc.list.title')}</h2>;
  const chips = (
    <div className={styles.chips} role="group" aria-label={t('skc.list.filterAria')}>
      {([['all', 'skc.list.all', all.length], ['zero', 'skc.list.zero', zeroCount]] as const).map(([key, label, count]) => (
        <button key={key} type="button" className={styles.chip} aria-pressed={filter === key} onClick={() => setFilter(key)}>
          {t(label)}<span className={styles.count}>{rows ? count : '—'}</span>
        </button>
      ))}
    </div>
  );
  const search = (
    <label className={styles.search}>
      <Search aria-hidden />
      <input type="search" aria-label={t('skc.search.aria')} placeholder={t('skc.list.searchPlaceholder')} value={query} onChange={(event) => setQuery(event.target.value)} />
    </label>
  );

  let body;
  if (!rows && isPending) body = <Skeleton rows={5} label={t('skc.list.loadingAria')} />;
  else if (!rows) body = <LoadError error={error} onRetry={onRetry} lastSuccessAt={lastSuccessAt} />;
  else if (!all.length) {
    body = (
      <div className={styles.emptyBlock} data-testid="sku-list-empty">
        <span aria-hidden><PackageOpen /></span>
        <strong>{t('skc.list.emptyTitle')}</strong>
        <p>{t('skc.list.emptyText')}</p>
        <Link className={styles.secondary} to="/warehouse">{t('skc.list.emptyAction')}</Link>
      </div>
    );
  } else if (!visible.length) body = <p className={styles.columnNote}>{t('skc.list.noMatch')}</p>;
  else if (phone) {
    body = (
      <ul className={styles.cards} aria-labelledby="skc-list-title">
        {visible.map((row) => {
          const next = row.available <= 0 ? incomingText(row) : null;
          return (
            <li key={row.variantId} data-selected={row.variantId === selectedId ? '' : undefined} data-variant-id={row.variantId}>
              <button type="button" className={styles.cardRow} onClick={() => onSelect(row.variantId)}>
                <span className={styles.line}><span className={styles.strong}>{row.name}</span>{row.cell ? <span className={styles.cellChip}>{row.cell}</span> : null}</span>
                <span className={styles.line}>
                  <span><strong>{t('skc.list.phoneOnHand', { count: row.onHand })}</strong><span className={styles.muted}> · {t('skc.list.phoneReserved', { count: row.reserved })}{next ? ` · ${next}` : ''}</span></span>
                </span>
                <span className={styles.line}>
                  <span className={styles.small}>{row.barcode ?? row.sku ?? '—'}</span>
                  <span className={styles.small}>{t('skc.list.phoneAvailable')} <strong className={styles.strong}>{row.available}</strong></span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    );
  } else {
    body = (
      <div className={styles.scroll}>
        <table className={styles.table} data-testid="sku-table">
          <caption className={styles.visuallyHidden}>{t('skc.list.title')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('skc.list.colProduct')}</th>
              <th scope="col" className={styles.hideTablet}>{t('skc.list.colBarcode')}</th>
              <th scope="col">{t('skc.list.colCell')}</th>
              <th scope="col" className={styles.num}>{t('skc.list.colOnHand')}</th>
              <th scope="col" className={styles.num}>{t('skc.list.colReserved')}</th>
              <th scope="col" className={styles.num}>{t('skc.list.colAvailable')}</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => {
              const next = row.available <= 0 ? incomingText(row) : null;
              return (
                <tr key={row.variantId} data-variant-id={row.variantId} data-clickable="" data-selected={row.variantId === selectedId ? '' : undefined} onClick={() => onSelect(row.variantId)}>
                  <td>
                    <button type="button" className={`${styles.rowButton} ${styles.stack}`} onClick={(event) => { event.stopPropagation(); onSelect(row.variantId); }}>
                      <span className={styles.strong}>{row.name}</span>
                      {row.wholesalerName ? <span className={styles.small}>{row.wholesalerName}</span> : null}
                    </button>
                  </td>
                  <td className={styles.hideTablet}>{row.barcode ?? row.sku ?? '—'}</td>
                  <td>{row.cell ? <span className={styles.cellChip}>{row.cell}</span> : <span className={styles.muted}>—</span>}</td>
                  <td className={styles.num}>{row.onHand}</td>
                  <td className={styles.num}>{row.reserved}</td>
                  <td className={styles.num}>
                    {next ? <span className={styles.zero}><strong>{row.available}</strong><span className={styles.small}>{next}</span></span> : <strong className={styles.strong}>{row.available}</strong>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <section className={styles.card} aria-labelledby="skc-list-title" data-testid="sku-list">
      {phone ? (
        <>
          {title}
          {rows && all.length ? <>{chips}{search}</> : null}
        </>
      ) : (
        <div className={styles.filters}>
          {title}
          {rows && all.length ? <>{chips}<div className={styles.filterEnd}>{search}</div></> : rows ? <span className={styles.sub}>{t('skc.list.count', { count: 0 })}</span> : null}
        </div>
      )}
      {body}
      {rows && all.length ? (
        <div className={styles.footRow}>
          <p className={`${styles.footnote} ${styles.grow420}`}>{t('skc.list.footnote')}</p>
          <Link className={styles.link} to="/warehouse/stock">{t('skc.list.stockLink')}<ChevronRight aria-hidden /></Link>
        </div>
      ) : null}
    </section>
  );
}
