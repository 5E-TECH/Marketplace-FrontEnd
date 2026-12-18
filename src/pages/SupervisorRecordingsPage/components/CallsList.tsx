import { Archive, AudioLines, CalendarDays, CircleX, Flag, LoaderCircle, RotateCcw, Search, SearchX } from 'lucide-react';
import { useCallback, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CALL_TABS, type CallsPage } from '../../../features/supervisor/model/supervisorTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadIdFromText, leadNumber } from '../../../shared/lib/leadNumber';
import { tashkentClock, tashkentDate, tashkentDay } from '../../../shared/lib/tashkentTime';
import { formatAudioTime } from '../../../shared/ui/AudioPlayer/audioTime';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { Pager } from '../../../shared/ui/Pager/Pager';
import { PillSelect } from '../../../shared/ui/PillSelect/PillSelect';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import { callViewOf, missedReasonOf, type CallView } from '../model/callView';
import { periodOptionsOf, resultOptionsOf, tabCounts } from '../model/listOptions';
import { CALLS_PAGE_SIZE, type CallPeriod, type RecordingsParams } from '../model/recordingsParams';
import { useSearchDraft } from '../model/useSearchDraft';
import { OperatorPill, type OperatorOption } from './OperatorPill';
import styles from './CallsList.module.css';

type Translate = ReturnType<typeof useTranslation>['t'];

export interface CallsListProps {
  params: RecordingsParams;
  onChange: (patch: Partial<RecordingsParams>) => void;
  /** Tanlangan qatorga havola (`?…&call=`). */
  hrefOf: (callId: string) => string;
  page: CallsPage | undefined;
  /** «Hammasi» soni boshqa tab ochiq turganda (alohida so'rov). */
  allTotal: number | null;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  operators: readonly OperatorOption[];
  operatorsTotal: number | null;
  /** Ro'yxatda ajratilgan qator (URL dagi yoki birinchi tayyor yozuv). */
  selectedId: string | null;
  now: number;
}

/**
 * Yozuvlar ro'yxati (nazoratchi-yozuvlar chap ustun): tablar (Hammasi, Yozuvsiz, Nizoli), qidiruv, filtrlar (Operator,
 * Davr, Natija), qatorlar — vaqt, lid · mijoz, natija belgisi va davomiylik; pastda sahifalash.
 */
export function CallsList({ params, onChange, hrefOf, page, allTotal, loading, error, onRetry, operators, operatorsTotal, selectedId, now }: CallsListProps) {
  const { t } = useTranslation();
  const [search, setSearch] = useSearchDraft(params.search, useCallback((next: string) => onChange({ search: next, page: 1 }), [onChange]));
  const today = tashkentDate(now);
  const counts = tabCounts(params, page, allTotal);
  const views = (page?.items ?? []).map((call) => callViewOf(call, now));
  const operatorName = operators.find((option) => option.id === params.operatorId)?.name ?? null;
  const periodOptions = periodOptionsOf(t);
  const resultOptions = resultOptionsOf(t);

  let body: ReactNode;
  if (!page && loading) {
    body = (
      <ul className={styles.rows} aria-busy>
        {[0, 1, 2, 3].map((index) => <li key={index} className={styles.skeleton}><span /><span /><span /></li>)}
      </ul>
    );
  } else if (!page && error) {
    body = <div className={styles.error}><LoadError error={error} onRetry={onRetry} heading={t('nrec.error')} /></div>;
  } else if (!views.length) {
    body = <EmptyList t={t} params={params} page={page} operatorName={operatorName} onWiden={() => onChange({ period: 'week', page: 1 })} onClearFilters={() => onChange({ operatorId: null, period: 'all', result: null, page: 1 })} />;
  } else {
    body = (
      <ul className={styles.rows} data-testid="calls-list" aria-busy={loading || undefined}>
        {views.map((view) => (
          <CallRow key={view.id} view={view} href={hrefOf(view.id)} selected={view.id === selectedId} showOperator={!params.operatorId} showDate={tashkentDate(view.at) !== today} />
        ))}
      </ul>
    );
  }

  return (
    <section className={styles.list} aria-labelledby="calls-list-title" data-testid="calls-panel">
      <div className={styles.head}>
        <h2 id="calls-list-title" className={styles.title}>{t('nrec.list.title')}</h2>
        <span className={styles.headNote}>{params.tab === 'disputed' ? t('nrec.list.disputedNote') : t('nrec.list.newest')}</span>
      </div>
      <div className={styles.padded}>
        <div className={styles.tabs} role="tablist" aria-label={t('nrec.tabs')}>
          {CALL_TABS.map((tab) => (
            <button key={tab} type="button" role="tab" className={styles.tab} aria-selected={params.tab === tab} onClick={() => onChange({ tab, page: 1, callId: null })}>
              {t(`nrec.tab.${tab}`)}
              {counts[tab] === null ? null : <span className={styles.tabCount}>{counts[tab]}</span>}
            </button>
          ))}
        </div>
      </div>
      <div className={styles.filters} role="search" aria-label={t('nrec.filters')}>
        <div className={styles.search}>
          <Search aria-hidden />
          <input type="search" aria-label={t('nrec.searchLabel')} placeholder={t('nrec.search')} value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        <OperatorPill value={params.operatorId} options={operators} total={operatorsTotal} today={params.period === 'today'} onChange={(operatorId) => onChange({ operatorId, page: 1 })} />
        <PillSelect
          className={styles.pillSelect}
          label={t('nrec.f.period')}
          icon={CalendarDays}
          value={params.period === 'all' ? '' : params.period}
          options={periodOptions}
          onChange={(value) => onChange({ period: (value || 'all') as CallPeriod, page: 1 })}
          onClear={() => onChange({ period: 'all', page: 1 })}
          clearLabel={t('nrec.f.clear', { name: t('nrec.f.period') })}
        />
        <PillSelect
          className={styles.pillSelect}
          label={t('nrec.f.result')}
          value={params.result ?? ''}
          options={resultOptions}
          onChange={(value) => onChange({ result: (value || null) as RecordingsParams['result'], page: 1 })}
          onClear={() => onChange({ result: null, page: 1 })}
          clearLabel={t('nrec.f.clear', { name: t('nrec.f.result') })}
        />
      </div>
      {body}
      {page && page.total > 0 ? (
        <div className={styles.pager}>
          <Pager page={params.page} pageSize={CALLS_PAGE_SIZE} total={page.total} totalLabel={t('nrec.total', { count: page.total })} onPage={(next) => onChange({ page: next })} compact />
        </div>
      ) : null}
    </section>
  );
}

function CallRow({ view, href, selected, showOperator, showDate }: { view: CallView; href: string; selected: boolean; showOperator: boolean; showDate: boolean }) {
  const { t } = useTranslation();
  const { call } = view;
  const extra = view.state === 'LIVE' ? t('nrec.row.liveSub') : view.state === 'PENDING' && !call.outcome ? t('nrec.row.pendingSub') : null;
  const sub = [showOperator ? call.operatorName : null, view.state === 'PENDING' && !call.outcome ? null : call.productName, extra].filter(Boolean).join(' · ');
  return (
    <li>
      <Link to={href} replace className={styles.row} aria-current={selected || undefined} data-testid="call-row" data-call={call.id} data-state={view.state}>
        <span className={styles.time}>
          <span>{tashkentClock(view.at)}</span>
          {showDate ? <span className={styles.date}>{tashkentDay(view.at).slice(0, 5)}</span> : null}
        </span>
        <span className={styles.main}>
          <span className={styles.name}>{view.title}</span>
          {sub ? <span className={styles.sub}>{sub}</span> : null}
        </span>
        <span className={styles.side}>
          <RowBadge view={view} />
          <RowFoot view={view} />
        </span>
      </Link>
    </li>
  );
}

export function RowBadge({ view }: { view: CallView }) {
  const { t } = useTranslation();
  if (view.state === 'LIVE') return <span className={styles.live}><span aria-hidden />{t('nrec.row.live')}</span>;
  if (view.state === 'PENDING' && !view.result) return <span className={styles.chip}><LoaderCircle aria-hidden />{t('nrec.row.pending')}</span>;
  if (view.state === 'EXPIRED') return <span className={styles.chip}><Archive aria-hidden />{t('nrec.row.expired')}</span>;
  return view.result ? <StatusBadge family="lead" code={view.result} /> : null;
}

function RowFoot({ view }: { view: CallView }) {
  const { t } = useTranslation();
  const { call } = view;
  if (view.disputed && view.keptUntil !== null) {
    return <span className={styles.flag}><Flag aria-hidden />{t('nrec.row.disputed', { date: tashkentDay(view.keptUntil) })}</span>;
  }
  if (view.state === 'MISSING') return <span className={styles.flag}><CircleX aria-hidden />{t('nrec.row.missing')}</span>;
  if (view.state === 'NO_TALK') return <span className={styles.reason}>{t(`nrec.row.${missedReasonOf(call)}`)}</span>;
  if (view.state === 'EXPIRED' || (view.state === 'PENDING' && !view.result)) return null;
  return view.seconds === null ? null : <span className={styles.duration}>{formatAudioTime(view.seconds)}</span>;
}

export function EmptyList({ t, params, page, operatorName, onWiden, onClearFilters }: { t: Translate; params: RecordingsParams; page: CallsPage | undefined; operatorName: string | null; onWiden: () => void; onClearFilters: () => void }) {
  // Lid raqami bo'yicha qidiruv bo'sh (admin-yozuvlar.holatlar «Qidiruv bo‘sh»): operator va davr filtrlarini tozalash.
  // Server rad etgan filtr (masalan «Natija») bo'lsa — bo'shlik sababi u, pastdagi «serverda hali yoqilmagan» matni.
  const leadId = params.tab === 'all' && !page?.dropped.length ? leadIdFromText(params.search) : null;
  if (leadId) {
    const narrowed = Boolean(params.operatorId) || params.period !== 'all' || Boolean(params.result);
    return (
      <div className={styles.emptyRow} role="status" data-testid="calls-empty">
        <span className={styles.emptyRowIcon} aria-hidden><SearchX /></span>
        <span className={styles.emptyRowBody}>
          <span className={styles.emptyRowTitle}>{t('nrec.empty.lead', { lead: leadNumber(leadId) })}</span>
          <span className={styles.emptyRowText}>{t('nrec.empty.leadText')}</span>
        </span>
        {narrowed ? <button type="button" className={styles.emptyRowAction} onClick={onClearFilters}><RotateCcw aria-hidden />{t('nrec.empty.clearFilters')}</button> : null}
      </div>
    );
  }
  let title: string;
  let text: string | null;
  let widen = false;
  if (params.tab === 'missing') {
    title = t('nrec.empty.missing');
    text = t('nrec.empty.missingText');
  } else if (params.tab === 'disputed') {
    title = t('nrec.empty.disputed');
    text = page?.dropped.includes('disputed') ? t('nrec.empty.disputedOff') : t('nrec.empty.disputedText');
  } else if (page?.dropped.some((name) => name === 'search' || name === 'result')) {
    title = t('nrec.empty.filterOff');
    text = t('nrec.empty.filterOffText');
  } else if (params.search.trim() || params.result) {
    title = t('nrec.empty.filtered');
    text = t('nrec.empty.filteredText');
  } else if (operatorName) {
    title = params.period === 'today' ? t('nrec.empty.operatorToday', { name: operatorName }) : t('nrec.empty.operatorPeriod', { name: operatorName });
    widen = params.period === 'today' || params.period === 'yesterday';
    text = widen ? t('nrec.empty.widen') : null;
  } else {
    title = t('nrec.empty.none');
    widen = params.period === 'today' || params.period === 'yesterday';
    text = widen ? t('nrec.empty.widen') : null;
  }
  return (
    <div className={styles.empty} role="status" data-testid="calls-empty">
      <span className={styles.emptyIcon} aria-hidden><AudioLines /></span>
      <p className={styles.emptyTitle}>{title}</p>
      {text ? <p className={styles.emptyText}>{text}</p> : null}
      {widen ? <button type="button" className={styles.emptyAction} onClick={onWiden}><CalendarDays aria-hidden />{t('nrec.empty.week')}</button> : null}
    </div>
  );
}
