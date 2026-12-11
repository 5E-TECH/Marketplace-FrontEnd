import { useTranslation } from '../../../shared/i18n/useTranslation';
import { barWidth, num, pct, share } from '../lib/format';
import { ddmmyyyy, isSingleDay, periodLength, rangeText, type Period } from '../lib/period';
import type { MetricsRow } from '../model/metricsTypes';
import { SectionCard } from './MetricsParts';
import styles from './FlowBlock.module.css';

type Tone = 'nav' | 'muted' | 'success' | 'danger';

interface FlowRow {
  key: string;
  label: string;
  sub: string;
  count: number;
  width: number;
  rate: number | null;
  tone: Tone;
}

interface FlowBlockProps {
  totals: MetricsRow;
  period: Period;
  today: string;
  /** «Navbatdagi 14 va brondagi 9 lid…» — faqat bugun uchun («Hozir» bloki sonlari). */
  waiting: { queue: number; booked: number } | null;
  id: string;
}

/**
 * Lidlar oqimi (admin-panel, nazoratchi-panel): natija kiritilgan → yaroqli → tasdiqlangan → aloqa bo'lmadi, pastda
 * davrda yakunlangan posilkalar. Sonlar va foizlar — BE-46 jami qatoridan; chiziq uzunligi — shu qatordagi ulush.
 */
export function FlowBlock({ totals, period, today, waiting, id }: FlowBlockProps) {
  const { t } = useTranslation();
  const single = isSingleDay(period);
  const isToday = single && period.to === today;
  const finished = totals.delivered + totals.refused;
  const leads = totals.leads ?? 0;
  const valid = totals.validLeads ?? 0;

  const title = isToday
    ? t('dsh.flow.titleToday', { leads: num(leads), confirmed: num(totals.confirmed) })
    : single
      ? t('dsh.flow.titleDay', { date: ddmmyyyy(period.to), leads: num(leads), confirmed: num(totals.confirmed) })
      : t('dsh.flow.titleRange', { days: periodLength(period.from, period.to), confirmed: num(totals.confirmed), valid: num(valid) });
  const sub = isToday && waiting
    ? <>{t('dsh.flow.subToday', { queue: waiting.queue, booked: waiting.booked })} <span className={styles.taklif}>{t('dsh.flow.taklif')}</span></>
    : <>{t('dsh.flow.subRange', { range: rangeText(period.from, period.to) })} <span className={styles.taklif}>{t('dsh.flow.taklif')}</span></>;

  const leadRows: FlowRow[] = [
    { key: 'leads', label: t('dsh.flow.leads'), sub: t(isToday ? 'dsh.flow.leads.today' : 'dsh.flow.leads.range'), count: leads, width: leads > 0 ? 100 : 0, rate: null, tone: 'nav' },
    {
      key: 'valid', label: t('dsh.flow.valid'),
      sub: t('dsh.flow.valid.sub', { leads: num(leads), invalid: num(totals.invalid), duplicates: num(totals.duplicates) }),
      count: valid, width: barWidth(valid, leads), rate: totals.validLeadRate, tone: 'nav',
    },
    { key: 'confirmed', label: t('dsh.flow.confirmed'), sub: t('dsh.flow.confirmed.sub'), count: totals.confirmed, width: barWidth(totals.confirmed, leads), rate: totals.approveRate, tone: 'nav' },
    { key: 'noContact', label: t('dsh.flow.noContact'), sub: t('dsh.flow.noContact.sub'), count: totals.noContact ?? 0, width: barWidth(totals.noContact ?? 0, leads), rate: totals.lostLeadRate, tone: 'muted' },
  ];
  const parcelRows: FlowRow[] = [
    { key: 'delivered', label: t('dsh.flow.delivered'), sub: t('dsh.flow.delivered.sub'), count: totals.delivered, width: barWidth(totals.delivered, finished), rate: totals.saleRate, tone: 'success' },
    { key: 'refused', label: t('dsh.flow.refused'), sub: t('dsh.flow.refused.sub'), count: totals.refused, width: barWidth(totals.refused, finished), rate: share(totals.refused, finished), tone: 'danger' },
  ];

  const list = (rows: FlowRow[]) => (
    <ul className={styles.list}>
      {rows.map((row) => (
        <li key={row.key} className={styles.row} data-testid={`flow-${row.key}`}>
          <span className={styles.label}>
            <span className={styles.name}>{row.label}</span>
            <span className={styles.sub}>{row.sub}</span>
          </span>
          <span className={styles.track} role="img" aria-label={t('dsh.flow.bar', { label: row.label, count: num(row.count) })}>
            <span className={styles.bar} data-tone={row.tone} style={{ width: `${row.width}%` }} />
          </span>
          <span className={styles.count}>{num(row.count)}</span>
          <span className={styles.rate}>{row.rate === null ? '' : pct(row.rate)}</span>
        </li>
      ))}
    </ul>
  );

  return (
    <SectionCard id={id} title={title} sub={sub} className={styles.card} testId="flow-block">
      {list(leadRows)}
      <p className={styles.parcels}>{t(isToday ? 'dsh.flow.parcelsToday' : 'dsh.flow.parcelsRange')}</p>
      {list(parcelRows)}
    </SectionCard>
  );
}
