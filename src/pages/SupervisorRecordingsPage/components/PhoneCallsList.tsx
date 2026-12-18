import { AudioLines, ChevronDown, CircleX, Flag, ListFilter, Search, X } from 'lucide-react';
import { useCallback, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CALL_TABS } from '../../../features/supervisor/model/supervisorTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDate, tashkentDay } from '../../../shared/lib/tashkentTime';
import { formatAudioTime } from '../../../shared/ui/AudioPlayer/audioTime';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { statusKey } from '../../../shared/ui/StatusBadge/statusConfig';
import { callViewOf, missedReasonOf, type CallView } from '../model/callView';
import { tabCounts } from '../model/listOptions';
import { usePlayback } from '../model/playback';
import { CALLS_PAGE_SIZE, type RecordingsParams } from '../model/recordingsParams';
import { useSearchDraft } from '../model/useSearchDraft';
import { EmptyList, RowBadge, type CallsListProps } from './CallsList';
import { FiltersSheet } from './PhoneSheets';
import list from './CallsList.module.css';
import styles from './PhoneCallsList.module.css';

/**
 * Telefon ro'yxati (nazoratchi-yozuvlar.mobil, holatlar 19–24): tablar, qidiruv va «Filtrlar» varag'i, tanlangan
 * filtrlar chiplari, kartochkalar (lid · mijoz, natija, vaqt · mahsulot, davomiylik yoki ijro vaqti) va
 * «Yana 10 ta qo‘ng‘iroq». Qator pleyer sahifasini ochadi.
 */
export function PhoneCallsList({ params, onChange, hrefOf, page, allTotal, loading, error, onRetry, operators, operatorsTotal, selectedId, now }: CallsListProps) {
  const { t } = useTranslation();
  const [search, setSearch] = useSearchDraft(params.search, useCallback((next: string) => onChange({ search: next, page: 1 }), [onChange]));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const today = tashkentDate(now);
  const counts = tabCounts(params, page, allTotal);
  const views = (page?.items ?? []).map((call) => callViewOf(call, now));
  const operatorName = operators.find((option) => option.id === params.operatorId)?.name ?? null;

  // Chiplar (mobil): operator, davr (operator tanlanganda yoki «Bugun» dan boshqa davr), natija.
  const chips: Array<{ key: string; label: string; clear: Partial<RecordingsParams> }> = [];
  if (params.operatorId) chips.push({ key: 'operator', label: operatorName ?? params.operatorId, clear: { operatorId: null, page: 1 } });
  if (params.period !== 'all' && (params.operatorId || params.period !== 'today')) chips.push({ key: 'period', label: t(`nrec.period.${params.period}`), clear: { period: 'all', page: 1 } });
  if (params.result) chips.push({ key: 'result', label: t(statusKey('lead', params.result)), clear: { result: null, page: 1 } });

  const total = page?.total ?? 0;
  const shown = views.length;
  let body: ReactNode;
  if (!page && loading) {
    body = (
      <ul className={styles.rows} aria-busy>
        {[0, 1, 2, 3].map((index) => <li key={index} className={styles.skeleton}><span /><span /></li>)}
      </ul>
    );
  } else if (!page && error) {
    body = <div className={styles.error}><LoadError error={error} onRetry={onRetry} heading={t('nrec.error')} /></div>;
  } else if (!views.length) {
    body = <EmptyList t={t} params={params} page={page} operatorName={operatorName} onWiden={() => onChange({ period: 'week', page: 1 })} onClearFilters={() => onChange({ operatorId: null, period: 'all', result: null, page: 1 })} />;
  } else {
    body = (
      <>
        <ul className={styles.rows} data-testid="calls-list" aria-busy={loading || undefined}>
          {views.map((view) => (
            <PhoneRow key={view.id} view={view} href={hrefOf(view.id)} selected={view.id === selectedId} showOperator={!params.operatorId} showDate={tashkentDate(view.at) !== today} />
          ))}
        </ul>
        <div className={styles.foot}>
          {shown < total ? (
            <button type="button" className={styles.more} onClick={() => onChange({ page: params.page + 1 })} disabled={loading} data-testid="calls-more">
              <ChevronDown aria-hidden />{t('nrec.m.more', { count: Math.min(CALLS_PAGE_SIZE, total - shown) })}
            </button>
          ) : null}
          <p className={styles.shown} role="status">
            {total === 1 ? t('nrec.m.single', { count: 1 }) : shown < total ? t('nrec.m.shown', { shown, total }) : t('nrec.m.shownAll', { shown, total })}
          </p>
        </div>
      </>
    );
  }

  return (
    <>
      <div className={`${list.tabs} ${styles.tabs}`} role="tablist" aria-label={t('nrec.tabs')}>
        {CALL_TABS.map((tab) => (
          <button key={tab} type="button" role="tab" className={list.tab} aria-selected={params.tab === tab} onClick={() => onChange({ tab, page: 1, callId: null })}>
            {t(`nrec.tab.${tab}`)}
            {counts[tab] === null ? null : <span className={list.tabCount}>{counts[tab]}</span>}
          </button>
        ))}
      </div>

      <div className={styles.filterArea}>
        <div className={styles.searchRow} role="search" aria-label={t('nrec.filters')}>
          <div className={styles.search}>
            <Search aria-hidden />
            <input type="search" aria-label={t('nrec.searchLabel')} placeholder={t('nrec.m.search')} value={search} onChange={(event) => setSearch(event.target.value)} />
          </div>
          <button
            type="button"
            className={styles.filtersButton}
            aria-haspopup="dialog"
            aria-expanded={filtersOpen}
            aria-label={chips.length ? t('nrec.m.filtersCount', { count: chips.length }) : undefined}
            onClick={() => setFiltersOpen(true)}
            data-testid="calls-filters"
          >
            <ListFilter aria-hidden />{t('nrec.m.filters')}
            {chips.length ? <span className={styles.filtersCount}>{chips.length}</span> : null}
          </button>
        </div>
        {chips.length ? (
          <div className={styles.chips}>
            {chips.map((chip) => (
              <span key={chip.key} className={styles.chip}>
                {chip.label}
                <button type="button" aria-label={t('nrec.m.removeChip', { name: chip.label })} onClick={() => onChange(chip.clear)}><X aria-hidden /></button>
              </span>
            ))}
          </div>
        ) : null}
      </div>

      <section className={styles.card} aria-label={t('nrec.list.title')} data-testid="calls-panel">
        {body}
      </section>

      <FiltersSheet
        open={filtersOpen}
        params={params}
        onChange={onChange}
        operators={operators}
        operatorsTotal={operatorsTotal}
        total={page?.total ?? null}
        onClose={() => setFiltersOpen(false)}
      />
    </>
  );
}

function PhoneRow({ view, href, selected, showOperator, showDate }: { view: CallView; href: string; selected: boolean; showOperator: boolean; showDate: boolean }) {
  const { t } = useTranslation();
  const playback = usePlayback();
  const { call } = view;
  const pendingNoResult = view.state === 'PENDING' && !call.outcome;
  const time = showDate ? `${tashkentDay(view.at).slice(0, 5)}, ${tashkentClock(view.at)}` : tashkentClock(view.at);
  const sub = [time, showOperator ? call.operatorName : null, pendingNoResult ? t('nrec.row.pendingSub') : call.productName].filter(Boolean).join(' · ');
  const active = playback && playback.view.id === view.id && playback.requested ? playback : null;

  let side: ReactNode = null;
  if (active) {
    side = <span className={styles.playing}><AudioLines aria-hidden />{`${formatAudioTime(active.current)} / ${formatAudioTime(active.duration)}`}</span>;
  } else if (view.state === 'MISSING') {
    side = <span className={styles.missing}><CircleX aria-hidden />{t('nrec.row.missing')}</span>;
  } else if (view.state === 'NO_TALK') {
    side = <span className={styles.reason}>{t(`nrec.row.${missedReasonOf(call)}`)}</span>;
  } else if (view.state !== 'EXPIRED' && !pendingNoResult && view.seconds !== null) {
    side = <span className={styles.duration}>{formatAudioTime(view.seconds)}</span>;
  }
  let third: ReactNode = null;
  if (view.state === 'LIVE') third = <span className={styles.third}>{t('nrec.m.liveLine')}</span>;
  else if (view.disputed && view.keptUntil !== null) third = <span className={styles.disputed}><Flag aria-hidden />{t('nrec.m.disputedLine', { date: tashkentDay(view.keptUntil) })}</span>;

  return (
    <li>
      <Link to={href} className={styles.row} aria-current={selected || undefined} data-testid="call-row" data-call={call.id} data-state={view.state}>
        <span className={styles.line}>
          <span className={styles.name}>{view.title}</span>
          <RowBadge view={view} />
        </span>
        <span className={styles.line} data-baseline>
          <span className={styles.sub}>{sub}</span>
          {side ? <span className={styles.side}>{side}</span> : null}
        </span>
        {third}
      </Link>
    </li>
  );
}
