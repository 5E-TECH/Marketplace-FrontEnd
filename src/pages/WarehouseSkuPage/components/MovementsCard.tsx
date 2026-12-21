import { CalendarDays, ChevronDown, Download, Filter } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useMovementPages } from '../../../features/skuCells/api/skuCellsQueries';
import { availableAfter, MOVEMENT_FILTER_TYPES, movementsCsv } from '../../../features/skuCells/lib/skuView';
import type { MovementType, SkuRow } from '../../../features/skuCells/model/skuCellsTypes';
import { saveCsv } from '../../../shared/api/download';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { addDays, tashkentClock, tashkentDay } from '../../../shared/lib/tashkentTime';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import styles from '../WarehouseSkuPage.module.css';
import { Skeleton } from './common';
import { dayEndIso, dayStartIso, useMovementText } from './movementText';

type Period = 'today' | 'week' | 'month';
const PERIOD_DAYS: Record<Period, number> = { today: 1, week: 7, month: 30 };
const PAGE = 100;

/**
 * «Harakatlar · <SKU>» (ombor-sku 2-bo'lim): bitta SKU ning hamma harakati, davr va tur filtri serverda
 * (`GET /admin/inventory/movements`), yangisi tepada; CSV — yuklangan qatorlar.
 */
export function MovementsCard({ row, today, phone }: { row: SkuRow; today: string; phone: boolean }) {
  const { t } = useTranslation();
  const text = useMovementText();
  const [period, setPeriod] = useState<Period>('today');
  const [type, setType] = useState<MovementType | ''>('');
  const params = useMemo(() => ({
    variantId: row.variantId,
    dateFrom: dayStartIso(addDays(today, 1 - PERIOD_DAYS[period])),
    dateTo: dayEndIso(today),
    type: type || undefined,
    limit: PAGE,
  }), [row.variantId, today, period, type]);
  const query = useMovementPages(params);
  const items = useMemo(() => query.data?.pages.flatMap((page) => page.items) ?? [], [query.data]);
  const total = query.data?.pages[0]?.total ?? 0;
  const periodLabel = period === 'today' ? tashkentDay(`${today}T12:00:00+05:00`) : t(`skc.mvd.period.${period}`);
  const when = (iso: string) => (period === 'today' ? tashkentClock(Date.parse(iso)) : `${tashkentDay(iso).slice(0, 5)} ${tashkentClock(Date.parse(iso))}`);

  const exportCsv = () => {
    const header = [t('skc.moves.colTime'), t('skc.moves.colType'), t('skc.moves.colQty'), t('skc.moves.colBasis'), t('skc.moves.colNote'), t('skc.moves.colWho'), t('skc.moves.colOnHand'), t('skc.moves.colAvailable')];
    const rows = items.map((movement) => [
      `${tashkentDay(movement.createdAt)} ${tashkentClock(Date.parse(movement.createdAt))}`, text.typeLabel(movement), text.quantity(movement), text.basis(movement) ?? '',
      text.note(movement) ?? '', text.who(movement), movement.onHandAfter, availableAfter(movement),
    ]);
    saveCsv(movementsCsv(header, rows), t('skc.mvd.csvFile', { sku: (row.sku ?? row.variantId).replace(/[^A-Za-z0-9-]/g, ''), date: today }));
  };

  let body;
  if (query.isPending) body = <Skeleton rows={5} label={t('skc.loading')} />;
  else if (query.isError && !query.data) body = <LoadError error={query.error} onRetry={() => void query.refetch()} />;
  else if (!items.length) body = <p className={styles.columnNote}>{t('skc.mvd.empty')}</p>;
  else if (phone) {
    body = (
      <ul className={styles.list} aria-label={t('skc.mvd.aria')}>
        {items.map((movement) => {
          const basis = text.basis(movement);
          const note = text.note(movement);
          return (
            <li key={movement.id} style={{ alignItems: 'flex-start' }}>
              <span className={styles.time}>{when(movement.createdAt)}</span>
              <span className={`${styles.stack} ${styles.grow}`}>
                <span className={styles.strong}>{text.title(movement)}{basis ? ` · ${basis}` : ''}</span>
                {note ? <span className={styles.small}>{note}</span> : null}
                <span className={styles.small}>{text.who(movement)}</span>
              </span>
              <span className={styles.small} style={{ textAlign: 'right' }}>{t('skc.mvd.onHandShort', { count: movement.onHandAfter })}<br />{t('skc.mvd.availableShort', { count: availableAfter(movement) })}</span>
            </li>
          );
        })}
      </ul>
    );
  } else {
    body = (
      <div className={styles.scroll}>
        <table className={styles.table} data-testid="movements-table">
          <caption className={styles.visuallyHidden}>{t('skc.mvd.aria')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('skc.moves.colTime')}</th>
              <th scope="col">{t('skc.moves.colType')}</th>
              <th scope="col" className={styles.num}>{t('skc.moves.colQty')}</th>
              <th scope="col">{t('skc.moves.colBasis')}</th>
              <th scope="col">{t('skc.moves.colWho')}</th>
              <th scope="col" className={styles.num}>{t('skc.moves.colOnHand')}</th>
              <th scope="col" className={styles.num}>{t('skc.moves.colAvailable')}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((movement) => {
              const basis = text.basis(movement);
              const note = text.note(movement);
              return (
                <tr key={movement.id} data-type={movement.rawType}>
                  <td className={styles.muted}>{when(movement.createdAt)}</td>
                  <td><strong className={styles.strong}>{text.typeLabel(movement)}</strong></td>
                  <td className={styles.num}>{text.quantity(movement)}</td>
                  <td>
                    <span className={styles.stack}>
                      <span className={styles.strong}>{basis ?? '—'}</span>
                      {note ? <span className={`${styles.small} ${styles.wrap}`}>{note}</span> : null}
                    </span>
                  </td>
                  <td className={styles.muted}>{text.who(movement)}</td>
                  <td className={styles.num}>{movement.onHandAfter}</td>
                  <td className={styles.num}>{availableAfter(movement)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <section className={styles.card} aria-labelledby="skc-moves-title" data-testid="movements-card">
      <div className={styles.cardHead}>
        <div className={styles.cardTitle}>
          <h2 id="skc-moves-title">{t('skc.mvd.title', { name: row.name })}</h2>
          <span className={styles.sub}>{t('skc.mvd.sub', { period: periodLabel, count: total })}</span>
        </div>
        <button type="button" className={styles.secondary} onClick={exportCsv} disabled={!items.length}><Download aria-hidden />{t('skc.mvd.csv')}</button>
      </div>
      <div className={styles.filters}>
        <label className={styles.select}>
          <CalendarDays aria-hidden />{t('skc.mvd.period')}
          <select aria-label={t('skc.mvd.periodAria')} value={period} onChange={(event) => setPeriod(event.target.value as Period)}>
            {(['today', 'week', 'month'] as const).map((key) => <option key={key} value={key}>{t(`skc.mvd.period.${key}`)}</option>)}
          </select>
          <ChevronDown aria-hidden />
        </label>
        <label className={styles.select}>
          <Filter aria-hidden />{t('skc.mvd.type')}
          <select aria-label={t('skc.mvd.typeAria')} value={type} onChange={(event) => setType(event.target.value as MovementType | '')}>
            <option value="">{t('skc.mvd.typeAll')}</option>
            {MOVEMENT_FILTER_TYPES.map((key) => <option key={key} value={key}>{t(`skc.mv.${key}` as TranslationKey)}</option>)}
          </select>
          <ChevronDown aria-hidden />
        </label>
      </div>
      {body}
      {query.hasNextPage ? (
        <button type="button" className={styles.link} onClick={() => void query.fetchNextPage()} disabled={query.isFetchingNextPage}>
          {t('skc.mvd.more', { count: Math.max(0, total - items.length) })}
        </button>
      ) : null}
      <p className={styles.footnote}>{t('skc.mvd.footnote')}</p>
    </section>
  );
}
