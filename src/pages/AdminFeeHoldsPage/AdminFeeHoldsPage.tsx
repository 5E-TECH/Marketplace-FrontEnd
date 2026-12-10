import axios from 'axios';
import { Ban, Calendar, CloudOff, ListFilter, Lock, LockOpen, RefreshCw, Search, ShieldAlert, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useFeeHoldQuery, useFeeHoldsQuery, useFraudIncidentsQuery } from '../../features/adminFraud/api/fraudQueries';
import { holdCounts } from '../../features/adminFraud/lib/fraudLogic';
import { holdDay, HOLD_LIMIT_DAYS, periodLabel, periodRange } from '../../features/adminFraud/lib/fraudTime';
import { FRAUD_RULES, type FeeHold, type FeeHoldStatus } from '../../features/adminFraud/model/fraudTypes';
import { FraudErrorBlock, FraudSpinner } from '../../features/adminFraud/ui/FraudStates';
import ui from '../../features/adminFraud/ui/fraudUi.module.css';
import { SectionTabs } from '../../features/adminFraud/ui/SectionTabs';
import { useMinuteNow } from '../../features/adminFraud/ui/useMinuteNow';
import { getApiRequestId } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { leadNumber } from '../../shared/lib/leadNumber';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { Dialog, DialogCancel, DialogPrimary } from '../../shared/ui/Dialog/Dialog';
import { PageActionBar } from '../../shared/ui/PageActionBar/PageActionBar';
import { usePageBack, usePageTitle } from '../../shared/ui/PageHeader/pageTitle';
import { PillSelect } from '../../shared/ui/PillSelect/PillSelect';
import { CancelDialog, ReleaseDialog } from './components/FeeDialogs';
import { FeeDetail } from './components/FeeDetail';
import { FeeKpis } from './components/FeeKpis';
import { FeeCards, FeeTable } from './components/FeeList';
import { useFeeParams, type FeeParams } from './model/feeParams';
import { holdLead } from './model/feeText';
import { useFeeDecision, type FeeDecision } from './model/useFeeDecision';
import styles from './AdminFeeHoldsPage.module.css';

const LIMIT = 50;
const STATUSES: readonly FeeHoldStatus[] = ['HELD', 'RELEASED', 'CANCELLED'];

type Translate = ReturnType<typeof useTranslation>['t'];

const statusOptions = (t: Translate) => [{ value: '', label: t('fh.filter.all') }, ...STATUSES.map((status) => ({ value: status, label: t(`fh.status.${status}`) }))];
const ruleOptions = (t: Translate) => [{ value: '', label: t('fh.filter.all') }, ...FRAUD_RULES.map((rule) => ({ value: rule, label: t(`fr.rule.${rule}`) }))];

/** Davr: «Hammasi» (sukut), 7 kun, 30 kun. */
function periodOptions(now: number, t: Translate) {
  return (['all', '7', '30'] as const).map((value) => {
    const range = periodRange(value, now);
    return { value, label: range ? periodLabel(range) : t('fh.filter.periodAll') };
  });
}

/** Tanlangan haq bo'yicha oynalar (qo'yib yuborish, bekor qilish). */
function FeeDialogs({ decision, now, phone }: { decision: FeeDecision; now: number; phone: boolean }) {
  const { dialog } = decision;
  if (!dialog) return null;
  const props = { hold: dialog.hold, now, phone, saving: decision.saving, onCancel: decision.close };
  return dialog.kind === 'release'
    ? <ReleaseDialog {...props} onConfirm={(reason) => decision.release(dialog.hold, reason)} />
    : <CancelDialog {...props} onConfirm={(reason) => decision.cancel(dialog.hold, reason)} />;
}

/** Qidiruv: «Lid yoki sotuvchi» — 300 ms dan keyin URL ga (`q`). */
function SearchBox({ value, onChange, phone }: { value: string; onChange: (value: string) => void; phone: boolean }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    if (draft.trim() === value) return undefined;
    const timer = window.setTimeout(() => onChange(draft.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [draft, value, onChange]);
  return (
    <label className={styles.search}>
      <Search aria-hidden />
      <input
        type="search"
        value={draft}
        placeholder={t('fh.search.placeholder')}
        aria-label={phone ? t('fh.search.label') : t('fh.search.input')}
        onChange={(event) => setDraft(event.target.value)}
      />
    </label>
  );
}

/** Telefon: «Filtrlar» varag'i — holat, sabab, davr. */
function FilterSheet({ params, now, onApply, onClose }: { params: FeeParams; now: number; onApply: (patch: Partial<Record<keyof FeeParams, string | null>>) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<string>(params.status);
  const [rule, setRule] = useState<string>(params.rule);
  const [period, setPeriod] = useState<string>(params.period);
  return (
    <Dialog
      open
      title={t('fh.filters')}
      icon={<ListFilter />}
      onClose={onClose}
      testId="fee-filter-sheet"
      footer={(
        <>
          <DialogCancel onClick={() => { onApply({ status: null, rule: null, period: null }); onClose(); }}>{t('fh.filters.reset')}</DialogCancel>
          <DialogPrimary onClick={() => { onApply({ status, rule, period }); onClose(); }} shortcut={false}>{t('fh.filters.done')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.sheetBody}>
        <PillSelect label={t('fh.filter.status')} value={status} onChange={setStatus} options={statusOptions(t)} className={styles.pill} />
        <PillSelect label={t('fh.filter.reason')} value={rule} onChange={setRule} options={ruleOptions(t)} className={styles.pill} />
        <PillSelect label={t('fh.filter.period')} value={period} onChange={setPeriod} options={periodOptions(now, t)} icon={Calendar} className={styles.pill} />
      </div>
    </Dialog>
  );
}

/** Ro'yxat xatosi: «Ro‘yxat ochilmadi» — kartaning ichida, «Qayta urinish» bilan. */
function ListError({ error, retrying, onRetry }: { error: unknown; retrying: boolean; onRetry: () => void }) {
  const { t } = useTranslation();
  const requestId = getApiRequestId(error);
  return (
    <div className={styles.errorBox} role="alert" data-testid="fee-list-error">
      <span className={styles.errorIcon} aria-hidden><CloudOff /></span>
      <div>
        <p className={styles.errorTitle}>{t('fh.error.title')}</p>
        <p>{t('fh.error.text')}</p>
        {requestId ? <p className={styles.errorCode}>{t('fr.error.code')} {requestId}</p> : null}
        <button type="button" className={ui.btn} onClick={onRetry} disabled={retrying}>
          <RefreshCw aria-hidden />
          {t('fh.error.retry')}
        </button>
      </div>
    </div>
  );
}

function ListSkeleton() {
  const { t } = useTranslation();
  return (
    <div className={styles.skeleton} aria-busy>
      {[72, 82, 56, 74, 46].map((width, index) => <span key={index} className={ui.bar} style={{ width: `${width}%` }} />)}
      <FraudSpinner>{t('fh.loading')}</FraudSpinner>
    </div>
  );
}

/** Telefon (R8): haq tafsiloti — alohida sahifa, «Orqaga: Ushlab turilgan haqlar», pastda amal paneli. */
function PhoneHoldPage({ leadId }: { leadId: string }) {
  const { t } = useTranslation();
  const now = useMinuteNow();
  const query = useFeeHoldQuery(leadId);
  const hold = query.data ?? null;
  const decision = useFeeDecision(true, hold?.fromActions ?? false);
  usePageBack({ path: '/admin/fraud/fees', label: t('fh.back') });
  usePageTitle(t('fh.detail.title', { lead: leadNumber(leadId) }));

  if (query.isError) {
    const missing = axios.isAxiosError(query.error) && query.error.response?.status === 404;
    return (
      <div className={styles.page} data-layout="phone">
        <section className={ui.card}>
          <FraudErrorBlock title={t('fh.error.title')} text={missing ? t('fh.detail.missing') : t('fh.error.text')} error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} testId="fee-detail-error" />
        </section>
      </div>
    );
  }
  if (!hold) {
    return (
      <div className={styles.page} data-layout="phone">
        <section className={ui.card} aria-busy aria-label={t('fh.detail.loading')}><ListSkeleton /></section>
      </div>
    );
  }
  return (
    <div className={styles.page} data-layout="phone">
      <FeeDetail hold={hold} now={now} layout="phone" decision={decision} />
      {hold.status === 'HELD' ? (
        <PageActionBar>
          <button type="button" className={`${ui.btn} ${styles.barButton}`} disabled={decision.saving} onClick={() => decision.open('cancel', hold)} data-testid="fee-cancel">
            {t('fh.bar.cancel')}
          </button>
          <button type="button" className={`${ui.btn} ${ui.primary} ${styles.barButton}`} disabled={!hold.incidentId || decision.saving} onClick={() => decision.open('release', hold)} data-testid="fee-release">
            <LockOpen aria-hidden />
            {t('fh.bar.release')}
          </button>
        </PageActionBar>
      ) : null}
      <FeeDialogs decision={decision} now={now} phone />
    </div>
  );
}

/**
 * «Ushlab turilgan haqlar» (FE-21, admin-ushlangan-haqlar): KPI, ro'yxat (qidiruv va filtrlar), tafsilot, qo'yib
 * yuborish va bekor qilish. Desktopda tafsilot ro'yxat yonida, planshetda ostida; telefonda kartalar va alohida
 * tafsilot sahifasi (`/admin/fraud/fees/:leadId`).
 */
function FeeHoldsList({ routeLead, phone }: { routeLead: string | null; phone: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const now = useMinuteNow();
  const params = useFeeParams();
  const { status, rule, period, search, update } = params;
  const range = useMemo(() => periodRange(period, now), [period, now]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  usePageBack('none');

  const query = useFeeHoldsQuery({ status: status || undefined, rule: rule || undefined, from: range?.from, to: range?.to, search: search || undefined, page: 1, limit: LIMIT });
  const data = query.data;
  const items = useMemo(() => data?.items ?? [], [data]);
  const counts = data ? data.counts ?? holdCounts(items, now) : null;
  const decision = useFeeDecision(phone, data?.fromActions ?? false);
  const openIncidents = useFraudIncidentsQuery({ state: 'OPEN', page: 1, limit: 1 });

  const wanted = params.lead ?? routeLead;
  const selected = phone ? null : items.find((hold) => hold.leadId === wanted) ?? items[0] ?? null;
  const filtered = Boolean(status || rule || period !== 'all' || search);
  const overdue = items.filter((hold) => hold.status === 'HELD' && holdDay(hold.heldAt, now) > HOLD_LIMIT_DAYS);
  const overdueCount = Math.max(counts?.overdue ?? 0, overdue.length);

  const select = (hold: FeeHold) => {
    if (phone) {
      void navigate(`/admin/fraud/fees/${encodeURIComponent(hold.leadId)}`);
      return;
    }
    if (routeLead) void navigate(`/admin/fraud/fees?lead=${encodeURIComponent(hold.leadId)}`, { replace: true });
    else update({ lead: hold.leadId });
  };
  const act = (kind: 'release' | 'cancel', hold: FeeHold) => {
    if (hold.leadId !== selected?.leadId) select(hold);
    decision.open(kind, hold);
  };
  const filterCount = [status, rule, period !== 'all' ? period : ''].filter(Boolean).length;

  const title = !data
    ? t('fh.list.titlePlain')
    : data.total === 0 && !filtered ? t('fh.list.titleZero') : phone ? t('fh.list.titleShort', { count: data.total }) : t('fh.list.title', { count: data.total });
  const head = (
    <div className={styles.listHead}>
      <h2 id="fee-list-title">{title}</h2>
      {data && data.total > 0 ? <span>{t('fh.list.order')}{data.fromActions ? <> {t('fh.list.taklif')}</> : null}</span> : null}
    </div>
  );

  const filters = phone ? (
    <div className={styles.phoneToolbar} role="search" aria-label={t('fh.search.label')}>
      <SearchBox value={search} onChange={(value) => update({ search: value || null, lead: null })} phone />
      <button type="button" className={styles.filterButton} onClick={() => setFiltersOpen(true)} aria-haspopup="dialog">
        <ListFilter aria-hidden />
        {t('fh.filters')}
        {filterCount ? <span className={styles.filterCount}>{filterCount}</span> : null}
      </button>
    </div>
  ) : (
    <div className={styles.toolbar} role="search" aria-label={t('fh.search.label')}>
      <SearchBox value={search} onChange={(value) => update({ search: value || null, lead: null })} phone={false} />
      <PillSelect label={t('fh.filter.status')} value={status} onChange={(value) => update({ status: value || null, lead: null })} options={statusOptions(t)} className={styles.pill} />
      <PillSelect label={t('fh.filter.reason')} value={rule} onChange={(value) => update({ rule: value || null, lead: null })} options={ruleOptions(t)} className={styles.pill} />
      <PillSelect
        label={t('fh.filter.period')}
        value={period}
        onChange={(value) => update({ period: value, lead: null })}
        options={periodOptions(now, t)}
        className={`${styles.pill} ${styles.periodPill}`}
        onClear={period !== 'all' ? () => update({ period: null, lead: null }) : undefined}
        clearLabel={t('fh.filter.clear', { name: t('fh.filter.period') })}
      />
    </div>
  );

  let body;
  if (query.isError && !data) {
    body = <ListError error={query.error} retrying={query.isFetching} onRetry={() => void query.refetch()} />;
  } else if (!data) {
    body = <ListSkeleton />;
  } else if (!items.length) {
    body = filtered ? (
      <div className={ui.empty} data-testid="fee-empty">
        <span className={ui.emptyIcon} aria-hidden><Search /></span>
        <h3>{t('fh.empty.filtered')}</h3>
        <p>{t('fh.empty.filteredText')}</p>
        <button type="button" className={ui.btn} onClick={() => update({ status: null, rule: null, period: null, search: null, lead: null })}><X aria-hidden />{t('fh.empty.reset')}</button>
      </div>
    ) : (
      <div className={ui.empty} data-testid="fee-empty">
        <span className={ui.emptyIcon} aria-hidden><Lock /></span>
        <h3>{t('fh.empty.title')}</h3>
        <p>{t('fh.empty.text')}</p>
        <button type="button" className={ui.btn} onClick={() => void navigate('/admin/fraud')}><ShieldAlert aria-hidden />{t('fh.empty.action')}</button>
      </div>
    );
  } else if (phone) {
    body = <FeeCards items={items} total={data.total} now={now} />;
  } else {
    body = <FeeTable items={items} selected={selected?.leadId ?? null} now={now} onSelect={select} onAction={act} />;
  }

  const overdueAlert = overdueCount > 0 ? (
    <div className={`${ui.alert} ${styles.overdue}`} role="alert" data-testid="fee-overdue">
      <Ban aria-hidden />
      <div>
        <p><strong>{t('fh.overdue.title', { count: overdueCount })}</strong></p>
        <p>{t('fh.overdue.text')}</p>
        {overdue[0] ? <button type="button" className={styles.alertLink} onClick={() => select(overdue[0])}>{t('fh.overdue.open', { lead: holdLead(overdue[0]) })}</button> : null}
      </div>
    </div>
  ) : null;

  return (
    <div className={styles.page} data-layout={phone ? 'phone' : undefined}>
      <SectionTabs current="fees" incidents={openIncidents.data ? openIncidents.data.total : null} fees={counts ? counts.held : null} />
      <FeeKpis counts={counts} phone={phone} />
      {phone ? filters : null}
      {overdueAlert}
      <div className={styles.board}>
        <section className={`${ui.card} ${styles.list}`} aria-labelledby="fee-list-title" data-phone={phone || undefined} data-testid="fee-list">
          {head}
          {phone ? null : filters}
          {body}
          {!phone && items.length ? <p className={styles.foot}>{t('fh.foot')}</p> : null}
        </section>
        {selected ? <FeeDetail key={selected.leadId} hold={selected} now={now} layout="panel" decision={decision} /> : null}
      </div>
      {phone && items.length ? <p className={styles.foot}>{t('fh.foot')}</p> : null}
      {filtersOpen ? <FilterSheet params={params} now={now} onApply={(patch) => update({ ...patch, lead: null })} onClose={() => setFiltersOpen(false)} /> : null}
      <FeeDialogs decision={decision} now={now} phone={phone} />
    </div>
  );
}

export default function AdminFeeHoldsPage() {
  const { leadId } = useParams();
  const phone = useMediaQuery('(max-width: 767.98px)');
  return phone && leadId ? <PhoneHoldPage leadId={leadId} /> : <FeeHoldsList routeLead={leadId ?? null} phone={phone} />;
}
