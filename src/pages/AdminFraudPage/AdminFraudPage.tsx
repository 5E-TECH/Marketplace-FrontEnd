import { Dropdown } from 'antd';
import { Calendar, CircleCheck, EllipsisVertical, History, ListFilter, Plus, RefreshCw, Settings, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useFeeHoldsQuery, useFraudActionsQuery, useFraudIncidentQuery, useFraudIncidentsQuery } from '../../features/adminFraud/api/fraudQueries';
import { lastHourlyCheck, periodLabel, periodRange, type FraudPeriod } from '../../features/adminFraud/lib/fraudTime';
import { FRAUD_RULES, type FraudIncident, type FraudRule, type FraudState } from '../../features/adminFraud/model/fraudTypes';
import { FraudErrorBlock, FraudSpinner } from '../../features/adminFraud/ui/FraudStates';
import { useMinuteNow } from '../../features/adminFraud/ui/useMinuteNow';
import ui from '../../features/adminFraud/ui/fraudUi.module.css';
import { SectionTabs } from '../../features/adminFraud/ui/SectionTabs';
import { useFraudNames } from '../../features/adminFraud/ui/useFraudNames';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDate } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { Dialog, DialogCancel, DialogPrimary } from '../../shared/ui/Dialog/Dialog';
import { usePageBack, usePageTitle } from '../../shared/ui/PageHeader/pageTitle';
import { PillSelect } from '../../shared/ui/PillSelect/PillSelect';
import rowMenu from '../../shared/ui/RowMenu/RowMenu.module.css';
import { ActionHistory } from './components/ActionHistory';
import { CreateIncidentDialog } from './components/CreateIncidentDialog';
import { IncidentList, IncidentListSkeleton } from './components/IncidentList';
import { IncidentPanel, IncidentSkeleton } from './components/IncidentPanel';
import { RulesTable } from './components/RulesTable';
import { useFraudParams, type FraudParams } from './model/fraudParams';
import styles from './AdminFraudPage.module.css';

const LIST_LIMIT = 100;
const STATES: readonly FraudState[] = ['OPEN', 'CLOSED', 'ALL'];

/** Davr tanlovi: «08.01–14.01.2027» (7 kun), 30 kun, «Hammasi». */
function periodOptions(now: number, t: ReturnType<typeof useTranslation>['t']) {
  return (['7', '30', 'all'] as const).map((value) => {
    const range = periodRange(value, now);
    return { value, label: range ? periodLabel(range) : t('fr.filter.periodAll') };
  });
}

interface CountsProps {
  rule: FraudRule | '';
  range: { from: string; to: string } | null;
  data: { counts?: { open: number; closed: number; all: number } | null; total: number } | undefined;
  state: FraudState;
}

/**
 * Tab sonlari: taklif `counts`; kelmasa — joriy ro'yxat jami va boshqa holatlar uchun `limit=1` so'rovlar
 * (bir xil qoida va davr bilan).
 */
function useStateCounts({ rule, range, data, state }: CountsProps): Record<FraudState, number> | null {
  const missing = Boolean(data) && !data?.counts;
  const base = { rule: rule || undefined, from: range?.from, to: range?.to, page: 1, limit: 1 };
  const open = useFraudIncidentsQuery({ ...base, state: 'OPEN' }, missing && state !== 'OPEN');
  const closed = useFraudIncidentsQuery({ ...base, state: 'CLOSED' }, missing && state !== 'CLOSED');
  if (!data) return null;
  if (data.counts) return { OPEN: data.counts.open, CLOSED: data.counts.closed, ALL: data.counts.all };
  const openTotal = state === 'OPEN' ? data.total : open.data?.total;
  const closedTotal = state === 'CLOSED' ? data.total : closed.data?.total;
  if (openTotal === undefined || closedTotal === undefined) return null;
  return { OPEN: openTotal, CLOSED: closedTotal, ALL: state === 'ALL' ? data.total : openTotal + closedTotal };
}

/** Telefon: «Filtrlar» varag'i — qoida va davr. */
function FilterSheet({ params, now, onApply, onClose }: { params: FraudParams; now: number; onApply: (rule: string, period: FraudPeriod) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const [rule, setRule] = useState<string>(params.rule);
  const [period, setPeriod] = useState<FraudPeriod>(params.period);
  return (
    <Dialog
      open
      title={t('fr.filters')}
      icon={<ListFilter />}
      onClose={onClose}
      testId="fraud-filter-sheet"
      footer={(
        <>
          <DialogCancel onClick={() => { onApply('', 'all'); onClose(); }}>{t('fr.filters.reset')}</DialogCancel>
          <DialogPrimary onClick={() => { onApply(rule, period); onClose(); }} shortcut={false}>{t('fr.filters.done')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.sheetBody}>
        <PillSelect label={t('fr.filter.rule')} value={rule} onChange={setRule} options={[{ value: '', label: t('fr.filter.all') }, ...FRAUD_RULES.map((key) => ({ value: key, label: t(`fr.rule.${key}`) }))]} className={styles.pill} />
        <PillSelect label={t('fr.filter.period')} value={period} onChange={(value) => setPeriod(value as FraudPeriod)} options={periodOptions(now, t)} icon={Calendar} className={styles.pill} />
      </div>
    </Dialog>
  );
}

/** Telefon (R8): hodisa — alohida sahifa, yuqori qatorda qoida nomi va «Orqaga: Firibgarlik markazi». */
function PhoneIncident({ id, now }: { id: string; now: number }) {
  const { t } = useTranslation();
  const detail = useFraudIncidentQuery(id).data;
  usePageTitle(detail ? t(`fr.rule.${detail.rule}`) : null);
  return (
    <div className={styles.page} data-layout="phone">
      <IncidentPanel id={id} layout="phone" now={now} />
    </div>
  );
}

/**
 * «Firibgarlik markazi» (FE-21, admin-firibgarlik): ochiq/yopilgan hodisalar, dalil va qaror, choralar tarixi,
 * qoidalar. Desktopda ro'yxat va hodisa bitta kartada, planshetda ketma-ket kartalar, telefonda ro'yxat —
 * hodisa alohida sahifada (`/admin/fraud/incidents/:id`, R8).
 */
export default function AdminFraudPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { incidentId: routeId } = useParams();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const now = useMinuteNow();
  const params = useFraudParams();
  const { state, rule, period, by, update } = params;
  const range = useMemo(() => periodRange(period, now), [period, now]);
  const phoneIncident = phone && routeId ? routeId : null;

  // Telefonda hodisa sahifasi: «Orqaga: Firibgarlik markazi» va sarlavha — qoida nomi.
  usePageBack(routeId && !phone ? 'none' : null);

  const listQuery = useFraudIncidentsQuery({ state, rule: rule || undefined, from: range?.from, to: range?.to, page: 1, limit: LIST_LIMIT }, !phoneIncident);
  const data = listQuery.data;
  const items = useMemo(() => data?.items ?? [], [data]);
  const counts = useStateCounts({ rule, range, data, state });
  const weekRange = useMemo(() => periodRange('7', now), [now]);
  const weekQuery = useFraudIncidentsQuery({ state: 'ALL', from: weekRange?.from, to: weekRange?.to, page: 1, limit: LIST_LIMIT }, Boolean(data) && !data?.countsByRule && !phoneIncident);
  const weekActions = useFraudActionsQuery({ from: weekRange?.from, to: weekRange?.to, page: 1, limit: 100 }, Boolean(data) && data?.countsByRule?.BLACKLIST === undefined && !phoneIncident);
  const holds = useFeeHoldsQuery({ status: 'HELD', page: 1, limit: 1 }, !phoneIncident);
  const name = useFraudNames(items.flatMap((item) => [
    [item.affiliateId, item.affiliateName] as const,
    [item.operatorId, item.operatorName] as const,
    [item.detectedBy, item.detectedByName] as const,
    [item.closedBy, item.closedByName ?? item.decision?.actorName] as const,
  ]));
  const [creating, setCreating] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const selectedId = phone ? null : params.incident ?? routeId ?? items[0]?.id ?? null;
  const select = (id: string) => {
    if (routeId) void navigate({ pathname: '/admin/fraud', search: window.location.search }, { replace: true });
    update({ incident: id });
  };
  const openIncident = (id: string) => {
    if (phone) void navigate(`/admin/fraud/incidents/${id}`);
    else update({ incident: id, state: 'ALL', rule: null, period: 'all' });
  };
  /** Qarordan keyin «Ochiq»da keyingi hodisa tanlanadi (dizayn «Qarordan keyin»). */
  const afterClosed = (id: string) => {
    if (phone || state !== 'OPEN') return;
    const index = items.findIndex((item) => item.id === id);
    const next = items[index + 1] ?? items[index - 1];
    update({ incident: next ? next.id : null });
  };

  const rulesCounts = useMemo<Partial<Record<FraudRule, number>> | null>(() => {
    if (data?.countsByRule) return data.countsByRule;
    if (!weekQuery.data) return null;
    const result: Partial<Record<FraudRule, number>> = {};
    for (const incident of weekQuery.data.items) result[incident.rule] = (result[incident.rule] ?? 0) + 1;
    return result;
  }, [data, weekQuery.data]);
  const blacklist = data?.countsByRule?.BLACKLIST ?? (weekActions.data ? weekActions.data.items.filter((action) => action.action === 'BLACKLIST').length : null);

  const lastCheck = data?.lastCheckAt ? Date.parse(data.lastCheckAt) : lastHourlyCheck(now);
  const lastCheckText = tashkentDate(lastCheck) === tashkentDate(now) ? tashkentClock(lastCheck) : `${tashkentDate(lastCheck).split('-').reverse().slice(0, 2).join('.')}, ${tashkentClock(lastCheck)}`;
  const activeFilters = (rule ? 1 : 0) + (period !== 'all' ? 1 : 0);
  const periodText = range ? periodLabel(range) : t('fr.filter.periodAll');

  if (phoneIncident) return <PhoneIncident id={phoneIncident} now={now} />;

  const checkLine = (
    <span className={styles.check} data-testid="fraud-check">
      <span className={styles.checkMain}>
        <RefreshCw aria-hidden />
        {t('fr.check')}
        <span className={styles.checkTime}>{lastCheckText}</span>
      </span>
      {data && !data.lastCheckAt ? <span>{t('fr.check.taklif')}</span> : null}
    </span>
  );
  const sectionTabs = <SectionTabs current="incidents" incidents={data ? data.open : null} fees={holds.data ? holds.data.counts?.held ?? holds.data.total : null} />;
  const createButton = (
    <button type="button" className={ui.btn} aria-haspopup="dialog" onClick={() => setCreating(true)} data-testid="fraud-create">
      <Plus aria-hidden />
      {t('fr.create')}
    </button>
  );
  const stateTabs = (
    <div role="tablist" aria-label={t('fr.states')} className={styles.stateTabs}>
      {STATES.map((key) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={key === state}
          className={styles.stateTab}
          onClick={() => update({ state: key, incident: null })}
          data-testid={`fraud-state-${key}`}
        >
          {t(`fr.state.${key}`)}
          {counts && !listQuery.isError ? <span className={styles.count}>{counts[key]}</span> : null}
        </button>
      ))}
    </div>
  );
  const rulePills = [{ value: '', label: t('fr.filter.all') }, ...FRAUD_RULES.map((key) => ({ value: key, label: t(`fr.rule.${key}`) }))];
  const desktopFilters = (
    <div className={styles.filters}>
      <PillSelect label={t('fr.filter.rule')} value={rule} onChange={(value) => update({ rule: value, incident: null })} options={rulePills} onClear={() => update({ rule: null, incident: null })} clearLabel={t('fr.filter.clearRule')} className={styles.pill} />
      <PillSelect
        label={t('fr.filter.period')}
        value={period === 'all' ? '' : period}
        onChange={(value) => update({ period: value || 'all', incident: null })}
        options={periodOptions(now, t).map((option) => (option.value === 'all' ? { ...option, value: '' } : option))}
        icon={Calendar}
        onClear={() => update({ period: 'all', incident: null })}
        clearLabel={t('fr.filter.clearPeriod')}
        className={styles.pill}
      />
    </div>
  );

  // ── Ro'yxat va hodisa ──
  let board;
  if (listQuery.isPending) {
    board = (
      <>
        <FraudSpinner>{t('fr.loading')}</FraudSpinner>
        <div className={styles.board}>
          <IncidentListSkeleton state={state} />
          {phone ? null : <IncidentSkeleton />}
        </div>
      </>
    );
  } else if (listQuery.isError) {
    board = (
      <section className={ui.card} aria-labelledby="fraud-list-error" data-testid="fraud-list-error">
        <div className={ui.cardTitle}><h2 id="fraud-list-error">{t('fr.error.list.heading')}</h2></div>
        <FraudErrorBlock title={t('fr.error.list.title')} text={t('fr.error.list.text')} error={listQuery.error} onRetry={() => void listQuery.refetch()} retrying={listQuery.isFetching} />
      </section>
    );
  } else if (!items.length && !selectedId) {
    const openEmpty = state === 'OPEN' && !rule;
    board = (
      <section className={`${ui.card} ${styles.emptyCard}`} data-testid="fraud-empty">
        <div className={ui.empty}>
          <span className={ui.emptyIcon} aria-hidden><CircleCheck /></span>
          <h3>{openEmpty ? t('fr.empty.open.title') : t('fr.empty.other.title')}</h3>
          <p>{openEmpty ? t('fr.empty.open.text') : t('fr.empty.other.text')}</p>
          {openEmpty ? (
            <button type="button" className={ui.btn} onClick={() => update({ state: 'CLOSED' })}><History aria-hidden />{t('fr.empty.open.action')}</button>
          ) : (
            <button type="button" className={ui.btn} onClick={() => update({ rule: null, period: 'all', state: 'ALL' })}>{t('fr.empty.other.action')}</button>
          )}
        </div>
      </section>
    );
  } else {
    board = (
      <div className={styles.board} data-phone={phone || undefined}>
        <IncidentList
          items={items}
          state={state}
          selectedId={selectedId}
          phone={phone}
          name={name}
          now={now}
          total={counts?.[state] ?? data?.total ?? items.length}
          more={(data?.total ?? 0) > items.length}
          onSelect={select}
          hrefOf={(id) => (phone ? `/admin/fraud/incidents/${id}` : `/admin/fraud?${new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(window.location.search)), incident: id }).toString()}`)}
        />
        {!phone && selectedId ? <IncidentPanel key={selectedId} id={selectedId} layout="desktop" now={now} onClosed={afterClosed} /> : null}
      </div>
    );
  }

  const incidents: FraudIncident[] = weekQuery.data?.items ?? items;

  return (
    <div className={styles.page} data-layout={phone ? 'phone' : undefined}>
      {phone ? (
        <div className={styles.phoneTop}>
          {sectionTabs}
          <div className={styles.phoneCheckRow}>
            {checkLine}
            <Dropdown
              trigger={['click']}
              placement="bottomRight"
              rootClassName={rowMenu.root}
              menu={{
                items: [
                  { key: 'create', icon: <Plus />, label: t('fr.create') },
                  { key: 'settings', icon: <Settings />, label: t('fr.settingsLink') },
                ],
                onClick: ({ key }) => window.setTimeout(() => { if (key === 'create') setCreating(true); else void navigate('/admin/settings/fraud'); }),
              }}
            >
              <button type="button" className={styles.iconButton} aria-label={t('fr.actions')} title={t('fr.actions')} aria-haspopup="menu">
                <EllipsisVertical aria-hidden />
              </button>
            </Dropdown>
          </div>
          {stateTabs}
          <div className={styles.phoneFilters}>
            <button type="button" className={styles.filterButton} aria-haspopup="dialog" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(true)}>
              <ListFilter aria-hidden />
              {t('fr.filters')}
              {activeFilters ? <span className={styles.filterCount}>{activeFilters}</span> : null}
            </button>
          </div>
          {activeFilters ? (
            <div className={styles.chips}>
              {rule ? (
                <span className={styles.chip}>
                  {t(`fr.rule.${rule}`)}
                  <button type="button" aria-label={t('fr.filter.removeRule')} onClick={() => update({ rule: null })}><X aria-hidden /></button>
                </span>
              ) : null}
              {period !== 'all' ? (
                <span className={styles.chip}>
                  {periodText}
                  <button type="button" aria-label={t('fr.filter.removePeriod')} onClick={() => update({ period: 'all' })}><X aria-hidden /></button>
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : (
        <>
          <div className={styles.top}>
            <div className={styles.topLeft}>
              {sectionTabs}
              <span className={styles.checkWide}>{checkLine}</span>
            </div>
            <div className={styles.topActions}>{createButton}</div>
          </div>
          <div className={styles.checkNarrow}>{checkLine}</div>
          <div className={styles.toolbar}>
            {stateTabs}
            {desktopFilters}
          </div>
        </>
      )}
      {board}
      <ActionHistory by={by} range={range} days={range ? Number(period) : null} phone={phone} incidents={incidents} onBy={(value) => update({ by: value || null })} />
      <RulesTable counts={rulesCounts} blacklist={blacklist} phone={phone} />
      {creating ? <CreateIncidentDialog phone={phone} onClose={() => setCreating(false)} onOpenIncident={openIncident} /> : null}
      {filtersOpen ? <FilterSheet params={params} now={now} onApply={(nextRule, nextPeriod) => update({ rule: nextRule || null, period: nextPeriod })} onClose={() => setFiltersOpen(false)} /> : null}
    </div>
  );
}
