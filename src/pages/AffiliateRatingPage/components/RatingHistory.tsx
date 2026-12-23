import { useState } from 'react';
import { statsAxisPoint } from '../../../features/affiliate/lib/statsSummary';
import { RATING_CALC_TIME, RATING_METRICS, historySlots, isLow, metricOf, thresholdOf, type RatingMetric } from '../../../features/sellerRating/lib/ratingRules';
import type { RatingDay, RatingRules } from '../../../features/sellerRating/model/ratingTypes';
import { RatingLevelBadge } from '../../../features/sellerRating/ui/RatingBadges';
import { LEVEL_VIEW } from '../../../features/sellerRating/ui/ratingView';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { BarChart, type ChartPoint, type ChartTone } from '../../../shared/ui/Chart/BarChart';
import { ChartSegment } from '../../../shared/ui/Chart/ChartSegment';
import { ChartEmpty, ChartLoading } from '../../../shared/ui/Chart/ChartState';
import { ChartViewToggle, type ChartView } from '../../../shared/ui/Chart/ChartViewToggle';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import { METRIC_LABEL, dayText, limitText, lowMetricsText, pctText } from '../model/ratingText';
import q from '../../AffiliateQualityPage/AffiliateQualityPage.module.css';
import styles from '../AffiliateRatingPage.module.css';
import { CardMissing, RatingError } from './RatingStates';

interface RatingHistoryProps {
  phone: boolean;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  /** Server kunlik reytingni bermaydi (404 yoki eski javob). */
  missing: boolean;
  /** Server tarixi (yangisi birinchi, 30 kungacha; bo'shliq bo'lishi mumkin). */
  days: readonly RatingDay[];
  rules: RatingRules;
  today: string;
}

type Range = '14' | '30';

const TONE: Record<RatingMetric, ChartTone> = { valid: 'light', confirm: 'mid', sale: 'dark' };
/** Telefonda dastlab shuncha kun, qolgani — «Yana». */
const PHONE_DAYS = 7;
const PHONE_CHART = '(max-width: 767.98px)';
const percent = (value: number) => `${String(value)}%`;
const limitShort = (value: number | null) => (value === null ? '—' : percent(value));

/** Foiz katagi: chegaradan past — qizil (sababi `lowReasons`da). */
function RateCell({ day, metric }: { day: RatingDay; metric: RatingMetric }) {
  const value = metricOf(day, metric);
  return (
    <td data-num>
      <span className={q.rate} data-low={isLow(day, metric) || undefined}>{value === null ? <span className={q.dash}>—</span> : <b>{percent(value)}</b>}</span>
    </td>
  );
}

/**
 * «Reyting tarixi» (sotuvchi-reyting «tarix» holati): har kun uch ustun — yaroqli lid, tasdiq, sotilish foizi
 * («Statistika» grafigi naqshi, oxirgi 14 yoki 30 kalendar kuni; yozuvsiz kun — bo'sh katak), ostida jadval (telefonda —
 * kunlar ro'yxati). Har kun o'sha kunning chegaralari bilan baholanadi.
 */
export function RatingHistory({ phone, loading, error, onRetry, missing, days, rules, today }: RatingHistoryProps) {
  const { t } = useTranslation();
  const [range, setRange] = useState<Range>('14');
  const [view, setView] = useState<ChartView>('chart');
  const [expanded, setExpanded] = useState(false);
  const singleChart = useMediaQuery(PHONE_CHART);
  const slots = historySlots(days, Number(range));
  const newestFirst = slots.flatMap((slot) => (slot.rating ? [slot.rating] : [])).reverse();
  const listed = expanded ? newestFirst : newestFirst.slice(0, PHONE_DAYS);

  const series = RATING_METRICS.map((metric) => ({ key: metric, tone: TONE[metric], label: t(METRIC_LABEL[metric]) }));
  const points: ChartPoint[] = slots.map((slot) => ({
    ...statsAxisPoint(slot.day, today, t),
    values: { valid: slot.rating?.validRate ?? 0, confirm: slot.rating?.confirmRate ?? 0, sale: slot.rating?.saleRate ?? 0 },
  }));
  const ariaValues = slots
    .map(({ day, rating }) => (rating
      ? `${dayText(day)}: ${RATING_METRICS.map((metric) => `${t(METRIC_LABEL[metric])} ${pctText(metricOf(rating, metric))}`).join(', ')}`
      : `${dayText(day)}: ${t('srt.history.noDay')}`))
    .join('; ');
  const tooltip = (point: ChartPoint) => {
    const day = days.find((item) => item.day === point.key);
    if (!day) return <span className={styles.tip}><strong>{dayText(point.key)}</strong><span>{t('srt.history.noDay')}</span></span>;
    return (
      <span className={styles.tip}>
        <strong>{dayText(day.day)} · {t(LEVEL_VIEW[day.quality].key)}</strong>
        <span>{t('srt.kpi.leads')}: {formatMoney(day.leads)}</span>
        {RATING_METRICS.map((metric) => (
          <span key={metric}>{t(METRIC_LABEL[metric])}: {pctText(metricOf(day, metric))} ({limitText(t, thresholdOf(day.rules, metric))})</span>
        ))}
      </span>
    );
  };

  const head = (
    <div className={styles.historyHead}>
      <div className={q.cardTitle}>
        <h2 id="rating-history">{t('srt.history.title')}</h2>
        <span>{t('srt.history.caption', { time: RATING_CALC_TIME })}</span>
      </div>
      {days.length && !missing && !loading && !error ? (
        <div className={styles.historyControls}>
          <ChartSegment
            label={t('srt.history.range')}
            value={range}
            onChange={(next) => { setRange(next); setExpanded(false); }}
            options={[{ value: '14', label: t('srt.history.days', { count: 14 }) }, { value: '30', label: t('srt.history.days', { count: 30 }) }]}
          />
          {phone ? null : <ChartViewToggle value={view} onChange={setView} />}
        </div>
      ) : null}
    </div>
  );

  let body;
  if (loading) body = <ChartLoading />;
  else if (error) body = <RatingError onRetry={onRetry} testId="rating-history-error" />;
  else if (missing) body = <CardMissing text={t('srt.history.missing')} testId="rating-history-missing" />;
  else if (!days.length) body = <ChartEmpty title={t('srt.history.empty.title')} text={t('srt.history.empty.text', { time: RATING_CALC_TIME })} />;
  else {
    body = (
      <>
        {view === 'chart' || phone ? (
          <div className={styles.chart} data-testid="rating-chart" data-days={slots.length}>
            {singleChart ? null : (
              <ul className={styles.legend} data-testid="rating-legend">
                {RATING_METRICS.map((metric) => (
                  <li key={metric}>
                    <span className={styles.swatch} data-tone={TONE[metric]} aria-hidden />
                    {t(METRIC_LABEL[metric])}
                    <span className={styles.muted}>{limitText(t, thresholdOf(rules, metric))}</span>
                  </li>
                ))}
              </ul>
            )}
            <BarChart
              series={series}
              points={points}
              barWidth={range === '14' ? 10 : 6}
              formatValue={percent}
              formatTick={percent}
              tooltip={tooltip}
              slotTestId="rating-chart-day"
              ariaLabel={`${t('srt.history.chartLabel', { count: slots.length })}. ${ariaValues}`}
            />
          </div>
        ) : null}
        {phone ? (
          <>
            <ul className={styles.dayList} data-testid="rating-day-list">
              {listed.map((day) => {
                const low = lowMetricsText(t, day);
                return (
                  <li key={day.day} data-testid={`rating-day-${day.day}`} data-level={day.quality}>
                    <div className={styles.dayTop}>
                      <span className={styles.dayDate}>{dayText(day.day)}</span>
                      <RatingLevelBadge level={day.quality} />
                    </div>
                    <span className={styles.dayStats}>
                      {t('srt.history.dayLine', { leads: formatMoney(day.leads), valid: pctText(day.validRate), confirm: pctText(day.confirmRate), sale: pctText(day.saleRate) })}
                    </span>
                    {low ? <span className={styles.low}>{t('srt.history.lowLine', { metrics: low })}</span> : null}
                  </li>
                );
              })}
            </ul>
            {newestFirst.length > PHONE_DAYS ? (
              <div className={styles.moreRow}>
                <button type="button" className={q.button} onClick={() => setExpanded((value) => !value)} data-testid="rating-day-more">
                  {expanded ? t('srt.history.less') : t('srt.history.more', { count: newestFirst.length - PHONE_DAYS })}
                </button>
              </div>
            ) : null}
          </>
        ) : (
          <div className={q.tableWrap}>
            <table className={q.table} data-testid="rating-table">
              <caption>{t('srt.history.tableLabel', { count: slots.length })}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('srt.col.day')}</th>
                  <th scope="col">{t('srt.col.level')}</th>
                  <th scope="col" data-num>{t('srt.kpi.leads')}</th>
                  {RATING_METRICS.map((metric) => <th key={metric} scope="col" data-num>{t(METRIC_LABEL[metric])}</th>)}
                  <th scope="col" className={styles.colRules}>{t('srt.col.rules')}</th>
                </tr>
              </thead>
              <tbody>
                {newestFirst.map((day) => (
                  <tr key={day.day} data-testid={`rating-day-${day.day}`} data-level={day.quality}>
                    <td className={styles.dayCell}>{dayText(day.day)}</td>
                    <td><RatingLevelBadge level={day.quality} /></td>
                    <td data-num>{formatMoney(day.leads)}</td>
                    {RATING_METRICS.map((metric) => <RateCell key={metric} day={day} metric={metric} />)}
                    <td className={`${styles.colRules} ${styles.muted}`}>
                      {t('srt.col.rulesValue', {
                        valid: limitShort(day.rules.validPercent),
                        confirm: limitShort(day.rules.confirmPercent),
                        sale: limitShort(day.rules.salePercent),
                        min: day.rules.minLeads,
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </>
    );
  }

  return (
    <section className={q.card} aria-labelledby="rating-history" data-testid="rating-history">
      {head}
      {body}
    </section>
  );
}
