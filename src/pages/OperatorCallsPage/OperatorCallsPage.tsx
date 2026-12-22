import { Calendar, Headset, Info, Lock, PhoneOff, RotateCcw, Search, SearchX } from 'lucide-react';
import { useId, useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { isSingleDay, rangeText, writePeriod, type Period } from '../../features/adminMetrics/lib/period';
import { usePeriod } from '../../features/adminMetrics/lib/usePeriod';
import { PeriodPicker } from '../../features/adminMetrics/ui/PeriodPicker';
import { useCurrentUserQuery } from '../../features/auth/api/useCurrentUserQuery';
import { useOperatorCallCountsQuery, useOperatorCallsQuery, useOperatorPeriodAttemptsQuery } from '../../features/operator/api/operatorCallsQueries';
import { enrichCalls } from '../../features/operator/lib/operatorCallRows';
import { OPERATOR_CALL_TABS, type OperatorCallTab } from '../../features/operator/model/operatorCallsTypes';
import { OperatorPhoneStub } from '../../features/operator/ui/OperatorPhoneStub';
import { CALL_RESULTS, type CallResult } from '../../features/supervisor/model/supervisorTypes';
import { rich } from '../../shared/i18n/richText';
import type { TranslationKey } from '../../shared/i18n/translations';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { shortPersonName } from '../../shared/lib/personName';
import { addDays, tashkentClock, tashkentDate, tashkentDay } from '../../shared/lib/tashkentTime';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { useNow } from '../../shared/lib/useNow';
import { formatAudioTime } from '../../shared/ui/AudioPlayer/audioTime';
import { LoadError } from '../../shared/ui/LoadError/LoadError';
import { Pager } from '../../shared/ui/Pager/Pager';
import { PillSelect } from '../../shared/ui/PillSelect/PillSelect';
import { callViewOf, KEEP_DAYS, type CallView } from '../SupervisorRecordingsPage/model/callView';
import { PlaybackScope } from '../SupervisorRecordingsPage/components/PlaybackScope';
import { resultOptionsOf } from '../SupervisorRecordingsPage/model/listOptions';
import { usePlayback } from '../SupervisorRecordingsPage/model/playback';
import { CallsTable } from './components/CallsTable';
import { InlinePlayer } from './components/InlinePlayer';
import styles from './OperatorCallsPage.module.css';

/** Dizayn: «1–10 / 38 ta yozuv». */
const PAGE_SIZE = 10;
const FILTER_KEYS = ['q', 'result', 'product', 'davr', 'dan', 'gacha'] as const;
const SKELETON_ROWS = 6;

const parseTab = (value: string | null): OperatorCallTab => ((OPERATOR_CALL_TABS as readonly string[]).includes(value ?? '') ? (value as OperatorCallTab) : 'all');
const parseResult = (value: string | null): CallResult | undefined => ((CALL_RESULTS as readonly string[]).includes(value ?? '') ? (value as CallResult) : undefined);

/**
 * «Mening qo‘ng‘iroqlarim» (operator-qongiroqlarim, №105; TEL-3, TEL-6, TEL-7): operatorning o'z qo'ng'iroqlari va
 * yozuvlari — BE-15 `GET /operator/calls` (server faqat o'zinikini beradi). Tablar «Hammasi / Suhbat bo‘lgan /
 * Javobsiz», qidiruv, davr, natija va mahsulot filtrlari; ▶ — qator ostida pleyer (`POST /calls/{id}/recording-link`,
 * audit `call.recording.listen`). Yozuv holatlari: tayyorlanmoqda, topilmadi, 90 kundan keyin o'chirilgan; nizoli — 1 yil.
 * Telefonda ish joyi ochilmaydi (karkas-E 4.7).
 */
export default function OperatorCallsPage() {
  const phone = useMediaQuery('(max-width: 767.98px)');
  return phone ? <PhoneView /> : <DesktopView />;
}

function DesktopView() {
  const { t } = useTranslation();
  const now = useNow();
  const headingId = useId();
  const searchId = useId();
  const me = useCurrentUserQuery().data?.name ?? '';
  const [params, setParams] = useSearchParams();
  const { period, today } = usePeriod('today');

  const tab = parseTab(params.get('tab'));
  const result = parseResult(params.get('result'));
  const productId = params.get('product') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [search, setSearch] = useState(params.get('q') ?? '');
  const term = useDebouncedValue(search.trim(), 300);
  const [selected, setSelected] = useState<{ id: string; autoPlay: boolean } | null>(null);

  const base = { from: period.from, to: period.to };
  const filters = { ...base, ...(result ? { result } : {}), ...(productId ? { productId } : {}), ...(term ? { search: term } : {}) };
  const filtered = Boolean(term || result || productId);
  const calls = useOperatorCallsQuery({ ...filters, tab, page, limit: PAGE_SIZE });
  const counts = useOperatorCallCountsQuery(filters);
  // Sarlavhadagi son — davrning hamma qo'ng'irog'i (filtrdan qat'i nazar; filtr bo'lmasa — o'sha so'rov).
  const periodCounts = useOperatorCallCountsQuery(base);
  const attempts = useOperatorPeriodAttemptsQuery(period.from, period.to);

  const data = calls.data;
  const rows = useMemo(() => enrichCalls(data?.items ?? [], attempts.data?.items), [data, attempts.data]);
  const total = data?.total ?? 0;
  const periodTotal = periodCounts.data?.all ?? null;
  const selectedRow = selected ? rows.find((row) => row.id === selected.id) ?? null : null;

  const update = (patch: Record<string, string | undefined>, keepPage = false) => {
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!keepPage) next.delete('page');
    setParams(next, { replace: true });
  };
  const changePeriod = (next: Period) => {
    const url = writePeriod(new URLSearchParams(window.location.search), next);
    url.delete('page');
    setParams(url, { replace: true });
  };
  const resetFilters = () => {
    setSearch('');
    update(Object.fromEntries(FILTER_KEYS.map((key) => [key, undefined])));
  };

  const loading = calls.isPending;
  const failed = calls.isError && !data;
  // 90 kun o'tgan davr: yozuvlar o'chirilgan, qatorlar qoladi (TEL-6).
  const expired = addDays(period.to, KEEP_DAYS) < today;
  const periodFiltered = period.kind !== 'today';

  let title: string;
  let subtitle: ReactNode = t('oqc.subtitle');
  if (loading || failed || periodTotal === null) {
    title = t('nav.myCalls');
    subtitle = loading ? <span className={styles.loadingLine} role="status"><span className={styles.ring} aria-hidden />{t('oqc.loading')}</span> : null;
  } else if (periodTotal === 0 && !filtered && tab === 'all') {
    title = t('nav.myCalls');
  } else if (expired) {
    title = t('oqc.titlePast', { period: rangeText(period.from, period.to), count: periodTotal });
    subtitle = t('oqc.expiredSubtitle');
  } else if (isSingleDay(period) && period.to === today) {
    title = t('oqc.titleToday', { count: periodTotal });
  } else {
    title = t('oqc.titlePeriod', { period: rangeText(period.from, period.to), count: periodTotal });
  }

  const tabCount = (value: OperatorCallTab) => {
    if (counts.isPending || counts.isError || !counts.data) return '—';
    return String(counts.data[value === 'all' ? 'all' : value === 'talked' ? 'talked' : 'missed']);
  };

  const products = data?.products ?? [];
  const productOptions = [{ value: '', label: t('nrec.f.all') }, ...products.map((item) => ({ value: item.id, label: item.name }))];
  if (productId && !products.some((item) => item.id === productId)) productOptions.push({ value: productId, label: productId });
  const periodValue = period.kind === 'today' || period.kind === 'yesterday' || period.kind === 'last7' || period.kind === 'last30' || period.kind === 'thisMonth'
    ? t('oqc.period.value', { name: t(`dsh.period.${period.kind}` as TranslationKey), range: rangeText(period.from, period.to) })
    : rangeText(period.from, period.to);

  const playCall = (view: CallView) => setSelected({ id: view.id, autoPlay: true });

  const skeleton = (
    <tbody aria-hidden>
      {Array.from({ length: SKELETON_ROWS }, (_, index) => (
        <tr key={index} className={styles.skeletonRow}>
          <td><span style={{ width: 40 }} /></td>
          <td><span style={{ width: 96 }} /></td>
          <td><span style={{ width: 130 }} /></td>
          <td className={styles.colAnswer}><span style={{ width: 90 }} /></td>
          <td className={styles.colDuration}><span style={{ width: 44 }} data-end /></td>
          <td><span style={{ width: 110 }} data-pill /></td>
          <td><span style={{ width: 36 }} data-end /></td>
        </tr>
      ))}
    </tbody>
  );

  let body: ReactNode = null;
  if (loading) body = skeleton;
  else if (failed) body = <MessageBody><LoadError variant="row" error={calls.error} onRetry={() => void calls.refetch()} title={t('oqc.error.title')} /></MessageBody>;
  else if (!rows.length) {
    if (data?.dropped.length) {
      body = <MessageBody><Message icon={<SearchX />} title={t('oqc.empty.filterOff')} text={t('oqc.empty.filterOffText')} action={<ClearButton onClick={resetFilters} label={t('oqc.empty.clear')} />} /></MessageBody>;
    } else if (filtered || tab !== 'all') {
      const name = term ? t('oqc.empty.searchTitle', { term }) : tab === 'talked' ? t('oqc.empty.talkedTitle') : tab === 'missed' ? t('oqc.empty.missedTitle') : t('oqc.empty.filteredTitle');
      body = <MessageBody><Message icon={<SearchX />} title={name} text={t('oqc.empty.filteredText')} action={filtered ? <ClearButton onClick={resetFilters} label={t('oqc.empty.clear')} /> : null} /></MessageBody>;
    } else if (period.kind === 'today') {
      body = (
        <MessageBody>
          <div className={styles.empty} data-testid="operator-calls-empty">
            <span className={styles.emptyIcon} aria-hidden><PhoneOff /></span>
            <h2>{t('oqc.empty.todayTitle')}</h2>
            <p>{t('oqc.empty.todayText')}</p>
            <div className={styles.emptyActions}>
              <Link to="/operator" className={styles.primary}><Headset aria-hidden />{t('oqc.empty.toWorkspace')}</Link>
            </div>
          </div>
        </MessageBody>
      );
    } else {
      body = <MessageBody><Message icon={<PhoneOff />} title={t('oqc.empty.periodTitle')} text={t('oqc.empty.periodText')} action={<ClearButton onClick={resetFilters} label={t('oqc.empty.toToday')} />} /></MessageBody>;
    }
  }

  const showDate = !isSingleDay(period);
  const playerOf = (view: CallView) => {
    const who = shortPersonName(view.call.operatorName ?? me) || '—';
    const day = tashkentDate(view.at) === today ? t('oqc.player.today') : tashkentDay(view.at);
    const subtitleText = [who, `${day} ${tashkentClock(view.at)}`, view.seconds === null ? null : formatAudioTime(view.seconds)].filter(Boolean).join(' · ');
    // BE-52 `retention.keepUntil`: oddiy muddat kunlari bilan, nizo belgilagan muddat — «nizoli — 1 yil».
    let keptTemplate: string;
    if (view.keptByDispute) keptTemplate = t('oqc.player.keptDisputed');
    else keptTemplate = view.keepDays === null ? t('oqc.player.keptPlain') : t('oqc.player.kept', { days: view.keepDays });
    const kept = view.keptUntil === null ? null : rich(keptTemplate, { date: <strong>{tashkentDay(view.keptUntil)}</strong> });
    return <PlayerSlot title={view.title} subtitle={subtitleText} kept={kept} />;
  };

  const selectedView = selectedRow ? callViewOf(selectedRow, now) : null;

  return (
    <div className={styles.page} data-testid="operator-calls-page">
      <section className={styles.card} aria-labelledby={headingId} aria-busy={loading || undefined}>
        <div className={styles.head}>
          <div className={styles.headText}>
            <h2 id={headingId} data-testid="operator-calls-title">{title}</h2>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          <div className={styles.tabs} role="tablist" aria-label={t('oqc.tabs')}>
            {OPERATOR_CALL_TABS.map((value) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={tab === value}
                className={styles.tab}
                data-testid={`operator-calls-tab-${value}`}
                onClick={() => {
                  setSelected(null);
                  update({ tab: value === 'all' ? undefined : value });
                }}
              >
                {t(`oqc.tab.${value}` as TranslationKey)}
                <span className={styles.tabCount}>{tabCount(value)}</span>
              </button>
            ))}
          </div>
        </div>

        <div className={styles.filters} role="search" aria-label={t('oqc.filters')}>
          <span className={styles.search}>
            <Search aria-hidden />
            <label htmlFor={searchId} className={styles.visuallyHidden}>{t('oqc.search')}</label>
            <input
              id={searchId}
              type="search"
              value={search}
              placeholder={t('oqc.searchPlaceholder')}
              data-testid="operator-calls-search"
              onChange={(event) => {
                setSearch(event.target.value);
                update({ q: event.target.value.trim() || undefined });
              }}
            />
          </span>
          <span className={styles.periodSlot}>
            <PeriodPicker
              period={period}
              today={today}
              onChange={changePeriod}
              valueText={periodValue}
              icon={Calendar}
              onClear={periodFiltered ? () => update({ davr: undefined, dan: undefined, gacha: undefined }) : undefined}
              clearLabel={t('oqc.period.clear')}
            />
          </span>
          <PillSelect className={styles.pill} label={t('oqc.filter.result')} value={result ?? ''} options={resultOptionsOf(t)} onChange={(value) => update({ result: value || undefined })} />
          <PillSelect className={styles.pill} label={t('oqc.filter.product')} value={productId} options={productOptions} onChange={(value) => update({ product: value || undefined })} />
          {filtered || periodFiltered ? (
            <button type="button" className={styles.ghost} onClick={resetFilters} data-testid="operator-calls-reset"><RotateCcw aria-hidden />{t('oqc.resetFilters')}</button>
          ) : null}
        </div>

        <PlaybackScope key={selectedView?.id ?? 'none'} view={selectedView} open={Boolean(selectedView)} wave={false} autoPlay={Boolean(selected?.autoPlay)}>
          <CallsTable
            rows={rows}
            now={now}
            selectedId={selectedRow?.id ?? null}
            showDate={showDate}
            body={body}
            loading={loading}
            onPlay={playCall}
            player={playerOf}
          />
        </PlaybackScope>

        {data?.truncated ? <p className={styles.inlineNote} data-testid="operator-calls-truncated"><Info aria-hidden />{t('oqc.truncated', { limit: 100 })}</p> : null}
        {total > 0 && !failed ? (
          <Pager page={page} pageSize={PAGE_SIZE} total={total} totalLabel={t('oqc.pagerTotal', { total })} onPage={(next) => { setSelected(null); update({ page: next > 1 ? String(next) : undefined }, true); }} />
        ) : null}
      </section>
      <p className={styles.note}>
        <Lock aria-hidden />
        <span>{rich(t('oqc.note'), { days: <strong>{t('oqc.note.days')}</strong>, year: <strong>{t('oqc.note.year')}</strong> })}</span>
      </p>
    </div>
  );
}

/** Qator ostidagi pleyer — `PlaybackScope` kontekstidan. */
function PlayerSlot({ title, subtitle, kept }: { title: string; subtitle: string; kept: ReactNode }) {
  const playback = usePlayback();
  if (!playback) return null;
  return <InlinePlayer playback={playback} title={title} subtitle={subtitle} kept={kept} />;
}

function MessageBody({ children }: { children: ReactNode }) {
  return (
    <tbody>
      <tr className={styles.messageRow}>
        <td colSpan={7}>{children}</td>
      </tr>
    </tbody>
  );
}

function Message({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action: ReactNode }) {
  return (
    <div className={styles.message} role="status" data-testid="operator-calls-message">
      <span className={styles.messageIcon} aria-hidden>{icon}</span>
      <span className={styles.messageText}>
        <span>{title}</span>
        <span>{text}</span>
      </span>
      {action}
    </div>
  );
}

function ClearButton({ onClick, label }: { onClick: () => void; label: string }) {
  return <button type="button" className={styles.secondarySmall} onClick={onClick}><RotateCcw aria-hidden />{label}</button>;
}

/** Telefon (operator-qongiroqlarim.mobil): ish joyi kompyuterda; holat, bronlar va bugungi qo'ng'iroqlar soni. */
function PhoneView() {
  const { t } = useTranslation();
  const today = tashkentDate();
  const counts = useOperatorCallCountsQuery({ from: today, to: today });
  const value = counts.data ? t('oqc.phone.count', { count: counts.data.all }) : '—';
  return <OperatorPhoneStub extra={{ label: t('oqc.phone.todayCalls'), value }} note={t('oqc.phone.note')} testId="operator-calls-phone" />;
}
