import { useQueryClient } from '@tanstack/react-query';
import { Calendar, CircleX, Eye, FilterX, Inbox, ListFilter, RefreshCw, Search, Settings2, Webhook } from 'lucide-react';
import { useId, useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAffiliateStreamsQuery } from '../../features/affiliate/api/affiliateApi';
import type { AffiliateStream } from '../../features/affiliate/api/offersApi';
import { integrationKeys, useJournalCount, useJournalQuery } from '../../features/affiliateIntegrations/api/integrationsQueries';
import { JOURNAL_PAGE_SIZE, MAX_ATTEMPTS, leadIdFromSearch } from '../../features/affiliateIntegrations/lib/integrations';
import type { DeliveryView, JournalEvent, JournalKind, JournalPeriod, JournalRow } from '../../features/affiliateIntegrations/model/integrationTypes';
import { DeliveryBadge } from '../../features/affiliateIntegrations/ui/DeliveryBadge';
import { eventLabelKey, eventText } from '../../features/affiliateIntegrations/ui/deliveryText';
import { BigEmpty, InlineState } from '../../features/affiliateIntegrations/ui/IntegrationStates';
import { IntegrationTabs } from '../../features/affiliateIntegrations/ui/IntegrationTabs';
import ui from '../../features/affiliateIntegrations/ui/integrationUi.module.css';
import type { TranslationKey } from '../../shared/i18n/translations';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { leadNumber } from '../../shared/lib/leadNumber';
import { tashkentClock, tashkentDateTime, tashkentDay } from '../../shared/lib/tashkentTime';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { CodeBadge } from '../../shared/ui/Badge/Badge';
import { Dialog, DialogCancel, DialogPrimary } from '../../shared/ui/Dialog/Dialog';
import { Pager } from '../../shared/ui/Pager/Pager';
import { PillSelect, type PillOption } from '../../shared/ui/PillSelect/PillSelect';
import { DeliveryDialog } from './components/DeliveryDialog';
import { StatusLegend } from './components/StatusLegend';
import styles from './AffiliateDeliveryLogPage.module.css';

const DEFAULT_PERIOD: JournalPeriod = '7d';
const PERIODS: readonly JournalPeriod[] = ['today', '7d', '30d', 'all'];
const POSTBACK_EVENTS: readonly JournalEvent[] = ['lead', 'confirmed', 'delivered', 'rejected', 'test'];
const CAPI_EVENTS: readonly JournalEvent[] = ['LEAD', 'PURCHASE'];
const VIEWS: readonly DeliveryView[] = ['PENDING', 'SENT', 'FAILED', 'SKIPPED'];

interface LogParams {
  kind: JournalKind;
  stream: string;
  event: string;
  status: string;
  period: JournalPeriod;
  q: string;
  page: number;
}

function useLogParams() {
  const [params, setParams] = useSearchParams();
  const period = params.get('period') as JournalPeriod | null;
  const value: LogParams = {
    kind: params.get('kind') === 'capi' ? 'capi' : 'postback',
    stream: params.get('stream') ?? '',
    event: params.get('event') ?? '',
    status: params.get('status') ?? '',
    period: period && PERIODS.includes(period) ? period : DEFAULT_PERIOD,
    q: params.get('q') ?? '',
    page: Math.max(1, Number(params.get('page')) || 1),
  };
  /** Filtr o'zgarsa — 1-sahifa; `null` — parametr olib tashlanadi. */
  const update = (patch: Partial<Record<keyof LogParams, string | null>>) => setParams((current) => {
    const next = new URLSearchParams(current);
    for (const [key, item] of Object.entries(patch)) {
      if (item === null || item === '') next.delete(key);
      else next.set(key, item);
    }
    if (!('page' in patch)) next.delete('page');
    return next;
  }, { replace: true });
  return { ...value, update };
}

/**
 * «Postback va API» → «Yuborilganlar jurnali» (FE-28; SOT-5; sotuvchi-yuborish-jurnali): postback (BE-14) va Meta CAPI
 * (BE-31) so'rovlari — hodisa, urinish, javob kodi, holat va keyingi urinish. Holatlar backenddagi bilan bir xil:
 * `PENDING` → Navbatda, `SENT` → Yuborildi, `FAILED` → Xato (urinishsiz bo'lsa — O‘tkazib yuborildi). Sahifa, hodisa,
 * holat, davr va lid qidiruvi — taklif (§5): backend bilmasa so'rov ularsiz, ekranda izoh bilan.
 */
export default function AffiliateDeliveryLogPage() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const params = useLogParams();
  const { kind, stream, event, status, period, q, page, update } = params;
  const streams = useAffiliateStreamsQuery();
  const own = useMemo(() => streams.data?.items ?? [], [streams.data]);
  const selectedStream = stream ? own.find((item) => item.id === stream) : undefined;
  // Boshqa sotuvchining (yoki yo'q) sahifasi: so'rov yuborilmaydi — backend ham faqat o'zinikini beradi (TC6).
  const foreign = Boolean(stream) && Boolean(streams.data) && !selectedStream;
  const search = useDebouncedValue(q, 300);
  const leadId = leadIdFromSearch(search);
  const [open, setOpen] = useState<JournalRow | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const titleId = useId();

  const query = useJournalQuery({
    kind,
    page,
    limit: JOURNAL_PAGE_SIZE,
    streamId: stream || undefined,
    event: (event || undefined) as JournalEvent | undefined,
    status: (status || undefined) as DeliveryView | undefined,
    period,
    leadId,
  }, !foreign && (!stream || Boolean(streams.data)));
  // Sahifa ro'yxati kelmaguncha `?stream=` tekshirilmagan — begona ID so'rovga tushmasin (TC6).
  const countsReady = !stream || Boolean(streams.data);
  const postbackCount = useJournalCount('postback', foreign ? undefined : stream || undefined, period, countsReady);
  const capiCount = useJournalCount('capi', foreign ? undefined : stream || undefined, period, countsReady);

  const data = query.data;
  const rows = data?.items ?? [];
  const dropped = data?.dropped ?? [];
  const explicitDropped = dropped.some((key) => key === 'event' || key === 'status' || key === 'leadId') || (dropped.includes('from') && period !== DEFAULT_PERIOD);
  const periodIgnored = !explicitDropped && dropped.includes('from');
  const filtered = Boolean(stream || event || status || q.trim() || period !== DEFAULT_PERIOD);
  const filterCount = [stream, event, status, period !== DEFAULT_PERIOD ? period : ''].filter(Boolean).length;
  const clear = () => update({ stream: null, event: null, status: null, period: null, q: null });
  const refresh = () => void client.invalidateQueries({ queryKey: integrationKeys.journals });

  const streamOptions: PillOption[] = useMemo(() => [{ value: '', label: t('pb.filter.all') }, ...own.map((item) => ({ value: item.id, label: item.code }))], [own, t]);
  const eventOptions: PillOption[] = [{ value: '', label: t('pb.filter.all') }, ...(kind === 'capi' ? CAPI_EVENTS : POSTBACK_EVENTS).map((value) => ({ value, label: t(eventLabelKey(value)) }))];
  const statusOptions: PillOption[] = [{ value: '', label: t('pb.filter.all') }, ...VIEWS.map((value) => ({ value, label: t(`pb.status.${value}` as TranslationKey) }))];
  const periodOptions: PillOption[] = PERIODS.map((value) => ({ value, label: t(`pb.period.${value}` as TranslationKey) }));

  const pills = (
    <>
      <PillSelect label={t('pb.filter.stream')} value={foreign ? '' : stream} onChange={(value) => update({ stream: value })} options={streamOptions} />
      <PillSelect label={t('pb.filter.event')} value={event} onChange={(value) => update({ event: value })} options={eventOptions} />
      <PillSelect label={t('pb.filter.status')} value={status} onChange={(value) => update({ status: value })} options={statusOptions} />
      <PillSelect label={t('pb.filter.period')} value={period} onChange={(value) => update({ period: value === DEFAULT_PERIOD ? null : value })} options={periodOptions} icon={Calendar} />
    </>
  );

  // Telefonda (dizayn .mobil) qidiruv «Filtrlar» tugmasi bilan bir qatorda, kompyuterda — hisoblagichlar yonida.
  const searchBox = (
    <label className={styles.search}>
      <Search aria-hidden />
      <input type="search" aria-label={t('pb.filter.search')} placeholder={t('pb.filter.searchPlaceholder')} value={q} onChange={(item) => update({ q: item.target.value })} />
    </label>
  );

  let content: ReactNode;
  if (foreign) {
    content = (
      <InlineState
        icon={<CircleX />}
        title={t('pb.log.foreign')}
        text={t('pb.log.foreignText')}
        testId="journal-foreign"
        action={<button type="button" className={ui.btn} data-size="sm" onClick={() => update({ stream: null })}>{t('pb.log.allStreams')}</button>}
      />
    );
  } else if (query.isError && !data) {
    content = (
      <InlineState
        tone="danger"
        icon={<CircleX />}
        title={t('pb.log.error')}
        text={t('pb.log.errorText')}
        testId="journal-error"
        action={<button type="button" className={ui.btn} data-size="sm" onClick={() => void query.refetch()}><RefreshCw aria-hidden />{t('pb.retryLoad')}</button>}
      />
    );
  } else if (!data) {
    content = <div className={ui.skeleton} aria-busy="true" aria-label={t('pb.loading')}>{[92, 86, 90, 80, 88].map((width, index) => <span key={index} className={ui.bar} style={{ width: `${width}%`, height: 20 }} />)}</div>;
  } else if (explicitDropped) {
    content = (
      <InlineState
        icon={<FilterX />}
        title={t('pb.log.unsupported')}
        text={t('pb.log.unsupportedText')}
        testId="journal-unsupported"
        action={<button type="button" className={ui.btn} data-size="sm" onClick={clear}><FilterX aria-hidden />{t('pb.filter.clearShort')}</button>}
      />
    );
  } else if (rows.length === 0 && selectedStream && (kind === 'postback' ? !selectedStream.postbackUrl : !selectedStream.hasCapiToken)) {
    content = (
      <InlineState
        icon={<Settings2 />}
        title={t(kind === 'postback' ? 'pb.log.noPostback' : 'pb.log.noCapi', { code: selectedStream.code })}
        text={t('pb.log.noSetupText')}
        testId="journal-not-configured"
        action={<Link className={ui.btn} data-size="sm" to={`/affiliate/postback?stream=${encodeURIComponent(selectedStream.id)}`}>{t('pb.log.setup')}</Link>}
      />
    );
  } else if (rows.length === 0 && filtered) {
    content = (
      <InlineState
        icon={<Search />}
        title={t('pb.log.filterEmpty')}
        text={t('pb.log.filterEmptyText')}
        testId="journal-filter-empty"
        action={<button type="button" className={ui.btn} data-size="sm" onClick={clear}><FilterX aria-hidden />{t('pb.filter.clearShort')}</button>}
      />
    );
  } else if (rows.length === 0) {
    content = null;
  } else {
    content = phone ? <JournalCards rows={rows} onOpen={setOpen} /> : <JournalTable rows={rows} titleId={titleId} onOpen={setOpen} />;
  }

  const empty = Boolean(data) && rows.length === 0 && !filtered && !foreign && !explicitDropped && !query.isError;

  return (
    <div className={ui.page}>
      <IntegrationTabs current="log" />
      <section className={`${ui.card} ${styles.journal}`} aria-labelledby={titleId} data-testid="journal">
        <div className={ui.cardHead}>
          <div className={ui.cardTitle}>
            <h2 id={titleId}>{t('pb.log.title')}</h2>
            <p>{phone ? t('pb.log.textPhone') : t('pb.log.text')}</p>
          </div>
          {empty ? null : (
            <div className={styles.headActions}>
              <span className={styles.asOf}>
                {query.isFetching && !data ? t('pb.loading') : data ? t('pb.log.asOf', { time: tashkentClock(query.dataUpdatedAt) }) : null}
              </span>
              <button type="button" className={ui.btn} data-size="sm" onClick={refresh} disabled={query.isFetching}>
                <RefreshCw aria-hidden />
                {t('pb.log.refresh')}
              </button>
            </div>
          )}
        </div>

        {empty ? (
          <BigEmpty
            icon={<Inbox />}
            title={t('pb.log.empty')}
            text={t('pb.log.emptyText')}
            testId="journal-empty"
            action={<Link className={ui.btn} to="/affiliate/postback"><Webhook aria-hidden />{t('pb.log.emptyAction')}</Link>}
          />
        ) : (
          <>
            <div className={styles.filters}>
              <span id={`${titleId}-kind`} className={ui.visuallyHidden}>{t('pb.filter.kind')}</span>
              <div role="radiogroup" aria-labelledby={`${titleId}-kind`} className={styles.segment}>
                <KindButton kind="postback" current={kind} count={postbackCount.data} onSelect={(value) => update({ kind: value === 'postback' ? null : value, event: null })} />
                <KindButton kind="capi" current={kind} count={capiCount.data} onSelect={(value) => update({ kind: value === 'postback' ? null : value, event: null })} />
              </div>
              {phone ? (
                <>
                  {searchBox}
                  <button type="button" className={styles.filterButton} aria-haspopup="dialog" onClick={() => setFiltersOpen(true)}>
                    <ListFilter aria-hidden />
                    {t('pb.filter.button')}
                    {filterCount ? <span className={styles.filterCount}>{filterCount}</span> : null}
                  </button>
                </>
              ) : (
                <>
                  <span aria-hidden className={styles.filterDivider} />
                  {pills}
                  {filterCount ? <button type="button" className={ui.link} onClick={clear}>{t('pb.filter.clear')}</button> : null}
                </>
              )}
            </div>

            <div className={styles.summaryRow}>
              {data?.summary ? (
                <div className={styles.counts} data-testid="journal-summary">
                  <span><i data-tone="success" aria-hidden />{t('pb.status.SENT')} <strong>{data.summary.SENT}</strong></span>
                  <span><i data-tone="danger" aria-hidden />{t('pb.status.FAILED')} <strong>{data.summary.FAILED}</strong></span>
                  <span><i data-tone="warning" aria-hidden />{t('pb.status.PENDING')} <strong>{data.summary.PENDING}</strong></span>
                </div>
              ) : <span />}
              {phone ? null : searchBox}
            </div>

            {periodIgnored ? <p className={styles.dropNote} role="note">{t('pb.log.periodIgnored')}</p> : null}

            {content}

            {data && rows.length > 0 && !explicitDropped ? (
              <Pager
                page={page}
                pageSize={JOURNAL_PAGE_SIZE}
                total={data.total}
                onPage={(next) => update({ page: next > 1 ? String(next) : null })}
                totalLabel={t('pb.log.total', { count: data.total })}
                compact={phone}
              />
            ) : null}
          </>
        )}
      </section>

      <StatusLegend />

      {open ? <DeliveryDialog row={open} phone={phone} onClose={() => setOpen(null)} /> : null}
      {filtersOpen ? (
        <FilterSheet
          params={params}
          streams={own}
          onApply={(patch) => { update(patch); setFiltersOpen(false); }}
          onClose={() => setFiltersOpen(false)}
          eventOptions={eventOptions}
          statusOptions={statusOptions}
          periodOptions={periodOptions}
        />
      ) : null}
    </div>
  );
}

function KindButton({ kind, current, count, onSelect }: { kind: JournalKind; current: JournalKind; count: number | undefined; onSelect: (kind: JournalKind) => void }) {
  const { t } = useTranslation();
  const label = t(kind === 'capi' ? 'pb.kind.capi' : 'pb.kind.postback');
  return (
    <button type="button" role="radio" aria-checked={current === kind} className={styles.segmentItem} onClick={() => onSelect(kind)} data-testid={`journal-kind-${kind}`}>
      {count === undefined ? label : `${label} · ${count}`}
    </button>
  );
}

function rowLead(row: JournalRow): ReactNode {
  if (row.event === 'test') return <span className={styles.muted}>—</span>;
  return row.leadId ? <strong className={styles.lead}>{leadNumber(row.leadId)}</strong> : <span className={styles.muted}>—</span>;
}

function StatusCell({ row }: { row: JournalRow }) {
  const { t } = useTranslation();
  return (
    <span className={styles.statusCell}>
      <DeliveryBadge row={row} />
      {row.status === 'PENDING' && row.nextAttemptAt ? <span className={styles.statusSub}>{t('pb.log.nextAttempt', { time: tashkentClock(Date.parse(row.nextAttemptAt)) })}</span> : null}
      {row.status === 'FAILED' && row.lastError ? <span className={styles.statusError} title={row.lastError}>{row.lastError}</span> : null}
    </span>
  );
}

function JournalTable({ rows, titleId, onOpen }: { rows: JournalRow[]; titleId: string; onOpen: (row: JournalRow) => void }) {
  const { t } = useTranslation();
  return (
    <div className={ui.tableWrap}>
      <table className={`${ui.table} ${styles.table}`} aria-labelledby={titleId}>
        <thead>
          <tr>
            <th scope="col" style={{ width: 128 }}>{t('pb.col.time')}</th>
            <th scope="col" data-wide>{t('pb.col.stream')}</th>
            <th scope="col">{t('pb.col.event')}</th>
            <th scope="col">{t('pb.col.lead')}</th>
            <th scope="col" data-num data-wide>{t('pb.col.attempts')}</th>
            <th scope="col" data-num>{t('pb.col.code')}</th>
            <th scope="col" style={{ width: 190 }}>{t('pb.col.status')}</th>
            <th scope="col" style={{ width: 60 }}><span className={ui.visuallyHidden}>{t('pb.col.action')}</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const at = Date.parse(row.createdAt);
            const bad = row.responseCode !== null && row.responseCode >= 400;
            const name = `${t(eventLabelKey(row.event))}: ${t('pb.log.open')}`;
            return (
              <tr key={row.id} data-testid="journal-row" data-status={row.status}>
                <td>
                  <span className={styles.time}>
                    <span>{tashkentClock(at)}</span>
                    <span>{tashkentDay(at)}</span>
                  </span>
                </td>
                <td data-wide><CodeBadge>{row.streamCode || '—'}</CodeBadge></td>
                <td>
                  {eventText(t, row)}
                  {row.event === 'test' ? <span className={styles.muted}> · {t('pb.recent.manual')}</span> : null}
                </td>
                <td>{rowLead(row)}</td>
                <td data-num data-wide>{row.attempts} / {MAX_ATTEMPTS}</td>
                <td data-num data-bad={bad || undefined} className={styles.code}>{row.responseCode ?? '—'}</td>
                <td><StatusCell row={row} /></td>
                <td className={styles.actionCell}>
                  <button type="button" className={styles.eye} aria-label={name} title={name} onClick={() => onOpen(row)}>
                    <Eye aria-hidden />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Telefon (sotuvchi-yuborish-jurnali.mobil): har yozuv — karta; bosilsa «So‘rov va javob» varag'i. */
function JournalCards({ rows, onOpen }: { rows: JournalRow[]; onOpen: (row: JournalRow) => void }) {
  const { t } = useTranslation();
  return (
    <ul className={styles.cards}>
      {rows.map((row) => (
        <li key={row.id}>
          <button type="button" className={styles.cardButton} onClick={() => onOpen(row)} data-testid="journal-row" data-status={row.status}>
            <span className={styles.cardTop}>
              <strong>{row.event === 'test' ? t(eventLabelKey(row.event)) : row.leadId ? leadNumber(row.leadId) : '—'}</strong>
              <StatusCell row={row} />
            </span>
            <span className={styles.cardLine}>
              {row.event === 'test' ? t('pb.log.testCard') : eventText(t, row)} · {row.streamCode || '—'}
            </span>
            <span className={styles.cardMeta}>
              <span>{tashkentDateTime(row.createdAt)} · {t('pb.log.attemptShort', { n: row.attempts, max: MAX_ATTEMPTS })}</span>
              <span data-bad={row.responseCode !== null && row.responseCode >= 400 ? true : undefined}>{row.responseCode === null ? t('pb.test.noResponse') : t('pb.log.answer', { code: row.responseCode })}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

interface FilterSheetProps {
  params: LogParams;
  streams: readonly AffiliateStream[];
  eventOptions: PillOption[];
  statusOptions: PillOption[];
  periodOptions: PillOption[];
  onApply: (patch: Partial<Record<keyof LogParams, string | null>>) => void;
  onClose: () => void;
}

/** Telefon: filtrlar varag'i — sahifa, hodisa, holat, davr; «Tozalash» va «Ko‘rsatish». */
function FilterSheet({ params, streams, eventOptions, statusOptions, periodOptions, onApply, onClose }: FilterSheetProps) {
  const { t } = useTranslation();
  const [stream, setStream] = useState(params.stream);
  const [event, setEvent] = useState(params.event);
  const [status, setStatus] = useState(params.status);
  const [period, setPeriod] = useState<string>(params.period);
  const streamOptions: PillOption[] = [{ value: '', label: t('pb.filter.all') }, ...streams.map((item) => ({ value: item.id, label: item.code }))];
  return (
    <Dialog
      open
      title={t('pb.filter.button')}
      icon={<ListFilter />}
      onClose={onClose}
      testId="journal-filter-sheet"
      footer={(
        <>
          <DialogCancel onClick={() => onApply({ stream: null, event: null, status: null, period: null })}>{t('pb.filter.clearShort')}</DialogCancel>
          <DialogPrimary shortcut={false} onClick={() => onApply({ stream, event, status, period: period === DEFAULT_PERIOD ? null : period })}>{t('pb.filter.apply')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.sheetBody}>
        <PillSelect label={t('pb.filter.stream')} value={stream} onChange={setStream} options={streamOptions} />
        <PillSelect label={t('pb.filter.event')} value={event} onChange={setEvent} options={eventOptions} />
        <PillSelect label={t('pb.filter.status')} value={status} onChange={setStatus} options={statusOptions} />
        <PillSelect label={t('pb.filter.period')} value={period} onChange={setPeriod} options={periodOptions} icon={Calendar} />
      </div>
    </Dialog>
  );
}
