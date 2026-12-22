import { Calendar, ChartColumn, Headset, RefreshCw, RotateCw, TriangleAlert } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ddmmyyyy } from '../../features/adminMetrics/lib/period';
import { usePeriod } from '../../features/adminMetrics/lib/usePeriod';
import { PeriodPicker } from '../../features/adminMetrics/ui/PeriodPicker';
import { ATTEMPTS_LIMIT } from '../../features/operator/api/operatorStatsApi';
import { useOperatorStatsAttemptsQuery, useOperatorStatsDaysQuery, useOperatorStatsViewQuery } from '../../features/operator/api/operatorStatsQueries';
import { consistentBase, hasStatsActivity, outcomeBreakdown, percentText, salesBonusCounted, type OutcomeBreakdown } from '../../features/operator/lib/operatorStatsView';
import type { OperatorStatsView } from '../../features/operator/model/operatorStatsTypes';
import { OperatorPhoneStub } from '../../features/operator/ui/OperatorPhoneStub';
import type { TranslationKey } from '../../shared/i18n/translations';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDate } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { useNow } from '../../shared/lib/useNow';
import { LoadError } from '../../shared/ui/LoadError/LoadError';
import { formatMoney } from '../../shared/ui/MoneyText/formatMoney';
import { usePageHeaderSlot } from '../../shared/ui/PageHeader/pageTitle';
import { BonusDialog } from './components/BonusDialog';
import { PeriodCard } from './components/PeriodCard';
import { Tile, TileGrid, UpsellTiles } from './components/StatsParts';
import { StatsTabs } from './components/StatsTabs';
import styles from './OperatorStatsPage.module.css';

type Translate = ReturnType<typeof useTranslation>['t'];

/**
 * «Statistikam» (operator-statistikam, №106; OPR-7, BE-28 TC3): «Bugun» bloki doim jonli (har daqiqa), bugungi
 * natijalar taqsimoti va hisob asosi, tanlangan davr (sukut — oxirgi 7 kun) va kunlar jadvali. Backend:
 * `GET /operator/stats`, `GET /operator/attempts`; taklif — kunlar (`/operator/stats/days`) va sanoq maydonlari.
 * Telefonda — ish joyi qopqog'i va «Bugun» ko'rsatkichlari (operator-statistikam.mobil). Desktopda tepada
 * «Ko‘rsatkichlar · Sifat baholarim» tablari (FE-64).
 */
export default function OperatorStatsPage() {
  const phone = useMediaQuery('(max-width: 767.98px)');
  return phone ? <PhoneView /> : <DesktopView />;
}

function DesktopView() {
  const { t } = useTranslation();
  const now = useNow();
  const headerSlot = usePageHeaderSlot();
  const { period, today, setPeriod } = usePeriod('last7');
  const todayStats = useOperatorStatsViewQuery(today, today);
  const attempts = useOperatorStatsAttemptsQuery(today, today);
  const periodStats = useOperatorStatsViewQuery(period.from, period.to);
  const days = useOperatorStatsDaysQuery(period.from, period.to);
  const [bonusOpen, setBonusOpen] = useState(false);

  const breakdown = attempts.data ? outcomeBreakdown(attempts.data.items) : null;
  const complete = Boolean(attempts.data && attempts.data.total <= attempts.data.items.length);
  const stats = todayStats.data;
  // Yangi operator: bugun ham, davrda ham urinish va bonus harakati yo'q.
  const periodData = periodStats.data;
  const fresh = Boolean(stats && periodData && !hasStatsActivity(stats) && !hasStatsActivity(periodData));

  const picker = (
    <PeriodPicker period={period} today={today} onChange={setPeriod} icon={headerSlot ? undefined : Calendar} />
  );

  return (
    <div className={styles.page} data-testid="operator-stats-page">
      <StatsTabs current="stats" />
      {headerSlot ? createPortal(picker, headerSlot) : <div className={styles.toolbar}>{picker}</div>}
      <TodayCard
        t={t}
        today={today}
        now={now}
        stats={stats}
        breakdown={complete ? breakdown : null}
        loading={todayStats.isPending}
        error={todayStats.isError ? todayStats.error : null}
        updatedAt={todayStats.dataUpdatedAt}
        onRetry={() => void todayStats.refetch()}
        onBonus={() => setBonusOpen(true)}
      />
      <div className={styles.row}>
        {fresh ? (
          <section className={`${styles.card} ${styles.grow}`} aria-labelledby="stats-empty">
            <div className={styles.empty} data-testid="operator-stats-empty">
              <span className={styles.emptyIcon} aria-hidden><ChartColumn /></span>
              <h2 id="stats-empty">{t('ost.empty.title')}</h2>
              <p>{t('ost.empty.text')}</p>
              <div className={styles.emptyActions}>
                <Link to="/operator" className={styles.primary}><Headset aria-hidden />{t('oqc.empty.toWorkspace')}</Link>
              </div>
            </div>
          </section>
        ) : (
          <OutcomeCard t={t} attemptsTotal={attempts.data?.total ?? null} breakdown={breakdown} complete={complete} loading={attempts.isPending} error={attempts.isError && !attempts.data ? attempts.error : null} onRetry={() => void attempts.refetch()} confirmed={stats?.confirmed ?? null} approveRate={stats?.approveRate ?? null} />
        )}
        <BasisCard t={t} />
      </div>
      {fresh ? null : (
        <PeriodCard
          period={period}
          today={today}
          now={now}
          stats={periodStats.data}
          statsError={periodStats.isError && !periodStats.data ? periodStats.error : null}
          onStatsRetry={() => void periodStats.refetch()}
          days={days.data}
          daysLoading={days.isPending}
          daysError={days.isError && !days.data ? days.error : null}
          onDaysRetry={() => void days.refetch()}
        />
      )}
      {bonusOpen && stats ? <BonusDialog stats={stats} label={t('ost.today')} onClose={() => setBonusOpen(false)} /> : null}
    </div>
  );
}

interface TodayCardProps {
  t: Translate;
  today: string;
  now: number;
  stats: OperatorStatsView | undefined;
  breakdown: OutcomeBreakdown | null;
  loading: boolean;
  error: unknown;
  updatedAt: number;
  onRetry: () => void;
  onBonus: () => void;
}

/** «Bugun · 14.01.2027, 14:37 gacha»: 6 ko'rsatkich, har daqiqada yangilanadi; ulanish uzilsa — oxirgi sonlar qoladi. */
function TodayCard({ t, today, now, stats, breakdown, loading, error, updatedAt, onRetry, onBonus }: TodayCardProps) {
  const stale = Boolean(error) && Boolean(stats);
  const leads = stats?.leads ?? breakdown?.leads ?? null;
  // «9 / 22 yaroqli lid» — maxraj backend foizi bilan mos kelsagina (aks holda izohda boshqa son chiqmasin).
  const valid = stats ? consistentBase(stats.confirmed, stats.validLeads ?? breakdown?.valid, stats.approveRate) : null;
  return (
    <section className={styles.card} aria-labelledby="stats-today" aria-busy={loading || undefined} data-testid="operator-stats-today">
      <div className={styles.cardHead}>
        <h2 id="stats-today">{t('ost.today')} <span className={styles.headSub}>{t('ost.todayUntil', { date: ddmmyyyy(today), time: tashkentClock(now) })}</span></h2>
        {stale ? (
          <span className={styles.live} data-tone="warning" role="status">
            <TriangleAlert aria-hidden />{t('ost.staleShort', { time: tashkentClock(updatedAt) })}
            <button type="button" className={styles.linkButton} onClick={onRetry}><RefreshCw aria-hidden />{t('ost.refresh')}</button>
          </span>
        ) : stats ? (
          <span className={styles.live}><RotateCw aria-hidden />{t('ost.live')} · <strong>{tashkentClock(updatedAt || now)}</strong></span>
        ) : null}
      </div>
      {stale ? (
        <div className={styles.staleNote} role="alert" data-testid="operator-stats-stale">
          <strong>{t('ost.staleTitle')}</strong>
          <span>{t('ost.staleText', { time: tashkentClock(updatedAt), now: tashkentClock(now) })}</span>
        </div>
      ) : null}
      {loading ? (
        <>
          <p className={styles.loading} role="status"><span className={styles.ring} aria-hidden />{t('oqc.loading')}</p>
          <TileGrid>{Array.from({ length: 6 }, (_, index) => <Tile key={index} label="" skeleton />)}</TileGrid>
        </>
      ) : !stats ? (
        <LoadError variant="row" error={error} onRetry={onRetry} title={t('ost.error.title')} />
      ) : (
        <TileGrid>
          <Tile label={t('ost.kpi.attempts')} value={String(stats.attempts)} sub={stats.attempts === 0 ? t('ost.sub.noCalls') : leads === null ? t('ost.sub.attempts') : t('ost.sub.leads', { count: leads })} testId="kpi-attempts" />
          <Tile label={t('ost.kpi.confirmed')} value={String(stats.confirmed)} sub={stats.confirmed === 0 ? t('ost.sub.noOrders') : t('ost.sub.created')} testId="kpi-confirmed" />
          <Tile label={t('ost.kpi.approveRate')} value={percentText(stats.approveRate) ?? '—'} sub={stats.approveRate === null ? t('ost.sub.afterFirst') : valid === null ? t('ost.sub.approveBase') : t('ost.sub.valid', { confirmed: stats.confirmed, valid })} testId="kpi-approve" />
          <Tile label={t('ost.kpi.firstCall')} value={stats.firstCallMedianMinutes === null ? '—' : String(stats.firstCallMedianMinutes)} unit={stats.firstCallMedianMinutes === null ? undefined : t('ost.unit.min')} sub={stats.firstCallMedianMinutes === null ? t('ost.sub.afterFirst') : t('ost.sub.median')} testId="kpi-first" />
          <UpsellTiles t={t} stats={stats} onBonus={onBonus} />
        </TileGrid>
      )}
    </section>
  );
}

interface OutcomeCardProps {
  t: Translate;
  attemptsTotal: number | null;
  breakdown: OutcomeBreakdown | null;
  complete: boolean;
  confirmed: number | null;
  /** Backend tasdiq foizi — formula qatoridagi natija shu (sahifa o'zi hisoblamaydi). */
  approveRate: number | null;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
}

/** «38 urinishdan 9 tasi buyurtma bo‘ldi»: bugungi urinishlar natijasi va yaroqli lid hisobi. */
function OutcomeCard({ t, attemptsTotal, breakdown, complete, confirmed, approveRate, loading, error, onRetry }: OutcomeCardProps) {
  const headingId = useId();
  const max = Math.max(1, ...(breakdown?.rows.map((row) => row.count) ?? [1]));
  const confirmedCount = confirmed ?? breakdown?.rows[0].count ?? 0;
  const base = breakdown ? consistentBase(confirmedCount, breakdown.valid, approveRate) : null;
  return (
    <section className={`${styles.card} ${styles.grow}`} aria-labelledby={headingId} data-testid="operator-stats-outcomes">
      <div className={styles.cardHead}>
        <h2 id={headingId} className={styles.h16}>
          {attemptsTotal === null ? t('ost.outcomes.title') : t('ost.outcomes.heading', { attempts: attemptsTotal, confirmed: confirmedCount })}
        </h2>
        {breakdown ? <span className={styles.muted}>{t('ost.outcomes.leads', { count: breakdown.leads })}</span> : null}
      </div>
      {loading ? <p className={styles.loading} role="status"><span className={styles.ring} aria-hidden />{t('oqc.loading')}</p> : null}
      {error ? <LoadError variant="row" error={error} onRetry={onRetry} title={t('ost.error.title')} /> : null}
      {breakdown ? (
        <>
          <ul className={styles.bars} aria-label={t('ost.outcomes.label')}>
            {breakdown.rows.map((row) => (
              <li key={row.key} data-key={row.key}>
                <span>
                  {row.key === 'MISSED' ? <>{t('ost.outcome.missed')} <span className={styles.small}>· {t('oqc.answer.system')}</span></> : t(`opw.outcome.${row.key}` as TranslationKey)}
                </span>
                <span className={styles.bar} aria-hidden><span style={{ width: `${((row.count / max) * 100).toFixed(1)}%` }} /></span>
                <strong>{row.count}</strong>
              </li>
            ))}
          </ul>
          {!complete ? <p className={styles.muted} data-testid="outcomes-partial">{t('ost.outcomes.partial', { limit: ATTEMPTS_LIMIT })}</p> : null}
          <div className={styles.formula}>
            <span>{t('ost.formula.valid', { leads: breakdown.leads, invalid: breakdown.invalid, duplicates: breakdown.duplicates })} <strong>{breakdown.valid}</strong></span>
            {base !== null ? <span data-testid="outcomes-rate">{t('ost.formula.rate', { confirmed: confirmedCount, valid: base })} <strong>{percentText(approveRate)}</strong></span> : null}
          </div>
        </>
      ) : null}
    </section>
  );
}

const BASIS = ['attempts', 'approveRate', 'saleRate', 'upsell', 'firstCall', 'bonus'] as const;

/** «Hisob asosi»: har ko'rsatkich qanday hisoblanadi. */
function BasisCard({ t }: { t: Translate }) {
  return (
    <section className={`${styles.card} ${styles.basis}`} aria-labelledby="stats-basis">
      <h2 id="stats-basis" className={styles.h16}>{t('ost.basis.title')}</h2>
      <dl className={styles.basisList}>
        {BASIS.map((key) => (
          <div key={key}>
            <dt>{t(`ost.basis.${key}` as TranslationKey)}</dt>
            <dd>{t(`ost.basis.${key}Text` as TranslationKey)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Telefon (operator-statistikam.mobil): ish joyi kompyuterda; «Bugun» ko'rsatkichlari ro'yxat bo'lib. */
function PhoneView() {
  const { t } = useTranslation();
  const today = tashkentDate();
  const stats = useOperatorStatsViewQuery(today, today);
  const attempts = useOperatorStatsAttemptsQuery(today, today);
  const data = stats.data;
  const breakdown = attempts.data && attempts.data.total <= attempts.data.items.length ? outcomeBreakdown(attempts.data.items) : null;
  const valid = data ? consistentBase(data.confirmed, data.validLeads ?? breakdown?.valid, data.approveRate) : null;
  const rate = percentText(data?.approveRate);
  const rows: Array<[string, ReactNode]> = [
    [t('ost.kpi.attempts'), data ? data.attempts : '—'],
    [t('ost.kpi.confirmed'), data ? data.confirmed : '—'],
    [t('ost.kpi.approveRate'), rate ? (valid === null ? rate : <>{rate} <span className={styles.phoneMuted}>({data?.confirmed ?? 0} / {valid})</span></>) : '—'],
    [t('ost.phone.firstCall'), data?.firstCallMedianMinutes == null ? '—' : `${String(data.firstCallMedianMinutes)} ${t('ost.unit.min')}`],
    // Sotuv bonusi (BE-51): davrda hisoblanmagan bo'lsa «— so‘m» (operator-statistikam.mobil).
    [t('ost.kpi.bonus'), data && salesBonusCounted(data) ? `${formatMoney(data.salesBonus)} ${t('ost.unit.sum')}` : `— ${t('ost.unit.sum')}`],
  ];
  return (
    <OperatorPhoneStub note={t('ost.phone.note')} testId="operator-stats-phone">
      <section className={styles.phoneToday} aria-labelledby="stats-phone-today">
        <h2 id="stats-phone-today">{t('ost.today')}</h2>
        {stats.isError && !data ? <LoadError variant="row" error={stats.error} onRetry={() => void stats.refetch()} title={t('ost.error.title')} /> : (
          <dl>
            {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
        )}
      </section>
    </OperatorPhoneStub>
  );
}

