import { Info } from 'lucide-react';
import { useId } from 'react';
import { ddmmyyyy, isSingleDay, periodLength, rangeText, type Period } from '../../../features/adminMetrics/lib/period';
import { DAYS_MAX } from '../../../features/operator/api/operatorStatsApi';
import { consistentBase, isOffDay, percentText, periodTotals, shareText } from '../../../features/operator/lib/operatorStatsView';
import type { OperatorStatsDay, OperatorStatsDays, OperatorStatsView } from '../../../features/operator/model/operatorStatsTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import styles from '../OperatorStatsPage.module.css';
import { weekdayOf } from '../model/weekday';
import { Tile, TileGrid, UpsellTiles } from './StatsParts';

type Translate = ReturnType<typeof useTranslation>['t'];

interface PeriodCardProps {
  period: Period;
  today: string;
  now: number;
  stats: OperatorStatsView | undefined;
  statsError: unknown;
  onStatsRetry: () => void;
  days: OperatorStatsDays | undefined;
  daysLoading: boolean;
  daysError: unknown;
  onDaysRetry: () => void;
}

/**
 * Tanlangan davr (operator-statistikam: «7 kunda 94 ta buyurtma tasdiqladingiz»): 6 ko'rsatkich, sotilish foizi va
 * buyurtmalar taqsimoti, kunlar jadvali (har kun — shu kuni tasdiqlangan buyurtmalar).
 */
export function PeriodCard({ period, today, now, stats, statsError, onStatsRetry, days, daysLoading, daysError, onDaysRetry }: PeriodCardProps) {
  const { t } = useTranslation();
  const headingId = useId();
  const single = isSingleDay(period);
  const length = periodLength(period.from, period.to);
  const list = days?.days ?? [];
  const totals = list.length ? periodTotals(list, today) : null;
  const confirmed = stats?.confirmed ?? totals?.confirmed ?? null;
  // Izohdagi maxraj backend foizi bilan mos kelsagina.
  const valid = stats ? consistentBase(stats.confirmed, stats.validLeads ?? totals?.valid, stats.approveRate) : null;
  const received = stats?.delivered ?? totals?.received ?? null;
  const refused = stats?.refused ?? totals?.refused ?? null;
  const open = confirmed === null || received === null || refused === null ? null : Math.max(0, confirmed - received - refused);

  let title = t('ost.period.title');
  if (confirmed !== null) {
    if (single && period.to === today) title = t('ost.period.titleToday', { count: confirmed });
    else if (single) title = t('ost.period.titleDay', { date: ddmmyyyy(period.to), count: confirmed });
    else title = t('ost.period.titleDays', { days: length, count: confirmed });
  }
  const subtitle = single
    ? `${weekdayOf(t, period.to)}${period.to === today ? ` · ${t('ost.until', { time: tashkentClock(now) })}` : ''} · ${t('ost.period.saleLater')}`
    : `${rangeText(period.from, period.to)} · ${t('ost.period.basis')}`;

  const offDays = totals?.offDays ?? [];
  const attemptsSub = single
    ? (period.to === today ? t('ost.until', { time: tashkentClock(now) }) : t('ost.sub.wholeDay'))
    : totals
      ? [t('ost.sub.workDays', { count: totals.workDays }), ...offDays.slice(0, 2).map((day) => t(day.rest ? 'ost.sub.restDay' : 'ost.sub.noCallDay', { date: ddmmyyyy(day.date).slice(0, 5) })), offDays.length > 2 ? t('ost.sub.moreOff', { count: offDays.length - 2 }) : null].filter(Boolean).join(' · ')
      : t('ost.sub.attempts');

  const saleRate = percentText(stats?.saleRate);
  const finished = received !== null && refused !== null ? received + refused : null;

  return (
    <section className={styles.card} aria-labelledby={headingId} data-testid="operator-stats-period">
      <div className={styles.cardHeadBlock}>
        <h2 id={headingId}>{title}</h2>
        <p>{subtitle}</p>
      </div>
      {statsError ? <LoadError variant="row" error={statsError} onRetry={onStatsRetry} title={t('ost.error.title')} /> : null}
      {stats ? (
        <>
          <TileGrid>
            <Tile label={t('ost.kpi.attempts')} value={String(stats.attempts)} sub={attemptsSub} testId="period-attempts" />
            <Tile label={t('ost.kpi.confirmed')} value={String(stats.confirmed)} sub={stats.confirmed ? t('ost.sub.created') : t('ost.sub.noOrders')} testId="period-confirmed" />
            <Tile label={t('ost.kpi.approveRate')} value={percentText(stats.approveRate) ?? '—'} sub={valid === null ? t('ost.sub.approveBase') : t('ost.sub.valid', { confirmed: stats.confirmed, valid })} testId="period-approve" />
            <Tile label={t('ost.kpi.firstCall')} value={stats.firstCallMedianMinutes === null ? '—' : String(stats.firstCallMedianMinutes)} unit={stats.firstCallMedianMinutes === null ? undefined : t('ost.unit.min')} sub={single ? t('ost.sub.medianShort') : t('ost.sub.medianDays', { days: length })} testId="period-first" />
            <UpsellTiles t={t} stats={stats} />
          </TileGrid>
          <div className={styles.sale} data-testid="period-sale">
            <div className={styles.saleRate}>
              <span className={styles.tileLabel}>{t('ost.kpi.saleRate')}</span>
              <span className={styles.tileValue}>{saleRate ?? '—'}</span>
              <span className={styles.tileSub}>
                {finished ? t('ost.sub.sale', { received: received ?? 0, finished }) : confirmed ? t('ost.sub.saleOpen', { count: confirmed }) : t('ost.sub.noOrders')}
              </span>
            </div>
            <SaleBar t={t} confirmed={confirmed} received={received} refused={refused} open={open} />
          </div>
        </>
      ) : null}
      <DaysTable t={t} period={period} today={today} now={now} days={days} loading={daysLoading} error={daysError} onRetry={onDaysRetry} totals={totals} stats={stats} />
    </section>
  );
}

function SaleBar({ t, confirmed, received, refused, open }: { t: Translate; confirmed: number | null; received: number | null; refused: number | null; open: number | null }) {
  if (confirmed === null) return null;
  if (received === null || refused === null || open === null) {
    return <p className={styles.saleUnknown}><Info aria-hidden />{t('ost.sale.unknown', { count: confirmed })}</p>;
  }
  const parts = [
    { key: 'received', value: received, label: t('ost.sale.received') },
    { key: 'refused', value: refused, label: t('ost.sale.refused') },
    { key: 'open', value: open, label: t('ost.sale.open') },
  ];
  return (
    <div className={styles.saleBar}>
      <span className={styles.muted}><strong>{confirmed}</strong> {t('ost.sale.of')}</span>
      <div className={styles.stack} role="img" aria-label={t('ost.sale.aria', { count: confirmed, received, refused, open })}>
        {parts.map((part) => <span key={part.key} data-part={part.key} style={{ flexGrow: part.value }} />)}
      </div>
      <div className={styles.legend}>
        {parts.map((part) => <span key={part.key}><span data-part={part.key} aria-hidden />{part.label}<span className={styles.legendValue}>{part.value}</span></span>)}
      </div>
    </div>
  );
}

interface DaysTableProps {
  t: Translate;
  period: Period;
  today: string;
  now: number;
  days: OperatorStatsDays | undefined;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  totals: ReturnType<typeof periodTotals> | null;
  stats: OperatorStatsView | undefined;
}

const COLUMNS = ['date', 'attempts', 'confirmed', 'approve', 'firstCall', 'received', 'refused', 'open', 'sale'] as const;

function DaysTable({ t, period, today, now, days, loading, error, onRetry, totals, stats }: DaysTableProps) {
  if (days?.tooLong) return <p className={styles.note}><Info aria-hidden />{t('ost.days.tooLong', { max: DAYS_MAX })}</p>;
  if (error) return <LoadError variant="row" error={error} onRetry={onRetry} title={t('ost.days.error')} />;
  if (loading && !days) return <p className={styles.loading} role="status"><span className={styles.ring} aria-hidden />{t('oqc.loading')}</p>;
  const list = days?.days ?? [];
  if (!list.length) return null;
  const countOf = (value: number | null) => (value === null ? '—' : String(value));
  const rateOf = (rate: number | null, part: number | null, whole: number | null) => {
    const text = percentText(rate) ?? shareText(part, whole);
    if (!text) return <>—</>;
    return <span className={styles.rate}><strong>{text}</strong>{part !== null && whole ? <span> ({part} / {whole})</span> : null}</span>;
  };
  const minutes = (value: number | null) => (value === null ? '—' : `${String(value)} ${t('ost.unit.min')}`);
  const finished = (day: Pick<OperatorStatsDay, 'received' | 'refused'>) => (day.received === null || day.refused === null ? null : day.received + day.refused);
  return (
    <>
      <div className={styles.tableWrap}>
        <table className={styles.table} data-testid="operator-stats-days">
          <caption className={styles.visuallyHidden}>{t('ost.days.caption', { range: rangeText(period.from, period.to) })}</caption>
          <thead>
            <tr>{COLUMNS.map((column) => <th key={column} scope="col">{t(`ost.days.${column}`)}</th>)}</tr>
          </thead>
          <tbody>
            {list.map((day) => {
              const off = isOffDay(day, today);
              const sub = [weekdayOf(t, day.date), day.date === today ? t('ost.until', { time: tashkentClock(now) }) : null, off ? t(day.workday === false ? 'ost.days.rest' : 'ost.days.noCalls') : null].filter(Boolean).join(' · ');
              return (
                <tr key={day.date} data-off={off || undefined} data-date={day.date}>
                  <th scope="row"><span className={styles.dayName}>{ddmmyyyy(day.date)}</span><span className={styles.daySub}>{sub}</span></th>
                  {off ? COLUMNS.slice(1).map((column) => <td key={column}>—</td>) : (
                    <>
                      <td>{day.attempts}</td>
                      <td>{day.confirmed}</td>
                      <td>{rateOf(day.approveRate, day.confirmed, day.valid)}</td>
                      <td>{minutes(day.firstCallMedianMinutes)}</td>
                      <td>{countOf(day.received)}</td>
                      <td>{countOf(day.refused)}</td>
                      <td>{countOf(day.open)}</td>
                      <td>{finished(day) ? rateOf(day.saleRate, day.received, finished(day)) : day.saleRate === null ? '—' : rateOf(day.saleRate, null, null)}</td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
          {list.length > 1 && totals ? (
            <tfoot>
              <tr>
                <th scope="row">{t('ost.days.total', { days: list.length })}</th>
                <td>{stats?.attempts ?? totals.attempts}</td>
                <td>{stats?.confirmed ?? totals.confirmed}</td>
                <td>{rateOf(stats?.approveRate ?? null, stats?.confirmed ?? totals.confirmed, stats?.validLeads ?? totals.valid)}</td>
                <td>{minutes(stats?.firstCallMedianMinutes ?? null)}</td>
                <td>{countOf(stats?.delivered ?? totals.received)}</td>
                <td>{countOf(stats?.refused ?? totals.refused)}</td>
                <td>{countOf(totals.open)}</td>
                <td>{rateOf(stats?.saleRate ?? null, stats?.delivered ?? totals.received, finished({ received: stats?.delivered ?? totals.received, refused: stats?.refused ?? totals.refused }))}</td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
      {days?.fallback ? <p className={styles.note} data-testid="operator-stats-days-fallback"><Info aria-hidden />{t('ost.days.fallback')}</p> : null}
    </>
  );
}
