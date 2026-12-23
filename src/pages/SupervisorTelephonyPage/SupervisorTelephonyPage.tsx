import { CircleAlert, PhoneOff, Repeat, ShieldAlert, Trash2, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { useCallReportQuery } from '../../features/telephony/api/telephonyQueries';
import { isLowAnswer, rateText, reportNumberView, durationParts, type ReportNumberView } from '../../features/telephony/lib/telephonyRules';
import { CALL_REPORT_GROUPS, type CallReport, type CallReportGroup, type CallReportRow, type CallStats } from '../../features/telephony/model/telephonyTypes';
import { DASH, num } from '../../features/adminMetrics/lib/format';
import { ddmmyyyy, rangeText } from '../../features/adminMetrics/lib/period';
import { usePeriod } from '../../features/adminMetrics/lib/usePeriod';
import { KpiCard, KpiSkeleton, LoadingLine, MetricsError, PendingNote, SectionCard, TermText } from '../../features/adminMetrics/ui/MetricsParts';
import { PeriodPicker } from '../../features/adminMetrics/ui/PeriodPicker';
import shared from '../../features/adminMetrics/ui/metrics.module.css';
import reports from '../../features/adminMetrics/ui/reports.module.css';
import { useShellLayout } from '../../layouts/AppShell/useShellLayout';
import type { TranslationKey } from '../../shared/i18n/translations';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { formatUzPhone } from '../../shared/lib/phone';
import { Badge, type BadgeTone } from '../../shared/ui/Badge/Badge';
import { usePageHeaderSlot } from '../../shared/ui/PageHeader/pageTitle';
import styles from './SupervisorTelephonyPage.module.css';

/** Kesim URL da (`?kesim=kun`): sahifa yangilansa yoki havola ulashilsa saqlanadi. */
const GROUP_PARAM: Record<CallReportGroup, string> = { NUMBER: 'raqam', DAY: 'kun', OPERATOR: 'operator', CHANNEL: 'kanal' };
const groupOf = (value: string | null): CallReportGroup =>
  CALL_REPORT_GROUPS.find((group) => GROUP_PARAM[group] === value) ?? 'NUMBER';

const STATE_BADGE: Record<Exclude<ReportNumberView, 'active'>, { tone: BadgeTone; icon: LucideIcon; key: TranslationKey }> = {
  replaced: { tone: 'info', icon: Repeat, key: 'tlf.state.replaced' },
  deleted: { tone: 'muted', icon: Trash2, key: 'tlf.state.deleted' },
  spam: { tone: 'danger', icon: ShieldAlert, key: 'tlf.state.spam' },
  inactive: { tone: 'neutral', icon: PhoneOff, key: 'tlf.state.inactive' },
};

/** «1 daq 58 s», «42 s»; javob berilgan qo'ng'iroq yo'q — «—». */
function useDuration() {
  const { t } = useTranslation();
  return (seconds: number | null | undefined) => {
    if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return DASH;
    const { minutes, seconds: rest } = durationParts(seconds);
    // «2 daq 6 s» bir qatorda qoladi (telefon kartasida bo'linmasin).
    return (minutes > 0 ? t('tlf.dur.ms', { m: minutes, s: rest }) : t('tlf.dur.s', { s: rest })).replace(/ /g, '\u00a0');
  };
}

/** Qator nomi: raqam «+998 71 200 00 00», kun «09.12.2026», operator ismi, kanal nomi; raqamsiz — «Raqamni provayder tanlagan». */
function useRowLabel() {
  const { t } = useTranslation();
  return (group: CallReportGroup, row: CallReportRow): string => {
    if (group === 'NUMBER') return row.key ? formatUzPhone(row.key) : t('tlf.r.providerChosen');
    if (group === 'DAY') return row.key ? ddmmyyyy(row.key) : row.label;
    if (group === 'CHANNEL' && row.key && ['OFFICE', 'APP_VOIP', 'APP_BRIDGE'].includes(row.key)) return t(`tlf.r.channel.${row.key}` as TranslationKey);
    return row.label;
  };
}

/** Raqam holati belgilari (taklif maydoni `numberState`) va «Chegaradan past» (taklif `numberCheck`). */
function NumberBadges({ row, low }: { row: CallReportRow; low: boolean }) {
  const { t } = useTranslation();
  const view = row.numberState ? reportNumberView(row.numberState) : 'active';
  const badge = view === 'active' ? null : STATE_BADGE[view];
  if (!badge && !low) return null;
  return (
    <span className={styles.badges}>
      {badge ? <Badge tone={badge.tone} icon={badge.icon} testId={`tlf-state-${view}`}>{t(badge.key)}</Badge> : null}
      {low ? <Badge tone="warning" icon={TriangleAlert} testId="tlf-state-low">{t('tlf.r.low')}</Badge> : null}
      {view === 'replaced' && row.numberState?.replacedBy ? <span className={styles.replacedBy}>{t('tlf.state.replacedBy', { number: formatUzPhone(row.numberState.replacedBy) })}</span> : null}
    </span>
  );
}

/**
 * Nazoratchi «Telefoniya hisoboti» (nazoratchi-telefoniya-hisoboti №133; TZ TEL-15, TEL-6): tanlangan davrdagi
 * qo'ng'iroqlar, javob foizi, o'rtacha suhbat — raqam, kun, operator va kanal kesimida (`GET /calls/report`).
 * Javob foizi chegaradan past raqam va raqam holati (spam, almashtirilgan) — taklif maydonlari; server bermasa
 * jadval ularsiz, ostida izoh. Taxta chizilmagan — E uslubidagi nazoratchi hisobotlari kabi.
 */
export default function SupervisorTelephonyPage() {
  const { t } = useTranslation();
  const headerSlot = usePageHeaderSlot();
  const { period, today, setPeriod } = usePeriod('last7');
  const [params, setParams] = useSearchParams();
  const group = groupOf(params.get('kesim'));
  const query = useCallReportQuery({ from: period.from, to: period.to, groupBy: group });
  const phone = useShellLayout() === 'phone';
  const duration = useDuration();
  const range = rangeText(period.from, period.to);
  // Eski kesim javobi (keepPreviousData) yangisi kelguncha ko'rinadi — lekin boshqa kesim qatorlari bilan aralashmaydi.
  const report = query.data && query.data.groupBy === group ? query.data : null;
  const totals = query.data?.totals ?? null;

  const selectGroup = (next: CallReportGroup) => {
    const search = new URLSearchParams(window.location.search);
    if (next === 'NUMBER') search.delete('kesim');
    else search.set('kesim', GROUP_PARAM[next]);
    setParams(search, { replace: true });
  };

  const picker = <PeriodPicker period={period} today={today} onChange={setPeriod} />;
  const kpiNames: TranslationKey[] = ['tlf.kpi.calls', 'tlf.kpi.rate', 'tlf.kpi.duration', 'tlf.kpi.missed'];

  let kpis: ReactNode;
  if (totals) {
    const missed = totals.noAnswer + totals.busy + totals.unreachable;
    kpis = (
      <div className={shared.kpiGrid} data-testid="tlf-kpis">
        <KpiCard testId="tlf-kpi-calls" label={t('tlf.kpi.calls')} value={num(totals.calls)} sub={t('tlf.kpi.callsSub', { reached: num(totals.reached) })} />
        <KpiCard testId="tlf-kpi-rate" label={t('tlf.kpi.rate')} value={rateText(totals.answerRate)} sub={t('tlf.kpi.rateSub', { answered: num(totals.answered), reached: num(totals.reached) })} />
        <KpiCard testId="tlf-kpi-duration" label={t('tlf.kpi.duration')} value={duration(totals.averageDurationSeconds)} sub={t('tlf.kpi.durationSub')} />
        <KpiCard testId="tlf-kpi-missed" label={t('tlf.kpi.missed')} value={num(missed)} sub={t('tlf.kpi.missedSub', { noAnswer: num(totals.noAnswer), busy: num(totals.busy), unreachable: num(totals.unreachable) })} />
      </div>
    );
  } else {
    kpis = <div className={shared.kpiGrid} aria-busy="true">{kpiNames.map((key) => <KpiSkeleton key={key} label={t(key)} withTarget={false} />)}</div>;
  }

  const tabs = (
    <div className={reports.tabs} role="tablist" aria-label={t('tlf.r.groups')}>
      {CALL_REPORT_GROUPS.map((item) => (
        <button
          key={item}
          type="button"
          role="tab"
          className={reports.tab}
          aria-selected={item === group}
          onClick={() => selectGroup(item)}
          data-testid={`tlf-group-${item}`}
        >
          {t(`tlf.r.group.${item}` as TranslationKey)}
        </button>
      ))}
    </div>
  );

  let body: ReactNode;
  if (query.isError && !query.data) {
    body = <MetricsError error={query.error} onRetry={() => void query.refetch()} />;
  } else {
    body = (
      <>
        {kpis}
        {tabs}
        <SectionCard
          id="tlf-report-title"
          title={t(`tlf.r.title.${group}` as TranslationKey)}
          sub={t(group === 'DAY' ? 'tlf.r.subDay' : 'tlf.r.sub', { range })}
          testId="tlf-report"
        >
          {report ? <ReportBody report={report} group={group} phone={phone} range={range} /> : <LoadingLine />}
        </SectionCard>
      </>
    );
  }

  return (
    <div className={styles.page} data-testid="supervisor-telephony">
      {headerSlot ? createPortal(picker, headerSlot) : null}
      <div className={styles.topRow}>
        {headerSlot ? null : picker}
        <span className={styles.note}>{t('tlf.r.note', { range })}</span>
      </div>
      {query.isError && query.data ? (
        <div className={shared.alert} role="alert" data-testid="tlf-refresh-error">
          <CircleAlert aria-hidden />
          <div><p className={shared.bannerText}><strong>{t('dsh.error.title')}</strong></p></div>
        </div>
      ) : null}
      {body}
    </div>
  );
}

function ReportBody({ report, group, phone, range }: { report: CallReport; group: CallReportGroup; phone: boolean; range: string }) {
  const { t } = useTranslation();
  const label = useRowLabel();
  const duration = useDuration();
  const check = report.numberCheck ?? null;
  const numbers = group === 'NUMBER';
  // Real server taklif maydonlarini bermasa: holat ustuni o'rnida izoh (soxta «faol» ko'rsatilmaydi).
  const stateKnown = numbers && report.numberCheck !== undefined && report.rows.every((row) => row.numberState !== undefined);
  const lowOf = (row: CallReportRow) => numbers && row.key !== null && isLowAnswer(row, check);

  if (report.totals.calls === 0) {
    return (
      <div className={shared.stateBody} data-testid="tlf-empty">
        <span className={shared.stateIcon} aria-hidden><PhoneOff /></span>
        <p className={shared.stateTitle}>{t('tlf.r.empty')}</p>
        <p className={shared.stateText}>{t('tlf.r.emptyText')}</p>
      </div>
    );
  }

  const missedText = (stats: CallStats) => `${num(stats.noAnswer)} · ${num(stats.busy)} · ${num(stats.unreachable)}`;
  const title = t(`tlf.r.title.${group}` as TranslationKey);

  const list = phone ? (
    <ul className={reports.cards} data-testid="tlf-rows">
      {report.rows.map((row) => {
        const low = lowOf(row);
        return (
          <li key={row.key ?? 'none'} data-testid="tlf-row" data-key={row.key ?? ''}>
            <div className={styles.cardHead}>
              <span className={styles.cardName}>{label(group, row)}</span>
              <span className={styles.cardRate} data-danger={low || undefined} data-testid="tlf-row-rate">{rateText(row.answerRate)}</span>
            </div>
            {numbers && stateKnown ? <NumberBadges row={row} low={low} /> : null}
            <span className={styles.cardSub}>{t('tlf.r.rowSub', { calls: num(row.calls), reached: num(row.reached), duration: duration(row.averageDurationSeconds) })}</span>
          </li>
        );
      })}
      <li data-total data-testid="tlf-total">
        <div className={styles.cardHead}>
          <span className={styles.cardName}>{t('tlf.r.total')}</span>
          <span className={styles.cardRate}>{rateText(report.totals.answerRate)}</span>
        </div>
        <span className={styles.cardSub}>{t('tlf.r.rowSub', { calls: num(report.totals.calls), reached: num(report.totals.reached), duration: duration(report.totals.averageDurationSeconds) })}</span>
      </li>
    </ul>
  ) : (
    <div className={shared.tableWrap}>
      <table className={shared.table} data-testid="tlf-table">
        <caption>{t('tlf.r.caption', { title, range })}</caption>
        <thead>
          <tr>
            <th scope="col">{t(`tlf.r.group.${group}` as TranslationKey)}</th>
            {numbers && stateKnown ? <th scope="col">{t('tlf.r.col.state')}</th> : null}
            <th scope="col" data-num>{t('tlf.r.col.calls')}</th>
            <th scope="col" data-num>{t('tlf.r.col.reached')}</th>
            <th scope="col" data-num>{t('tlf.r.col.rate')}</th>
            <th scope="col" data-num>{t('tlf.r.col.missed')}</th>
            <th scope="col" data-num>{t('tlf.r.col.notReached')}</th>
            <th scope="col" data-num>{t('tlf.r.col.duration')}</th>
          </tr>
        </thead>
        <tbody>
          {report.rows.map((row) => {
            const low = lowOf(row);
            return (
              <tr key={row.key ?? 'none'} data-testid="tlf-row" data-key={row.key ?? ''} data-low={low || undefined}>
                <td><span className={shared.nameMain}>{label(group, row)}</span></td>
                {numbers && stateKnown ? <td><NumberBadges row={row} low={low} /></td> : null}
                <td data-num>{num(row.calls)}</td>
                <td data-num>{num(row.reached)}</td>
                <td data-num>
                  <span className={shared.ratio} data-danger={low || undefined}>
                    <span className={shared.ratioMain} data-testid="tlf-row-rate">{rateText(row.answerRate)}</span>
                    <span className={shared.ratioSub}>{num(row.answered)} / {num(row.reached)}</span>
                  </span>
                </td>
                <td data-num>{missedText(row)}</td>
                <td data-num>{num(row.notReached)}</td>
                <td data-num>{duration(row.averageDurationSeconds)}</td>
              </tr>
            );
          })}
          <tr data-total data-testid="tlf-total">
            <td>{t('tlf.r.total')}</td>
            {numbers && stateKnown ? <td /> : null}
            <td data-num>{num(report.totals.calls)}</td>
            <td data-num>{num(report.totals.reached)}</td>
            <td data-num>{rateText(report.totals.answerRate)}</td>
            <td data-num>{missedText(report.totals)}</td>
            <td data-num>{num(report.totals.notReached)}</td>
            <td data-num>{duration(report.totals.averageDurationSeconds)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );

  return (
    <>
      {list}
      {numbers && stateKnown && check && check.minAnswerPercent > 0 ? (
        <p className={shared.foot} data-testid="tlf-low-legend">{t('tlf.r.lowLegend', { percent: check.minAnswerPercent, calls: num(check.minCalls) })}</p>
      ) : null}
      {numbers && !stateKnown ? <PendingNote testId="tlf-state-missing">{t('tlf.r.stateMissing')}</PendingNote> : null}
      <p className={shared.foot}><TermText text={t('tlf.r.foot')} /></p>
    </>
  );
}
