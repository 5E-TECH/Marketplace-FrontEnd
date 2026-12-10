import type { ReactNode } from 'react';
import { dayRows, daysOff, fullDay, percentOf, rangeLabel, shortDay, weekdayOf } from '../../../features/operatorProfile/lib/profileView';
import { PROFILE_PERIODS, type OperatorDayStats, type OperatorPeriodStats, type ProfilePeriod } from '../../../features/operatorProfile/model/operatorProfileTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { groupMoneyDigits } from '../../../shared/lib/money';
import { PillSelect } from '../../../shared/ui/PillSelect/PillSelect';
import styles from '../SupervisorOperatorProfilePage.module.css';

type Translate = ReturnType<typeof useTranslation>['t'];

const WEEKDAYS = ['opr.wd.0', 'opr.wd.1', 'opr.wd.2', 'opr.wd.3', 'opr.wd.4', 'opr.wd.5', 'opr.wd.6'] as const;
const num = (value: number | null | undefined) => (value == null ? '—' : groupMoneyDigits(String(value)));
const dash = <span className={styles.muted}>—</span>;

export interface WeekSectionProps {
  name: string;
  stats: OperatorPeriodStats | null;
  loading: boolean;
  period: ProfilePeriod;
  onPeriod: (period: ProfilePeriod) => void;
  ranges: Record<ProfilePeriod, { from: string; to: string }>;
  today: string;
  /** «14:37» — bugungi qator «payshanba · 14:37 gacha». */
  time: string;
  phone: boolean;
}

/** «41% (9 / 22)»; maxraj 0 — «—». */
function Ratio({ part, whole }: { part: number; whole: number }) {
  const { t } = useTranslation();
  const value = percentOf(part, whole);
  if (value === null) return dash;
  return <span className={styles.ratio}><strong>{`${value}%`}</strong> <span>{t('opr.week.ratio', { part: num(part), whole: num(whole) })}</span></span>;
}

const minutes = (t: Translate, value: number | null) => (value === null ? dash : t('so.d.minutes', { count: value }));

/**
 * «7 kunda N ta buyurtma tasdiqladi» (nazoratchi-operator-profili): har kun — shu kuni tasdiqlangan buyurtmalar va
 * ulardan mijoz oldi / olmadi, rad foizi; dam olish kuni «—»; pastda «Jami». Davr — oxirgi yoki oldingi 7 kun.
 * Telefonda — kun kartalari (sana + tasdiq foizi, 2 ustunli dl), jami qatorsiz.
 */
export function WeekSection({ name, stats, loading, period, onPeriod, ranges, today, time, phone }: WeekSectionProps) {
  const { t } = useTranslation();
  const range = ranges[period];
  const label = rangeLabel(range.from, range.to);
  const rows = dayRows(stats, range);
  const total = stats?.total ?? null;
  const off = daysOff(stats).map(shortDay);
  const confirmed = num(total?.confirmed);
  const weekday = (date: string) => t(WEEKDAYS[weekdayOf(date)]);
  const usable = (day: OperatorDayStats | null): day is OperatorDayStats => Boolean(day?.workday);

  if (phone) {
    return (
      <section className={styles.phoneBlock} aria-labelledby="opr-week" aria-busy={loading || undefined} data-order="week" data-testid="week-section">
        <div className={styles.phoneHead}>
          <h2 id="opr-week">{t('opr.week.titleShort', { count: confirmed })}</h2>
          <span className={styles.headSub}>{t('opr.week.subShort')}</span>
        </div>
        <ul className={styles.days} aria-label={t('opr.week.days')}>
          {rows.map(({ date, day }) => {
            const value = usable(day) ? percentOf(day.confirmed, day.valid) : null;
            return (
              <li key={date} data-testid="week-day">
                <span className={styles.daysTop}>
                  <strong>{fullDay(date)}</strong>
                  {day && !day.workday ? <span>{t('opr.week.off.short')}</span> : <strong>{value === null ? '—' : `${value}%`}</strong>}
                </span>
                {usable(day) ? (
                  <dl className={styles.daysGrid}>
                    <div><dt>{t('opr.m.attempts')}</dt><dd>{num(day.attempts)}</dd></div>
                    <div><dt>{t('opr.m.confirm')}</dt><dd>{`${num(day.confirmed)} / ${num(day.valid)}`}</dd></div>
                    <div><dt>{t('opr.m.first')}</dt><dd>{day.firstCallMedianMinutes === null ? '—' : t('so.d.minutes', { count: day.firstCallMedianMinutes })}</dd></div>
                    <div><dt>{t('opr.m.outcome')}</dt><dd>{`${num(day.received)} / ${num(day.refused)}`}</dd></div>
                  </dl>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>
    );
  }

  const sub = [t('opr.week.sub', { range: label }), off.length ? t('opr.week.off', { dates: off.join(', ') }) : null].filter(Boolean).join('; ');
  const cells = (day: OperatorDayStats): ReactNode[] => [
    num(day.attempts),
    num(day.confirmed),
    <Ratio key="approve" part={day.confirmed} whole={day.valid} />,
    minutes(t, day.firstCallMedianMinutes),
    num(day.received),
    num(day.refused),
    <Ratio key="rad" part={day.refused} whole={day.received + day.refused} />,
  ];

  return (
    <section className={styles.card} aria-labelledby="opr-week" aria-busy={loading || undefined} data-order="week" data-testid="week-section">
      <div className={styles.head}>
        <div className={styles.headText}>
          <h2 id="opr-week">{t('opr.week.title', { count: confirmed })}</h2>
          <span className={styles.headSub}>{sub}</span>
        </div>
        <div className={styles.headSide}>
          <PillSelect
            label={t('opr.period')}
            value={period}
            onChange={(value) => onPeriod(value as ProfilePeriod)}
            options={PROFILE_PERIODS.map((item) => ({ value: item, label: t(`opr.period.${item}`, { range: rangeLabel(ranges[item].from, ranges[item].to) }) }))}
          />
        </div>
      </div>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <caption>{t('opr.week.caption', { name, range: label })}</caption>
          <thead>
            <tr>
              <th scope="col">{t('opr.col.date')}</th>
              <th scope="col">{t('opr.col.attempts')}</th>
              <th scope="col">{t('opr.col.confirmed')}</th>
              <th scope="col">{t('opr.col.approve')}</th>
              <th scope="col">{t('opr.col.first')}</th>
              <th scope="col">{t('opr.col.received')}</th>
              <th scope="col">{t('opr.col.refused')}</th>
              <th scope="col">{t('opr.col.rad')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ date, day }) => {
              let note = weekday(date);
              if (day && !day.workday) note = t('opr.week.dayOff', { weekday: note });
              else if (date === today) note = t('opr.week.untilNow', { weekday: note, time });
              const values = usable(day) ? cells(day) : Array.from({ length: 7 }, () => dash);
              return (
                <tr key={date} data-testid="week-row">
                  <th scope="row"><span className={styles.day}><strong>{fullDay(date)}</strong><span>{note}</span></span></th>
                  {values.map((value, index) => <td key={index}>{value}</td>)}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td>{t('opr.week.total')}</td>
              {total ? (
                <>
                  <td>{num(total.attempts)}</td>
                  <td>{num(total.confirmed)}</td>
                  <td><Ratio part={total.confirmed} whole={total.valid} /></td>
                  <td>{minutes(t, total.firstCallMedianMinutes)}</td>
                  <td>{num(total.received)}</td>
                  <td>{num(total.refused)}</td>
                  <td><Ratio part={total.refused} whole={total.received + total.refused} /></td>
                </>
              ) : Array.from({ length: 7 }, (_, index) => <td key={index}>{dash}</td>)}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
