import { Ban, Calendar, Check, CircleX, Inbox, ListChecks, RefreshCw, Search, ShieldCheck, Timer, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { FraudErrorBlock, FraudSpinner } from '../../features/adminFraud/ui/FraudStates';
import ui from '../../features/adminFraud/ui/fraudUi.module.css';
import { useMinuteNow } from '../../features/adminFraud/ui/useMinuteNow';
import {
  useStatusListQuery,
  useWithdrawalCountsQuery,
  useWithdrawalQuery,
  useWithdrawalsQuery,
} from '../../features/financeWithdrawals/api/withdrawalQueries';
import { PAGE_MAX } from '../../features/financeWithdrawals/api/withdrawalsApi';
import {
  approveBlock,
  bulkEligible,
  countByStatus,
  isOverdue,
  matchesFilters,
  money,
  needsTwo,
  paidBlock,
  payDeadline,
  payMedian,
  periodLabel,
  periodRange,
  periodShort,
  recentEvents,
  rowState,
  sellerFullName,
  sortRows,
  sum,
} from '../../features/financeWithdrawals/lib/withdrawalView';
import type { Withdrawal, WithdrawalFilters } from '../../features/financeWithdrawals/model/withdrawalTypes';
import { useSelfEmployedQuery } from '../../features/selfEmployedReview/api/selfEmployedQueries';
import { rich } from '../../shared/i18n/richText';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { UNKNOWN_COUNT } from '../../shared/lib/countText';
import { tashkentClock } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { PageActionBar } from '../../shared/ui/PageActionBar/PageActionBar';
import { usePageBack, usePageTitle } from '../../shared/ui/PageHeader/pageTitle';
import { Pager } from '../../shared/ui/Pager/Pager';
import { PillSelect } from '../../shared/ui/PillSelect/PillSelect';
import { ReadyRegistry } from './components/ReadyRegistry';
import { RecentActions } from './components/RecentActions';
import { SverkaBanner } from './components/SverkaBanner';
import { WithdrawalDetail } from './components/WithdrawalDetail';
import { WithdrawalDialogs } from './components/WithdrawalDialogs';
import { WithdrawalCards, WithdrawalTable, type Picking } from './components/WithdrawalList';
import { useWithdrawalDecision, type WithdrawalDecision } from './model/useWithdrawalDecision';
import { useWithdrawalEnv, type WithdrawalEnv } from './model/useWithdrawalEnv';
import { useWithdrawalParams, type WithdrawalTab } from './model/withdrawalParams';
import { duration, fullDayClock } from '../../features/financeWithdrawals/lib/withdrawalText';
import styles from './FinanceWithdrawalsPage.module.css';

const PAGE_SIZE = 20;
/** Tablar (dizayn): «O‘tkazilmoqda» faqat kartaga yuborilgan so'rov bo'lsa ko'rinadi (M2). */
const TABS: readonly WithdrawalTab[] = ['ALL', 'REQUESTED', 'APPROVED', 'PAYING', 'PAID', 'REJECTED', 'FAILED'];

type Translate = ReturnType<typeof useTranslation>['t'];

/** Sotuvchining «mavjud» balansi: taklif maydoni, bo'lmasa JShShIR arizasidagi `available` (BE-32, haqiqiy). */
function useAvailable(item: Withdrawal | null, env: WithdrawalEnv): number | null {
  const applicationId = item && item.available == null ? env.directory?.get(String(item.affiliateId))?.applicationId ?? null : null;
  const detail = useSelfEmployedQuery(applicationId);
  if (!item) return null;
  if (item.available != null) return item.available;
  return detail.data?.available ?? null;
}

/** Qidiruv: 300 ms dan keyin URL ga (`q`). */
function SearchBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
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
      <input type="search" value={draft} placeholder={t('mwd.search.placeholder')} aria-label={t('mwd.search')} onChange={(event) => setDraft(event.target.value)} />
    </label>
  );
}

function periodOptions(now: number, t: Translate) {
  return (['7', '30', 'all'] as const).map((value) => {
    const range = periodRange(value, now);
    return { value, label: range ? periodLabel(range) : t('mwd.period.all') };
  });
}

function ListSkeleton() {
  const { t } = useTranslation();
  return (
    <div className={styles.skeleton} aria-busy>
      {[78, 64, 82, 58, 70].map((width, index) => <span key={index} className={ui.bar} style={{ width: `${width}%` }} />)}
      <FraudSpinner>{t('mwd.loading')}</FraudSpinner>
    </div>
  );
}

/** Tasdiq kutayotgan so'rov uchun asosiy amal (telefon pastki paneli). */
function PrimaryBar({ item, env, decision, available }: { item: Withdrawal; env: WithdrawalEnv; decision: WithdrawalDecision; available: number | null }) {
  const { t } = useTranslation();
  if (!env.canAct) return null;
  const context = { meId: env.me?.id ?? null, seller: env.seller(item), available };
  if (item.status === 'REQUESTED') {
    const block = approveBlock(item, context);
    return (
      <PageActionBar>
        <button type="button" className={`${ui.btn} ${ui.primary} ${styles.bigButton} ${ui.wide}`} disabled={Boolean(block) || decision.saving} onClick={() => decision.open('approve', item)} data-testid="withdrawal-approve">
          <ShieldCheck aria-hidden />
          {needsTwo(item) && item.approvals.length ? t('mwd.action.second') : t('mwd.action.approve')}
        </button>
      </PageActionBar>
    );
  }
  if (item.status === 'APPROVED' && !item.autoPayout) {
    return (
      <PageActionBar>
        <button type="button" className={`${ui.btn} ${ui.primary} ${styles.bigButton} ${ui.wide}`} disabled={Boolean(paidBlock(item, context)) || decision.saving} onClick={() => decision.open('paid', item)} data-testid="withdrawal-paid">
          <Check aria-hidden />
          {t('mwd.action.paid')}
        </button>
      </PageActionBar>
    );
  }
  return null;
}

/** Telefon (R8): tanlangan so'rov — alohida sahifa, «Orqaga: Pul yechish so‘rovlari», asosiy amal pastda. */
function PhoneWithdrawalPage({ id }: { id: string }) {
  const { t } = useTranslation();
  const now = useMinuteNow();
  const env = useWithdrawalEnv(now);
  const query = useWithdrawalQuery(id);
  const latest = useWithdrawalsQuery({ page: 1, limit: PAGE_MAX });
  const item = query.data ?? null;
  const decision = useWithdrawalDecision(env, true);
  const available = useAvailable(item, env);
  usePageBack({ path: '/finance/withdrawals', label: t('mwd.back') });
  usePageTitle(item ? env.shortName(item) : t('mwd.title'));

  if (query.isError || (query.isSuccess && !item)) {
    return (
      <div className={styles.page} data-layout="phone">
        <section className={styles.card}>
          <FraudErrorBlock
            title={t('mwd.error.title')}
            text={query.isError ? t('mwd.error.text') : t('mwd.detail.missing')}
            error={query.error}
            onRetry={() => void query.refetch()}
            retrying={query.isFetching}
            testId="withdrawal-detail-error"
          />
        </section>
      </div>
    );
  }
  if (!item) {
    return (
      <div className={styles.page} data-layout="phone">
        <section className={styles.card} aria-busy aria-label={t('mwd.detail.loading')}><ListSkeleton /></section>
      </div>
    );
  }
  return (
    <div className={styles.page} data-layout="phone">
      <WithdrawalDetail item={item} env={env} decision={decision} layout="phone" recent={latest.data?.items ?? []} available={available} />
      <PrimaryBar item={item} env={env} decision={decision} available={available} />
      <WithdrawalDialogs env={env} decision={decision} />
    </div>
  );
}

/** Muddati o'tgan so'rovning sababi: tasdiq, 2-tasdiq, «To‘landi» yoki provayder javobi berilmagan. */
function overdueWhy(item: Withdrawal, t: Translate): string {
  const state = rowState(item);
  if (state === 'second') return t('mwd.overdue.why.second');
  if (state === 'requested') return t('mwd.overdue.why.first');
  if (state === 'paying') return t('mwd.overdue.why.paying');
  return t('mwd.overdue.why.paid');
}

/**
 * «Pul yechish so‘rovlari» (FE-20, MOL-5, moliya-yechish): sverka banneri, tasdiq kutayotganlar va to'lov muddati
 * medianasi, holat tablari, ro'yxat (qidiruv, davr, ommaviy tasdiq), tanlangan so'rov paneli, «So‘nggi amallar» va
 * «To‘lovga tayyor» (bank reestri). Telefonda — kartalar va alohida tafsilot sahifasi.
 */
function WithdrawalsBoard({ phone, routeId }: { phone: boolean; routeId: string | null }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const now = useMinuteNow();
  const env = useWithdrawalEnv(now);
  const { tab, period, search, page, id, update } = useWithdrawalParams();
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  const [pickMode, setPickMode] = useState(false);
  const [phoneLimit, setPhoneLimit] = useState(PAGE_SIZE);
  usePageBack('none');

  const range = useMemo(() => periodRange(period, now), [period, now]);
  const filters = useMemo<WithdrawalFilters>(() => ({ search: search || undefined, from: range?.from, to: range?.to }), [search, range]);
  const status = tab === 'ALL' ? undefined : tab;
  const list = useWithdrawalsQuery(phone ? { status, page: 1, limit: phoneLimit, ...filters } : { status, page, limit: PAGE_SIZE, ...filters });
  const counts = useWithdrawalCountsQuery(filters);
  const requested = useStatusListQuery('REQUESTED');
  const approved = useStatusListQuery('APPROVED');
  const paidList = useStatusListQuery('PAID', range ?? {});
  const latest = useWithdrawalsQuery({ page: 1, limit: PAGE_MAX });
  const decision = useWithdrawalDecision(env, phone, () => {
    setPicked(new Set());
    setPickMode(false);
  });

  const nameOf = (item: Withdrawal) => sellerFullName(item, env.directory);
  const local = Boolean(list.data?.dropped.length);
  // Taklif filtrlari backendda yo'q bo'lsa — eng yangi 100 ta ichida brauzerda filtrlanadi va sahifalanadi.
  const filteredAll = list.data ? (local ? list.data.items.filter((item) => matchesFilters(item, filters, nameOf(item))) : list.data.items) : [];
  const total = list.data ? (local ? filteredAll.length : list.data.total) : 0;
  const pageItems = local && !phone ? filteredAll.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : filteredAll;
  const items = sortRows(pageItems, now);

  const tabCounts = counts.data
    ? counts.data.sample ? countByStatus(counts.data.sample.filter((item) => matchesFilters(item, filters, nameOf(item)))) : counts.data.counts
    : null;
  const paidItems = (paidList.data?.items ?? []).filter((item) => !paidList.data?.dropped.length || matchesFilters(item, { from: range?.from, to: range?.to }, null));
  const medianMs = payMedian(paidItems);
  const pending = requested.data;
  const readyItems = (approved.data?.items ?? []).filter((item) => !item.autoPayout);
  const latestItems = latest.data?.items ?? [];
  const events = useMemo(() => recentEvents(latest.data?.items ?? []), [latest.data]);

  const openItems = [...(requested.data?.items ?? []), ...(approved.data?.items ?? []), ...latestItems.filter((item) => item.status === 'PAYING')];
  const overdue = openItems.filter((item, index) => isOverdue(item, now) && openItems.findIndex((other) => other.id === item.id) === index)
    .sort((a, b) => payDeadline(a) - payDeadline(b));

  const wanted = id ?? routeId;
  const pool = [...items, ...openItems, ...latestItems];
  const pooled = wanted ? pool.find((item) => String(item.id) === wanted) ?? null : null;
  const fetched = useWithdrawalQuery(!phone && wanted && !pooled ? wanted : null).data ?? null;
  const selected = phone ? null : pooled ?? fetched ?? items[0] ?? null;
  const available = useAvailable(selected, env);

  const context = (item: Withdrawal) => ({ meId: env.me?.id ?? null, seller: env.seller(item), available: item.available ?? null });
  const picking: Picking | null = env.canAct ? {
    pickable: (item) => item.status === 'REQUESTED',
    eligible: (item) => bulkEligible(item, context(item)),
    picked,
    onPick: (item, checked) => setPicked((current) => {
      const next = new Set(current);
      if (checked) next.add(String(item.id));
      else next.delete(String(item.id));
      return next;
    }),
    onPickAll: (checked) => setPicked(checked ? new Set(items.filter((item) => bulkEligible(item, context(item))).map((item) => String(item.id))) : new Set()),
  } : null;
  const pickedItems = items.filter((item) => picked.has(String(item.id)));

  const go = (patch: Parameters<typeof update>[0]) => {
    setPicked(new Set());
    setPhoneLimit(PAGE_SIZE);
    update(patch);
  };
  const select = (item: Withdrawal) => {
    if (phone) {
      void navigate(`/finance/withdrawals/${encodeURIComponent(String(item.id))}`);
      return;
    }
    if (routeId) void navigate(`/finance/withdrawals?id=${encodeURIComponent(String(item.id))}`, { replace: true });
    else update({ id: String(item.id) });
  };

  const medianValue = medianMs === null ? t('mwd.head.medianNone') : duration(medianMs, t);
  const head = (
    <div className={styles.head}>
      <h2 data-testid="withdrawal-pending">
        {pending && pending.total > 0
          ? t('mwd.head.pending', { count: pending.total, amount: money(sum(pending.items, (item) => item.amount)) })
          : pending ? t('mwd.head.pendingNone') : t('mwd.title')}
      </h2>
      <div className={styles.meta}>
        <span>
          <RefreshCw aria-hidden />
          <span>{rich(t('mwd.head.refresh'), { time: <strong>{tashkentClock(list.dataUpdatedAt || now)}</strong> })}</span>
        </span>
        <span data-testid="withdrawal-median">
          <Timer aria-hidden />
          <span>
            {range
              ? rich(t('mwd.head.median'), { period: periodShort(range), value: <strong>{medianValue}</strong> })
              : rich(t('mwd.head.medianAll'), { value: <strong>{medianValue}</strong> })}
          </span>
        </span>
      </div>
    </div>
  );

  const tabs = (
    <div className={styles.tabs} role="tablist" aria-label={t('mwd.tabs')}>
      {TABS.filter((value) => value !== 'PAYING' || tab === 'PAYING' || (tabCounts?.PAYING ?? 0) > 0).map((value) => (
        <button
          key={value}
          type="button"
          role="tab"
          aria-selected={tab === value}
          className={styles.tab}
          data-alert={value === 'FAILED' && (tabCounts?.FAILED ?? 0) > 0 ? true : undefined}
          onClick={() => go({ tab: value, page: null, id: null })}
          data-testid={`withdrawal-tab-${value}`}
        >
          {t(`mwd.tab.${value}`)}
          <span className={styles.tabCount}>{tabCounts ? tabCounts[value] : counts.isError ? UNKNOWN_COUNT : '…'}</span>
        </button>
      ))}
    </div>
  );

  const toolbar = (
    <div className={styles.toolbar}>
      <SearchBox value={search} onChange={(value) => go({ search: value || null, page: null, id: null })} />
      <PillSelect
        label={t('mwd.period')}
        value={period}
        icon={Calendar}
        onChange={(value) => go({ period: value, page: null, id: null })}
        options={periodOptions(now, t)}
        onClear={period !== 'all' ? () => go({ period: 'all', page: null, id: null }) : undefined}
        clearLabel={t('mwd.period.clear')}
        className={styles.pill}
      />
    </div>
  );

  const filtered = Boolean(search) || period !== 'all';
  let body;
  if (list.isError && !list.data) {
    body = <FraudErrorBlock title={t('mwd.error.title')} text={t('mwd.error.text')} error={list.error} onRetry={() => void list.refetch()} retrying={list.isFetching} testId="withdrawal-list-error" />;
  } else if (!list.data) {
    body = <ListSkeleton />;
  } else if (!items.length) {
    if (latest.data?.total === 0 && !search) {
      body = (
        <div className={styles.empty} data-testid="withdrawal-empty">
          <span className={ui.emptyIcon} aria-hidden><Inbox /></span>
          <h3>{t('mwd.empty.none')}</h3>
          <p>{t('mwd.empty.noneText', { min: money(env.min) })}</p>
          {env.role === 'FINANCE' ? <button type="button" className={ui.btn} onClick={() => void navigate('/finance/accounts')}>{t('mwd.empty.noneAction')}</button> : null}
        </div>
      );
    } else if (tab !== 'ALL') {
      body = (
        <div className={styles.empty} data-testid="withdrawal-empty">
          <span className={ui.emptyIcon} aria-hidden>{tab === 'FAILED' || tab === 'REJECTED' ? <CircleX /> : <Check />}</span>
          <h3>{t(`mwd.empty.${tab}`)}</h3>
          <p>{tab === 'FAILED' ? t('mwd.empty.FAILEDText') : t('mwd.empty.tabText')}</p>
          <button type="button" className={ui.btn} onClick={() => go({ tab: null, page: null, id: null })}>{t('mwd.empty.all')}</button>
        </div>
      );
    } else {
      body = (
        <div className={styles.empty} data-testid="withdrawal-empty">
          <span className={ui.emptyIcon} aria-hidden><Search /></span>
          <h3>{t('mwd.empty.filtered')}</h3>
          <p>{t('mwd.empty.filteredText')}</p>
          {filtered ? <button type="button" className={ui.btn} onClick={() => go({ search: null, period: 'all', page: null, id: null })}><X aria-hidden />{t('mwd.empty.reset')}</button> : null}
        </div>
      );
    }
  } else if (phone) {
    const shown = pickMode ? items.filter((item) => item.status === 'REQUESTED') : items;
    body = (
      <>
        <WithdrawalCards items={shown} env={env} picking={picking} pickMode={pickMode} />
        <p className={`${styles.phoneMore} ${styles.phoneMoreRow}`}>
          {t('mwd.phone.shown', { shown: shown.length, total: pickMode ? shown.length : total })}
          {!pickMode && shown.length >= total ? <> · {t('mwd.phone.all')}</> : null}
        </p>
        {!pickMode && shown.length < total && phoneLimit < PAGE_MAX ? (
          <button type="button" className={`${ui.btn} ${styles.phoneMoreButton}`} onClick={() => setPhoneLimit((value) => Math.min(PAGE_MAX, value + PAGE_SIZE))}>{t('mwd.phone.more')}</button>
        ) : null}
      </>
    );
  } else {
    body = (
      <>
        <WithdrawalTable
          items={items}
          caption={tab === 'ALL' ? t('mwd.table') : t('mwd.table.tab', { tab: t(`mwd.tab.${tab}`) })}
          selectedId={selected ? String(selected.id) : null}
          env={env}
          picking={picking}
          onSelect={select}
        />
        <div className={styles.pagerRow}>
          <Pager page={page} pageSize={PAGE_SIZE} total={total} onPage={(value) => go({ page: String(value) })} totalLabel={t('mwd.pager', { total })} compact />
        </div>
      </>
    );
  }

  const bulkBar = !phone && pickedItems.length ? (
    <div className={styles.bulk} role="region" aria-label={t('mwd.bulk.region')} data-testid="withdrawal-bulk">
      <strong>{t('mwd.bulk.summary', { count: pickedItems.length, amount: money(sum(pickedItems, (item) => item.amount)) })}</strong>
      <span className={styles.bulkLine} aria-hidden />
      <button type="button" className={styles.smallButton} data-tone="action" disabled={decision.saving} onClick={() => decision.openBulk(pickedItems)}>
        <Check aria-hidden />
        {t('mwd.bulk.approve')}
      </button>
      <button type="button" className={`${styles.ghostButton} ${styles.bulkClear}`} onClick={() => setPicked(new Set())}>{t('mwd.bulk.clear')}</button>
    </div>
  ) : null;

  const phoneHead = phone && list.data && items.length ? (
    pickMode ? (
      <div className={styles.phoneHead} role="region" aria-label={t('mwd.bulk.region')} data-testid="withdrawal-bulk">
        <span><strong>{t('mwd.bulk.summaryShort', { count: pickedItems.length, amount: money(sum(pickedItems, (item) => item.amount)) })}</strong></span>
        <button type="button" className={ui.btn} onClick={() => { setPickMode(false); setPicked(new Set()); }}>{t('mwd.bulk.cancel')}</button>
      </div>
    ) : (
      <div className={styles.phoneHead}>
        <span>{t('mwd.phone.count', { count: total })}</span>
        {picking && (tabCounts?.REQUESTED ?? 0) > 0 ? (
          <button type="button" className={ui.btn} onClick={() => setPickMode(true)}><ListChecks aria-hidden />{t('mwd.bulk.pick')}</button>
        ) : null}
      </div>
    )
  ) : null;

  const overdueAlert = overdue.length ? (
    <div className={`${ui.alert} ${styles.overdue}`} role="alert" data-testid="withdrawal-overdue">
      <Ban aria-hidden />
      <div>
        <p><strong>{t('mwd.overdue.title', { count: overdue.length })}</strong></p>
        <p>{t('mwd.overdue.text', { name: env.shortName(overdue[0]), amount: money(overdue[0].amount), deadline: fullDayClock(payDeadline(overdue[0])), why: overdueWhy(overdue[0], t) })}</p>
        <button type="button" className={styles.overdueLink} onClick={() => select(overdue[0])}>{t('mwd.overdue.open')}</button>
      </div>
    </div>
  ) : null;

  return (
    <div className={styles.page} data-layout={phone ? 'phone' : undefined}>
      <SverkaBanner now={now} canOpen={env.role === 'FINANCE' || env.role === 'SUPERADMIN'} />
      {head}
      {tabs}
      {overdueAlert}
      <div className={styles.board} data-single={phone || !selected || undefined}>
        <section className={`${styles.card} ${styles.listCard} ${styles.listArea}`} aria-label={t('mwd.list')} data-phone={phone || undefined} data-testid="withdrawal-list">
          {toolbar}
          {local ? <p className={styles.localNote}>{t('mwd.filter.local')}</p> : null}
          {bulkBar}
          {phoneHead}
          {body}
        </section>
        {selected ? (
          <div className={styles.detailArea}>
            <WithdrawalDetail key={String(selected.id)} item={selected} env={env} decision={decision} layout="panel" recent={latestItems} available={available} />
          </div>
        ) : null}
        <div className={styles.recentArea}>
          <RecentActions events={events} env={env} loading={latest.isPending} error={latest.isError ? latest.error : null} onRetry={() => void latest.refetch()} />
        </div>
      </div>
      <ReadyRegistry items={readyItems} env={env} decision={decision} />
      {phone && pickMode && pickedItems.length ? (
        <PageActionBar>
          <button type="button" className={`${ui.btn} ${ui.primary} ${styles.bigButton} ${ui.wide}`} disabled={decision.saving} onClick={() => decision.openBulk(pickedItems)}>
            <Check aria-hidden />
            {t('mwd.bulk.approveN', { count: pickedItems.length })}
          </button>
        </PageActionBar>
      ) : null}
      <WithdrawalDialogs env={env} decision={decision} />
    </div>
  );
}

export default function FinanceWithdrawalsPage() {
  const { withdrawalId } = useParams();
  const phone = useMediaQuery('(max-width: 767.98px)');
  if (phone && withdrawalId) return <PhoneWithdrawalPage id={withdrawalId} />;
  return <WithdrawalsBoard phone={phone} routeId={withdrawalId ?? null} />;
}
