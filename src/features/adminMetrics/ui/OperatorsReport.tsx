import { CalendarDays, Shield } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAppSelector } from '../../../app/store/hooks';
import { selectAuthUser } from '../../auth/model/authSlice';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatMinutes, isLongMinutes } from '../../../shared/lib/duration';
import { shortPersonName } from '../../../shared/lib/personName';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { useFraudIncidentsQuery } from '../../adminFraud/api/fraudQueries';
import { downloadOperatorKpi } from '../api/metricsApi';
import { useOperatorNamesQuery, usePlatformMetricsQuery, useSupervisorMetricsQuery } from '../api/metricsQueries';
import { operatorKpiCsv, operatorKpiFileName } from '../lib/operatorKpiCsv';
import { DASH, nameInitials, num, pct, share } from '../lib/format';
import { ddmmyyyy, isSingleDay, periodLength, presetRange, rangeText, type Period, type PeriodPreset } from '../lib/period';
import { isMissing, type MetricsRow } from '../model/metricsTypes';
import { finishedOf } from '../model/rowsView';
import { Initials, KpiCard, MetricsError, PendingNote, RatioCell, SectionCard, TermText } from './MetricsParts';
import { useNowView } from '../model/useNowView';
import { KpiRow, ReportEmpty, ReportLoading, type ReportExporter, type ToolbarInfo } from './ReportParts';
import shared from './metrics.module.css';
import styles from './reports.module.css';

interface OperatorsReportProps {
  period: Period;
  today: string;
  /**
   * Admin — BE-46 `/admin/metrics`, hodisa belgisi, KPI fayli serverdan (BE-79); nazoratchi — BE-55 `/supervisor/metrics`
   * (faqat o'z jamoasi), profil havolasi, KPI fayli shu qatorlardan (FE-54).
   */
  admin: boolean;
  toolbar: (info: ToolbarInfo) => ReactNode;
  /** Bo'sh davrda «Oxirgi 7 kun» / «Oxirgi 30 kun» tugmasi (.holatlar «Bo‘sh»): davrni kengaytiradi. */
  onPeriod?: (next: Period) => void;
}

/** Davrda ishlamagan operator qatori («Ravshan T. — —»). */
const idle = (key: string): MetricsRow => ({
  key, clicks: null, leads: null, invalid: null, duplicates: null, validLeads: null, noContact: null, attempts: null,
  confirmed: 0, delivered: 0, refused: 0, validLeadRate: null, approveRate: null, saleRate: null, lostLeadRate: null,
  firstCallMedianMinutes: null, averageCheck: null, affiliateIncome: null, epc: null, worked: null,
});

type DeskCount = 'attempts' | 'confirmed' | 'worked' | 'delivered' | 'refused';

/**
 * Operatorlar jamisi (FE-32): backend `totals` ish joyida lid olgan nazoratchilarning urinishlarini ham qo'shadi —
 * qo'shiladigan sanoqlardan ular ayiriladi, foizlar backend formulasi bilan qayta hisoblanadi. Birinchi qo'ng'iroq
 * medianasini ayirib bo'lmaydi: operatorlar urinishi yo'q bo'lsa «—», bo'lsa — backend medianasi.
 */
function withoutDesk(totals: MetricsRow | undefined, desk: readonly MetricsRow[]): MetricsRow | undefined {
  if (!totals || !desk.length) return totals;
  const minus = (field: DeskCount): number | null => {
    const value = totals[field];
    return typeof value === 'number' ? Math.max(0, value - desk.reduce((sum, row) => sum + (row[field] ?? 0), 0)) : null;
  };
  const [attempts, confirmed, worked, delivered, refused] = [minus('attempts'), minus('confirmed'), minus('worked'), minus('delivered') ?? 0, minus('refused') ?? 0];
  return {
    ...totals, attempts, confirmed: confirmed ?? 0, worked, delivered, refused,
    approveRate: typeof worked === 'number' ? share(confirmed ?? 0, worked) : totals.approveRate,
    saleRate: share(delivered, delivered + refused),
    firstCallMedianMinutes: attempts ? totals.firstCallMedianMinutes : null,
  };
}

/**
 * Operatorlar hisoboti (admin-hisobot-operatorlar): BE-46 `groupBy=OPERATOR` (BE-28 operator qoidalari) — urinish,
 * tasdiq (tasdiqlagan / ishlagan yaroqli — maxraj BE-55 `worked`), sotilish, «Mijoz olmadi», birinchi qo'ng'iroq.
 * Nazoratchi ham shu ko'rinishda ko'radi (FE-54, nazoratchi-hisobot chizilmagan — ega qarori bilan shu taxta): o'z
 * jamoasi qatorlari admin hisobotidagi shu operator qatori bilan bir xil (ikkalasi bitta SQL), hodisa belgisisiz.
 */
export function OperatorsReport({ period, today, admin, toolbar, onPeriod }: OperatorsReportProps) {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const query = { from: period.from, to: period.to, groupBy: 'OPERATOR' as const };
  const adminMetrics = usePlatformMetricsQuery(query, admin);
  const supervisorMetrics = useSupervisorMetricsQuery(query, !admin);
  const metrics = admin ? adminMetrics : supervisorMetrics;
  const roster = useOperatorNamesQuery(true, admin);
  const viewer = useAppSelector(selectAuthUser);
  const incidents = useFraudIncidentsQuery({ state: 'OPEN', rule: 'FAKE_CONFIRM', page: 1, limit: 100 }, admin);
  const now = useNowView();

  const raw = metrics.data;
  const closed = isMissing(raw);
  const data = raw && !isMissing(raw) ? raw : null;
  const isToday = isSingleDay(period) && period.to === today;
  const days = periodLength(period.from, period.to);
  const range = rangeText(period.from, period.to);
  // BE-55 nazoratchi qatoridagi `name` — to'liq ism («Temur Komilov»); jadvalda boshqa ismlar kabi qisqa («Temur K.»).
  const nameOf = (key: string) => {
    const name = data?.rows.find((row) => row.key === key)?.name;
    return name ? shortPersonName(name) : roster.data?.names.get(key) ?? `#${key}`;
  };

  const incidentOf = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of incidents.data?.items ?? []) if (item.operatorId && !map.has(item.operatorId)) map.set(item.operatorId, item.id);
    return map;
  }, [incidents.data]);

  // FE-32: ish joyida lid olgan nazoratchi — operatorlar qatoriga emas, alohida guruhga («Nazoratchilar — ish joyida»).
  const supervisors = useMemo(() => {
    const ids = new Set(roster.data?.supervisors ?? []);
    if (viewer?.role === 'SUPERVISOR') ids.add(String(viewer.id));
    return ids;
  }, [roster.data, viewer]);
  // Bugun: jamoadagi hali ishlamaganlar ham «—» bilan (dizayn «Ravshan T. va Marjona I. bugun kirmagan»).
  const { rows, deskRows } = useMemo(() => {
    const list = (data?.rows ?? []).filter((row) => !supervisors.has(row.key));
    if (isToday && roster.data) {
      const seen = new Set(list.map((row) => row.key));
      for (const id of roster.data.active) if (!seen.has(id) && !supervisors.has(id)) list.push(idle(id));
    }
    return { rows: list, deskRows: (data?.rows ?? []).filter((row) => supervisors.has(row.key)) };
  }, [data, roster.data, isToday, supervisors]);
  const idleNames = rows.filter((row) => row.attempts === null && !row.confirmed).map((row) => nameOf(row.key));
  const worked = rows.length - idleNames.length;

  // Jamoa hali biriktirilmagan nazoratchi (BE-55 `team: null`): hisobot o'rnida izoh, eksport yo'q.
  const noTeam = !admin && data?.team === null;
  // Operatorlar KPI fayli (OPR-7, BE-79 formati — ustunlar, «;», BOM, sonlar): admin — server fayli (auditga yoziladi);
  // nazoratchiga server eksporti hozir yopiq (faqat ADMIN/SUPERADMIN), shuning uchun fayl ekrandagi `/supervisor/metrics`
  // qatorlaridan brauzerda aynan shu formatda tuziladi (upsell ma'lumoti yo'q — bo'sh). Taklif
  // `GET /supervisor/metrics/operators/export` backendga qo'shilgach, nazoratchi ham `download` ga (server, audit) o'tadi —
  // docs/api-taklif/fe-54-nazoratchi-hisobot.md.
  const exporter: ReportExporter | null = data && !noTeam ? {
    name: t('rep.tab.operators'),
    count: data.rows.length,
    fileName: operatorKpiFileName(data.from, data.to),
    ...(admin
      ? { download: () => downloadOperatorKpi({ from: data.from, to: data.to }), note: t('nzh.export.adminNote') }
      : { build: () => operatorKpiCsv({ from: data.from, to: data.to, rows: data.rows, totals: data.totals, upsell: null }).csv, note: t('nzh.export.note') }),
  } : null;

  // Bo'sh davr: qisqa davrdan «Oxirgi 7 kun» ga, 7 kundan «Oxirgi 30 kun» ga (uzunrog'ida tugma yo'q).
  const widerPreset: PeriodPreset | null = days < 7 ? 'last7' : days < 30 ? 'last30' : null;
  const widen = onPeriod && widerPreset ? (
    <button type="button" className={shared.retry} onClick={() => onPeriod({ kind: widerPreset, ...presetRange(widerPreset, today) })} data-testid="report-widen">
      <CalendarDays aria-hidden />
      {t(widerPreset === 'last7' ? 'dsh.period.last7' : 'dsh.period.last30')}
    </button>
  ) : undefined;

  const failed = metrics.isError && !raw;
  const stale = metrics.isError && Boolean(raw);
  const labels = [t('rep.o.attempts'), t('rep.kpi.approve'), t('rep.kpi.sale'), isToday ? t('rep.o.online') : t('rep.o.refused'), t('rep.o.firstCall')];
  const minutes = (value: number | null | undefined) => (typeof value === 'number' ? formatMinutes(t, Math.round(value)) : DASH);
  const refusedRate = (row: MetricsRow) => share(row.refused, finishedOf(row));
  const approveFact = (row: MetricsRow) => (row.worked ? `${pct(row.approveRate)} · ${num(row.confirmed)} / ${num(row.worked)}` : pct(row.approveRate));
  const saleFact = (row: MetricsRow) => (finishedOf(row) ? `${pct(row.saleRate)} · ${num(row.delivered)} / ${num(finishedOf(row))}` : DASH);

  // Telefon kartasida ism bosh harflarsiz (admin-hisobot-operatorlar.mobil), jadvalda — bosh harflar bilan.
  const nameCell = (row: MetricsRow, initials = true, desk = false) => {
    const name = nameOf(row.key);
    const incident = admin ? incidentOf.get(row.key) : undefined;
    return (
      <span className={shared.person}>
        {initials ? <Initials text={nameInitials(name)} /> : null}
        <span className={shared.nameCell}>
          {desk && !admin ? <span>{name}</span> : (
            <Link className={shared.nameLink} to={admin ? `/admin/users/${encodeURIComponent(row.key)}` : `/supervisor/operators/${encodeURIComponent(row.key)}`}>{name}</Link>
          )}
          {desk ? <span className={styles.deskTag} data-testid="supervisor-tag">{t('nzw.report.tag')}</span> : null}
          {incident ? (
            <Link className={styles.incident} to={`/admin/fraud/incidents/${encodeURIComponent(incident)}`} data-testid="incident-open">
              <Shield aria-hidden />
              {t('rep.o.incident')}
            </Link>
          ) : null}
        </span>
      </span>
    );
  };

  const cells = (row: MetricsRow) => {
    const finished = finishedOf(row);
    const workedCount = row.worked ?? null;
    return (
      <>
        <td data-num>{num(row.attempts)}</td>
        <td data-num>{row.attempts === null && !row.confirmed ? DASH : num(row.confirmed)}</td>
        <td data-num><RatioCell rate={row.approveRate} part={workedCount === null ? null : row.confirmed} whole={workedCount} /></td>
        <td data-num>{finished ? <RatioCell rate={row.saleRate} part={row.delivered} whole={finished} /> : DASH}</td>
        <td data-num>{finished ? <RatioCell rate={refusedRate(row)} part={row.refused} whole={finished} /> : DASH}</td>
        <td data-num>{minutes(row.firstCallMedianMinutes)}</td>
        <td data-num>{DASH}</td>
        <td data-num>{DASH}</td>
      </>
    );
  };

  const columns = [
    t('rep.o.col.operator'), t('rep.o.col.attempts'), t('rep.o.col.confirmed'), t('rep.o.col.approve'), t('rep.o.col.sale'),
    t('rep.o.col.refused'), t('rep.o.col.firstCall'), t('rep.o.col.upsell'), t('rep.o.col.bonus'),
  ];
  const head = (
    <thead>
      <tr>{columns.map((label, index) => <th key={label} scope="col" data-num={index > 0 || undefined}>{label}</th>)}</tr>
    </thead>
  );
  // Yuklanish (.holatlar «Yuklanish — skelet»): «Operatorlar» kartasi, ustun nomlari darhol, qatorlar skelet.
  const loadingTable = (
    <SectionCard id="operators-title" title={t('rep.tab.operators')} sub={range} testId="operators-loading">
      {phone ? null : (
        <div className={shared.tableWrap}>
          <table className={shared.table} aria-hidden>
            {head}
            <tbody>
              {[0, 1, 2].map((line) => (
                <tr key={line}>{columns.map((label) => <td key={label}><span className={shared.skeletonLine} /></td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SectionCard>
  );

  const totals = useMemo(() => withoutDesk(data?.totals, deskRows), [data, deskRows]);
  const table = data && totals ? (
    <div className={shared.tableWrap}>
      <table className={`${shared.table} ${styles.sticky}`} data-testid="operators-table">
        <caption>{t('rep.o.caption')}</caption>
        {head}
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} data-selected={(admin && incidentOf.has(row.key)) || undefined} data-testid="operator-row">
              <td>{nameCell(row)}</td>
              {cells(row)}
            </tr>
          ))}
          <tr data-total data-testid="operators-total">
            {/* Jami — faqat operatorlar (FE-32): nazoratchi qatorlari ayirilgan, buni ochiq aytadi. */}
            <td>{isToday ? t('rep.o.totalToday', { count: worked }) : t('rep.o.total', { count: rows.length })}{deskRows.length ? <span className={styles.deskNote}>{t('nzw.report.totalWithDesk', { count: deskRows.length })}</span> : null}</td>
            {cells(totals)}
          </tr>
        </tbody>
        {deskRows.length ? (
          <tbody data-testid="supervisor-rows">
            <tr className={styles.deskGroup}>
              <th scope="rowgroup" colSpan={9}>{t('nzw.report.supervisors')} <span>{t('nzw.report.supervisorsHint')}</span></th>
            </tr>
            {deskRows.map((row) => (
              <tr key={row.key} data-testid="supervisor-row">
                <td>{nameCell(row, true, true)}</td>
                {cells(row)}
              </tr>
            ))}
          </tbody>
        ) : null}
      </table>
    </div>
  ) : null;

  const cards = data && totals ? (
    <>
      <ul className={styles.cards} data-testid="operators-cards">
        {rows.map((row) => (
          <li key={row.key} data-selected={(admin && incidentOf.has(row.key)) || undefined}>
            <div className={styles.cardHead}>
              {nameCell(row, false)}
              <span className={styles.cardAmount}>{t('rep.o.confirmedCount', { count: num(row.confirmed) })}</span>
            </div>
            {/* admin-hisobot-operatorlar.mobil (davr): Urinishlar · Tasdiq / Sotilish · Mijoz olmadi / Birinchi qo'ng'iroq · Bonus;
                .holatlar «Telefon, 390» (bugun): Urinishlar · Tasdiq / Birinchi qo'ng'iroq · Sotilish. */}
            <dl className={styles.facts}>
              <div><dt>{t('rep.o.col.attempts')}</dt><dd>{num(row.attempts)}</dd></div>
              <div><dt>{t('rep.o.col.approve')}</dt><dd>{approveFact(row)}</dd></div>
              {isToday ? (
                <>
                  <div><dt>{t('rep.o.col.firstCall')}</dt><dd>{minutes(row.firstCallMedianMinutes)}</dd></div>
                  <div><dt>{t('rep.o.col.sale')}</dt><dd>{saleFact(row)}</dd></div>
                </>
              ) : (
                <>
                  <div><dt>{t('rep.o.col.sale')}</dt><dd>{saleFact(row)}</dd></div>
                  <div><dt>{t('rep.o.col.refused')}</dt><dd>{finishedOf(row) ? `${pct(refusedRate(row))} · ${num(row.refused)}` : DASH}</dd></div>
                  <div><dt>{t('rep.o.col.firstCall')}</dt><dd>{minutes(row.firstCallMedianMinutes)}</dd></div>
                  <div><dt>{t('rep.o.col.bonus')}</dt><dd>{DASH}</dd></div>
                </>
              )}
            </dl>
          </li>
        ))}
        {deskRows.map((row) => (
          <li key={row.key} data-testid="supervisor-row">
            <div className={styles.cardHead}>
              {nameCell(row, false, true)}
              <span className={styles.cardAmount}>{t('rep.o.confirmedCount', { count: num(row.confirmed) })}</span>
            </div>
            <dl className={styles.facts}>
              <div><dt>{t('rep.o.col.attempts')}</dt><dd>{num(row.attempts)}</dd></div>
              <div><dt>{t('rep.o.col.approve')}</dt><dd>{pct(row.approveRate)}</dd></div>
            </dl>
          </li>
        ))}
      </ul>
      {/* Jami: davrda — «Jamoa · 12 operator / Tasdiq · sotilish / Mijoz olmadi / Birinchi qo'ng'iroq» (.mobil);
          bugun — «Jamoa / Tasdiq / Birinchi qo'ng'iroq» (.holatlar «Telefon, 390»). */}
      <dl className={styles.totals} data-testid="operators-total">
        {isToday ? (
          <>
            <div><dt>{t('rep.o.team')}</dt><dd>{t('rep.o.attemptsCount', { count: num(totals.attempts) })}</dd></div>
            <div><dt>{t('rep.o.col.approve')}</dt><dd>{approveFact(totals)}</dd></div>
          </>
        ) : (
          <>
            <div><dt>{t('rep.o.total', { count: rows.length })}</dt><dd>{t('rep.o.attemptsCount', { count: num(totals.attempts) })}</dd></div>
            <div><dt>{t('nzh.card.approveSale')}</dt><dd>{`${pct(totals.approveRate)} · ${pct(totals.saleRate)}`}</dd></div>
            <div><dt>{t('rep.o.col.refused')}</dt><dd>{finishedOf(totals) ? `${pct(refusedRate(totals))} · ${num(totals.refused)} / ${num(finishedOf(totals))}` : DASH}</dd></div>
          </>
        )}
        <div><dt>{t('rep.o.col.firstCall')}</dt><dd>{minutes(totals.firstCallMedianMinutes)}</dd></div>
      </dl>
    </>
  ) : null;

  const title = !totals ? t('rep.o.caption') : isToday
    ? t('rep.o.titleToday', { attempts: num(totals.attempts), approve: pct(totals.approveRate) })
    : t('rep.o.title', { approve: pct(totals.approveRate), sale: pct(totals.saleRate) });
  const sub = isToday
    ? <>{t('rep.o.subToday', { date: ddmmyyyy(today), time: metrics.dataUpdatedAt ? tashkentClock(metrics.dataUpdatedAt) : DASH })}{idleNames.length ? ` · ${t('rep.o.idle', { names: idleNames.join(t('rep.o.and')) })}` : ''}</>
    : roster.data?.blocked.length
      ? t('rep.o.subBlocked', { range, count: rows.length, names: roster.data.blocked.join(', ') })
      : t('rep.o.sub', { range, count: rows.length });

  return (
    <>
      {toolbar({ updatedAt: metrics.dataUpdatedAt, stale, exporter })}
      {failed ? (
        <MetricsError error={metrics.error} onRetry={() => void metrics.refetch()} title={t('rep.error.title')} text={t('rep.error.text')} />
      ) : closed ? (
        <SectionCard id="operators-title" title={t('spn.closed.title')} testId="operators-closed">
          <PendingNote testId="supervisor-metrics-missing">{t('spn.closed.reportText')}</PendingNote>
        </SectionCard>
      ) : noTeam ? (
        <SectionCard id="operators-title" title={t('rep.tab.operators')} testId="operators-no-team">
          <ReportEmpty title={t('nzh.noTeam.title')} text={t('nzh.noTeam.text')} />
        </SectionCard>
      ) : !data || !totals ? (
        <>
          <ReportLoading labels={labels} />
          {loadingTable}
        </>
      ) : !rows.length ? (
        // .holatlar «Bo'sh — operatorlar hali ishlamagan»: KPI kartalarisiz, faqat «Operatorlar» kartasi.
        <SectionCard id="operators-title" title={t('rep.tab.operators')} testId="operators-report">
          <ReportEmpty action={widen} />
        </SectionCard>
      ) : (
        <>
          <KpiRow testId="operators-kpi">
            <KpiCard testId="kpi-attempts" label={labels[0]} value={num(totals.attempts)} sub={isToday ? t('rep.o.attemptsSubToday', { count: worked }) : t('rep.o.attemptsSubRange', { count: worked, days })} />
            <KpiCard
              testId="kpi-approve"
              label={labels[1]}
              value={pct(totals.approveRate)}
              sub={typeof totals.worked === 'number' ? t('rep.o.approveSub', { confirmed: num(totals.confirmed), worked: num(totals.worked) }) : t('rep.o.approveSubNoWorked', { confirmed: num(totals.confirmed) })}
            />
            <KpiCard testId="kpi-sale" label={labels[2]} value={pct(totals.saleRate)} sub={finishedOf(totals) ? t('rep.kpi.saleSub', { delivered: num(totals.delivered), finished: num(finishedOf(totals)) }) : t('rep.o.saleLater')} />
            {isToday ? (
              <KpiCard testId="kpi-online" label={labels[3]} value={now.view ? num(now.view.online) : DASH} sub={now.view ? t('spn.now.operatorsSub', { paused: now.view.paused, offline: now.view.offline }) : undefined} />
            ) : (
              <KpiCard testId="kpi-refused" label={labels[3]} value={pct(refusedRate(totals))} sub={t('rep.o.refusedSub', { refused: num(totals.refused), finished: num(finishedOf(totals)) })} />
            )}
            <KpiCard testId="kpi-firstCall" label={labels[4]} value={isLongMinutes(totals.firstCallMedianMinutes) ? formatMinutes(t, totals.firstCallMedianMinutes) : num(totals.firstCallMedianMinutes)} unit={totals.firstCallMedianMinutes === null || isLongMinutes(totals.firstCallMedianMinutes) ? undefined : t('dsh.unit.min')} sub={t('rep.o.firstCallSub')} />
          </KpiRow>
          <SectionCard id="operators-title" testId="operators-report" title={title} sub={sub} className={phone ? styles.flat : undefined}>
            {phone ? cards : table}
            <div>
              <p className={shared.foot}><TermText text={t('rep.o.foot1')} /></p>
              {isToday && !finishedOf(totals) ? <p className={shared.foot}>{t('rep.o.footToday')}</p> : null}
              <p className={shared.foot}><TermText text={t('rep.o.foot2')} /></p>
              <p className={shared.foot}><TermText text={t('rep.o.foot3')} /></p>
            </div>
          </SectionCard>
        </>
      )}
    </>
  );
}
