import { ChevronDown, Maximize, Minimize } from 'lucide-react';
import { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import type { TranslationKey } from '../../shared/i18n/translations';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { formatMinutes, isLongMinutes } from '../../shared/lib/duration';
import { tashkentClock } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { usePageHeaderSlot } from '../../shared/ui/PageHeader/pageTitle';
import { useOperatorNamesQuery, useSupervisorMetricsQuery } from '../../features/adminMetrics/api/metricsQueries';
import { DASH, nameInitials, num, pct } from '../../features/adminMetrics/lib/format';
import { indicatorStatus } from '../../features/adminMetrics/lib/indicators';
import { isSingleDay, periodSearch, rangeText } from '../../features/adminMetrics/lib/period';
import { usePeriod } from '../../features/adminMetrics/lib/usePeriod';
import { isMissing, type MetricsRow } from '../../features/adminMetrics/model/metricsTypes';
import { finishedOf } from '../../features/adminMetrics/model/rowsView';
import { FlowBlock } from '../../features/adminMetrics/ui/FlowBlock';
import { Initials, KpiCard, KpiSkeleton, LoadingLine, MetricsError, MoreLink, PendingNote, RatioCell, SectionCard, StaleBanner } from '../../features/adminMetrics/ui/MetricsParts';
import { useNowView } from '../../features/adminMetrics/model/useNowView';
import { NowCards } from '../../features/adminMetrics/ui/NowBlock';
import { PeriodPicker } from '../../features/adminMetrics/ui/PeriodPicker';
import shared from '../../features/adminMetrics/ui/metrics.module.css';
import styles from './SupervisorDashboardPage.module.css';

/** Telefonda dastlab ko'rinadigan operatorlar soni. */
const PHONE_OPS = 5;

// «Katta ekran» (devor ekrani): brauzerning to'liq ekran rejimi.
function subscribeFullscreen(listener: () => void) {
  document.addEventListener('fullscreenchange', listener);
  return () => document.removeEventListener('fullscreenchange', listener);
}
const isFullscreen = () => Boolean(document.fullscreenElement);

/**
 * Nazoratchi «Boshqaruv paneli» (FE-22, nazoratchi-panel): «Hozir» (navbat, bron, operatorlar, qizil ro'yxat) — real
 * endpointlar (`/operator/queue-summary`, `/supervisor/red-list`); KPI, lidlar oqimi va operatorlar jadvali — taklif
 * `GET /supervisor/metrics` (BE-46 `/admin/metrics` nazoratchiga yopiq). Taklif 404 bo'lsa — «Hozir» ishlaydi, qolgani
 * «API kutilmoqda» kartasi.
 */
export default function SupervisorDashboardPage() {
  const { t } = useTranslation();
  const rootRef = useRef<HTMLDivElement>(null);
  const fullscreen = useSyncExternalStore(subscribeFullscreen, isFullscreen, () => false);
  const headerSlot = usePageHeaderSlot();
  const { period, today, setPeriod } = usePeriod('today');
  const day = useSupervisorMetricsQuery({ from: period.from, to: period.to, groupBy: 'DAY' });
  const ops = useSupervisorMetricsQuery({ from: period.from, to: period.to, groupBy: 'OPERATOR' });
  const roster = useOperatorNamesQuery(true, false);
  const now = useNowView();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const [allOps, setAllOps] = useState(false);

  const raw = day.data;
  const closed = isMissing(raw);
  const data = raw && !isMissing(raw) ? raw : null;
  const opsData = ops.data && !isMissing(ops.data) ? ops.data : null;
  const isToday = isSingleDay(period) && period.to === today;
  const search = periodSearch(period);
  const stale = day.isError && Boolean(raw);
  const failed = day.isError && !raw;
  const weekday = t(`opw.weekday.${new Date(`${today}T00:00:00Z`).getUTCDay()}` as TranslationKey).toLowerCase();
  const time = now.updatedAt ? tashkentClock(now.updatedAt) : DASH;

  // Tasdiq foizi o'sish tartibida (dizayn: «Tasdiq foizi o‘sish tartibida»); natija kiritmaganlar jadvalga kirmaydi.
  const operators = useMemo(
    () => [...(opsData?.rows ?? [])].filter((row) => (row.attempts ?? 0) > 0).sort((a, b) => (a.approveRate ?? 101) - (b.approveRate ?? 101)),
    [opsData],
  );
  const nameOf = (row: MetricsRow) => row.name ?? roster.data?.names.get(row.key) ?? `#${row.key}`;

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void rootRef.current?.requestFullscreen?.();
  };

  const kpiNames = ['dsh.kpi.firstCall', 'spn.kpi.validRate', 'dsh.kpi.approveRate', 'dsh.kpi.saleRate', 'spn.kpi.lostRate'] as const;
  const totals = data?.totals;
  // Maqsadlar ustma-ust: 6-oy (bo'lsa) va 12-oy; holat belgisi — 12-oy maqsadi bo'yicha.
  // Telefonda qisqa: «6-oy:», «12-oy:» va asos matnisiz (nazoratchi-panel.mobil).
  const target = (six: string | null, twelve: string) => [
    ...(six ? [{ label: t(phone ? 'spn.target.6short' : 'dsh.target.6'), value: six }] : []),
    { label: t(phone ? 'spn.target.12short' : 'dsh.target.12'), value: twelve },
  ];
  const sub = (text: string) => (phone ? undefined : text);

  const kpis = totals ? (
    <section className={styles.kpiSection} aria-labelledby={phone ? 'spn-kpi-title' : undefined}>
    {phone ? (
      <div>
        <h2 id="spn-kpi-title" className={shared.h2}>{t('spn.kpi.title')}</h2>
        <p className={shared.cardSub}>{t('spn.kpi.subPhone', { period: isToday ? t('dsh.period.today').toLowerCase() : rangeText(period.from, period.to) })}</p>
      </div>
    ) : null}
    <div className={styles.kpiGrid} data-testid="kpi-row">
      <KpiCard
        testId="kpi-firstCall"
        stacked
        label={t('dsh.kpi.firstCall')}
        value={isLongMinutes(totals.firstCallMedianMinutes) ? formatMinutes(t, totals.firstCallMedianMinutes) : num(totals.firstCallMedianMinutes)}
        unit={totals.firstCallMedianMinutes === null || isLongMinutes(totals.firstCallMedianMinutes) ? undefined : t('dsh.unit.min')}
        sub={sub(t('spn.kpi.firstCallSub'))}
        targets={target(t('spn.target.firstCall6'), t('dsh.target.firstCall'))}
        status={indicatorStatus('firstCall', totals.firstCallMedianMinutes)}
      />
      <KpiCard
        testId="kpi-validRate"
        stacked
        label={t('spn.kpi.validRate')}
        value={pct(totals.validLeadRate)}
        sub={sub(t('spn.kpi.validSub', { valid: num(totals.validLeads), leads: num(totals.leads) }))}
        targets={target(null, t('dsh.target.validRate'))}
        status={indicatorStatus('validRate', totals.validLeadRate)}
      />
      <KpiCard
        testId="kpi-approveRate"
        stacked
        label={t('dsh.kpi.approveRate')}
        value={pct(totals.approveRate)}
        sub={sub(t('spn.kpi.approveSub', { confirmed: num(totals.confirmed), valid: num(totals.validLeads) }))}
        targets={target(t('spn.target.approve6'), t('dsh.target.approveRate'))}
        status={indicatorStatus('approveRate', totals.approveRate)}
      />
      <KpiCard
        testId="kpi-saleRate"
        stacked
        label={t('dsh.kpi.saleRate')}
        value={pct(totals.saleRate)}
        sub={sub(finishedOf(totals) ? t('dsh.kpi.saleRate.sub', { delivered: num(totals.delivered), finished: num(finishedOf(totals)) }) : t('dsh.kpi.saleRate.zero'))}
        targets={target(t('spn.target.sale6'), t('dsh.target.saleRate'))}
        status={indicatorStatus('saleRate', totals.saleRate)}
      />
      <KpiCard
        testId="kpi-lostRate"
        stacked
        label={t('spn.kpi.lostRate')}
        value={pct(totals.lostLeadRate)}
        sub={sub(t('spn.kpi.lostSub', { count: num(totals.noContact), valid: num(totals.validLeads) }))}
        targets={target(null, t('dsh.target.lostRate'))}
        status={indicatorStatus('lostRate', totals.lostLeadRate)}
      />
    </div>
    </section>
  ) : null;

  const operatorsCard = (
    <SectionCard
      id="spn-ops"
      testId="spn-operators"
      className={styles.opsSlot}
      title={isToday ? t('spn.ops.titleToday') : t('spn.ops.titleRange', { range: rangeText(period.from, period.to) })}
      action={phone ? undefined : <MoreLink to={`/supervisor/operators?tab=report${search ? `&${search.slice(1)}` : ''}`}>{t('spn.ops.all')}</MoreLink>}
    >
      {!opsData ? <LoadingLine /> : !operators.length ? <p className={shared.muted}>{t('spn.ops.empty')}</p> : phone ? (
        // Telefon: ro'yxat, avval 5 operator, qolgani «Yana N ta operator» bilan ochiladi (nazoratchi-panel.mobil).
        <>
          <ul className={styles.opList}>
            {(allOps ? operators : operators.slice(0, PHONE_OPS)).map((row) => (
              <li key={row.key} className={styles.opItem} data-testid="spn-operator-row">
                <Initials text={nameInitials(nameOf(row))} />
                <span className={styles.opText}>
                  <Link className={shared.nameLink} to={`/supervisor/operators/${encodeURIComponent(row.key)}`}>{nameOf(row)}</Link>
                  <span className={styles.opSub}>{t('spn.ops.rowSub', { attempts: num(row.attempts), minutes: typeof row.firstCallMedianMinutes === 'number' ? formatMinutes(t, Math.round(row.firstCallMedianMinutes)) : DASH })}</span>
                </span>
                <span className={styles.opRate}>{pct(row.approveRate)}</span>
              </li>
            ))}
          </ul>
          {!allOps && operators.length > PHONE_OPS ? (
            <button type="button" className={styles.opMore} onClick={() => setAllOps(true)}>
              <ChevronDown aria-hidden />
              {t('spn.ops.more', { count: operators.length - PHONE_OPS })}
            </button>
          ) : null}
        </>
      ) : (
        <div className={shared.tableWrap}>
          <table className={shared.table} data-compact>
            <caption>{t('spn.ops.caption', { title: isToday ? t('spn.ops.titleToday') : t('spn.ops.titleRange', { range: rangeText(period.from, period.to) }) })}</caption>
            <thead>
              <tr>
                <th scope="col">{t('rep.o.col.operator')}</th>
                <th scope="col" data-num>{t('spn.ops.col.attempts')}</th>
                <th scope="col" data-num>{t('spn.ops.col.approve')}</th>
                <th scope="col" data-num>{t('spn.ops.col.firstCall')}</th>
              </tr>
            </thead>
            <tbody>
              {operators.map((row) => (
                <tr key={row.key} data-testid="spn-operator-row">
                  <td>
                    <span className={shared.person}>
                      <Initials text={nameInitials(nameOf(row))} />
                      <Link className={shared.nameLink} to={`/supervisor/operators/${encodeURIComponent(row.key)}`}>{nameOf(row)}</Link>
                    </span>
                  </td>
                  <td data-num>{num(row.attempts)}</td>
                  <td data-num><RatioCell large rate={row.approveRate} part={typeof row.worked === 'number' ? row.confirmed : null} whole={row.worked} /></td>
                  <td data-num>{typeof row.firstCallMedianMinutes === 'number' ? formatMinutes(t, Math.round(row.firstCallMedianMinutes)) : DASH}</td>
                </tr>
              ))}
              <tr data-total>
                <td>{t('spn.ops.total', { count: operators.length })}</td>
                <td data-num>{num(opsData.totals.attempts)}</td>
                <td data-num><RatioCell large rate={opsData.totals.approveRate} part={typeof opsData.totals.worked === 'number' ? opsData.totals.confirmed : null} whole={opsData.totals.worked} /></td>
                <td data-num>{typeof opsData.totals.firstCallMedianMinutes === 'number' ? formatMinutes(t, Math.round(opsData.totals.firstCallMedianMinutes)) : DASH}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
      <p className={shared.foot}>
        {phone && opsData
          ? t('spn.ops.footPhone', { rate: pct(opsData.totals.approveRate), part: num(opsData.totals.confirmed), whole: num(opsData.totals.worked ?? opsData.totals.validLeads) })
          : t('spn.ops.foot')}
      </p>
    </SectionCard>
  );

  const picker = <PeriodPicker period={period} today={today} onChange={setPeriod} />;

  return (
    <div ref={rootRef} className={styles.page} data-fullscreen={fullscreen || undefined} data-testid="supervisor-dashboard">
      {headerSlot ? createPortal(picker, headerSlot) : null}
      <div className={styles.topRow}>
        {headerSlot ? null : picker}
        <span className={styles.note}>
          {t('spn.note', { weekday, time })}
        </span>
        <button type="button" className={styles.bigScreen} onClick={toggleFullscreen} aria-pressed={fullscreen}>
          {fullscreen ? <Minimize aria-hidden /> : <Maximize aria-hidden />}
          {t(fullscreen ? 'spn.bigScreenExit' : 'spn.bigScreen')}
        </button>
      </div>
      {stale ? <StaleBanner updatedAt={day.dataUpdatedAt} /> : null}

      <NowCards now={now} redLink="/supervisor/red-list" />

      {closed ? (
        <SectionCard id="spn-closed" title={t('spn.closed.title')} testId="spn-closed">
          <PendingNote testId="supervisor-metrics-missing">{t('spn.closed.text')}</PendingNote>
        </SectionCard>
      ) : failed ? (
        <MetricsError error={day.error} onRetry={() => void day.refetch()} />
      ) : (
        <>
          {kpis ?? (
            <>
              <div className={styles.kpiGrid} aria-busy="true">{kpiNames.map((key) => <KpiSkeleton key={key} label={t(key)} />)}</div>
              <LoadingLine />
            </>
          )}
          <div className={styles.row}>
            {totals ? (
              <FlowBlock id="flow-title" totals={totals} period={period} today={today} waiting={now.view ? { queue: now.view.queue, booked: now.view.booked } : null} />
            ) : (
              <SectionCard id="flow-title" title={t('dsh.skeleton.flow')} className={styles.flowSlot}><span className={shared.skeletonLine} aria-hidden /></SectionCard>
            )}
            {operatorsCard}
          </div>
        </>
      )}
    </div>
  );
}
