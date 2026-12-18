import { App, Drawer } from 'antd';
import { CalendarDays, ChevronDown, Code2, Copy, Download, Inbox, ListFilter, LoaderCircle, Lock, RefreshCw, Search, SearchX, Tag, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAffiliateStatsQuery, useAffiliateStreamsQuery, type AffiliateStream } from '../../features/affiliate/api/affiliateApi';
import { buildLeadsCsv, DEFAULT_LEAD_CSV_COLUMNS } from '../../features/affiliate/lib/leadsCsv';
import { formatRange, parsePeriod, periodRange } from '../../features/affiliate/lib/statsPeriod';
import { PeriodPill } from '../../features/affiliate/ui/PeriodPill';
import { useCopyLink } from '../../features/affiliate/ui/useCopyLink';
import { useApiKeysQuery } from '../../features/affiliateIntegrations/api/integrationsQueries';
import { fetchSellerLeadsForCsv, withStreamFacts } from '../../features/affiliateLeads/api/sellerLeadsApi';
import { useCachedLead, useSellerLeadDetailQuery, useSellerLeadsQuery } from '../../features/affiliateLeads/api/sellerLeadsQueries';
import { changedLeads, clockOf, leadFate, normalizeLeadSearch, reviewSummary } from '../../features/affiliateLeads/lib/leadView';
import {
  COMMISSION_STATES,
  LEAD_SOURCES,
  LEAD_STATUSES,
  ORDER_GROUPS,
  type CommissionState,
  type LeadSource,
  type LeadStatus,
  type OrderGroup,
  type SellerLead,
  type SellerLeadsQuery,
  type StreamFacts,
} from '../../features/affiliateLeads/model/sellerLeadsTypes';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { saveCsv } from '../../shared/api/download';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { leadNumber } from '../../shared/lib/leadNumber';
import { tashkentClock, tashkentDate } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { Dialog, DialogCancel, DialogPrimary } from '../../shared/ui/Dialog/Dialog';
import { LoadError } from '../../shared/ui/LoadError/LoadError';
import { usePageBack, usePageHeaderSlot, usePageStatus, usePageTitle } from '../../shared/ui/PageHeader/pageTitle';
import { Pager } from '../../shared/ui/Pager/Pager';
import { PillSelect } from '../../shared/ui/PillSelect/PillSelect';
import { FateCard } from './components/FateCard';
import { som } from './components/leadFormat';
import { LeadDetailBody, LeadDetailHead } from './components/LeadDetail';
import { LeadCards, LeadsTable, MoreButton } from './components/LeadsList';
import detailStyles from './components/LeadDetail.module.css';
import styles from './AffiliateLeadsPage.module.css';

const PAGE_SIZE = 10;
const BASE = '/affiliate/leads';

type Translate = ReturnType<typeof useTranslation>['t'];
type StreamFactsOf = (code: string) => StreamFacts | null;

const pick = <T extends string>(list: readonly T[], value: string | null): T | undefined => (list as readonly string[]).includes(value ?? '') ? value as T : undefined;

/** URL holati: davr, qidiruv, beshta filtr, sahifa raqami (`p`), tanlangan lid (`lead`). */
function useLeadParams() {
  const [params, setParams] = useSearchParams();
  const filters = {
    period: parsePeriod(params.get('period')),
    search: params.get('q') ?? '',
    status: pick<LeadStatus>(LEAD_STATUSES, params.get('status')),
    order: pick<OrderGroup>(ORDER_GROUPS, params.get('order')),
    money: pick<CommissionState>(COMMISSION_STATES, params.get('money')),
    // Sahifa (oqim) filtri — boshqa bo'limlardagi havolalar bilan bir xil: `?page=<streamId>`.
    stream: params.get('page') || undefined,
    source: pick<LeadSource>(LEAD_SOURCES, params.get('source')),
    page: Math.max(1, Number(params.get('p')) || 1),
    lead: params.get('lead'),
  };
  // Asos — joriy URL (`window.location.search`), oxirgi render emas: navigatsiya transition ichida qayta
  // render qilinadi, ketma-ket ikki bosishda (masalan, «Buyurtma» tozalash → «Lid holati» tanlash) birinchisi
  // yo'qolmasin. BrowserRouter tarixni darhol yozadi.
  const update = (patch: Record<string, string | null | undefined>) => setParams(() => {
    const next = new URLSearchParams(window.location.search);
    for (const [name, value] of Object.entries(patch)) {
      const key = name === 'stream' ? 'page' : name;
      if (value) next.set(key, value);
      else next.delete(key);
    }
    // Filtr o'zgarsa — birinchi sahifadan.
    if (!('p' in patch) && !('lead' in patch)) next.delete('p');
    return next;
  }, { replace: true });
  return { ...filters, update };
}
type LeadParams = ReturnType<typeof useLeadParams>;

const statusOptions = (t: Translate) => [{ value: '', label: t('sl.filter.all') }, ...LEAD_STATUSES.map((status) => ({ value: status, label: t(`status.lead.${status}`) }))];
const orderOptions = (t: Translate) => [{ value: '', label: t('sl.filter.all') }, ...ORDER_GROUPS.map((group) => ({ value: group, label: t(`sl.order.${group}`) }))];
const moneyOptions = (t: Translate) => [{ value: '', label: t('sl.filter.all') }, ...COMMISSION_STATES.map((state) => ({ value: state, label: t(`sl.money.${state}`) }))];
const sourceOptions = (t: Translate) => [{ value: '', label: t('sl.filter.all') }, ...LEAD_SOURCES.map((source) => ({ value: source, label: t(`sl.source.${source}`) }))];

/** Sahifa kodi → mahsulot nomi va narx (`GET /affiliate/streams`) — tafsilot sarlavhasi va «Mijoz to‘laydi». */
function useStreamFacts(streams: readonly AffiliateStream[]): StreamFactsOf {
  return useCallback((code: string) => {
    const stream = streams.find((item) => item.code === code);
    return stream ? { productName: stream.productName || null, salePrice: Number.isFinite(stream.salePrice) ? stream.salePrice : null } : null;
  }, [streams]);
}

/** Qidiruv: lid raqami, 300 ms dan keyin URL ga. */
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
      <input type="search" value={draft} placeholder={t('sl.search.placeholder')} aria-label={t('sl.search.label')} onChange={(event) => setDraft(event.target.value)} />
    </label>
  );
}

interface StreamOption { id: string; code: string }

/** Telefon: «Filtrlar» varag'i — 5 filtr butun kenglikda, natija soni asosiy tugmada (R4). */
function FilterSheet({ params, streams, range, total, sourceKnown, onClose }: { params: LeadParams; streams: readonly StreamOption[]; range: string; total: number | null; sourceKnown: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState({ status: params.status ?? '', order: params.order ?? '', money: params.money ?? '', stream: params.stream ?? '', source: sourceKnown ? params.source ?? '' : '' });
  const fields: { key: keyof typeof draft; label: string; options: { value: string; label: string }[]; disabled?: boolean }[] = [
    { key: 'status', label: t('sl.filter.status'), options: statusOptions(t) },
    { key: 'order', label: t('sl.filter.order'), options: orderOptions(t) },
    { key: 'money', label: t('sl.filter.money'), options: moneyOptions(t) },
    { key: 'stream', label: t('sl.filter.page'), options: [{ value: '', label: t('sl.filter.all') }, ...streams.map((stream) => ({ value: stream.id, label: stream.code }))] },
    { key: 'source', label: t('sl.filter.source'), options: sourceOptions(t), disabled: !sourceKnown },
  ];
  const apply = () => {
    params.update({ ...draft });
    onClose();
  };
  return (
    <Dialog
      open
      title={t('sl.filters')}
      icon={<ListFilter />}
      onClose={onClose}
      testId="lead-filter-sheet"
      footer={(
        <>
          <DialogCancel onClick={() => { params.update({ status: null, order: null, money: null, stream: null, source: null }); onClose(); }}>{t('sl.filters.reset')}</DialogCancel>
          <DialogPrimary onClick={apply} shortcut={false}>{total !== null ? t('sl.filters.show', { count: total }) : t('sl.filters.apply')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.sheetBody}>
        <p className={styles.sheetPeriod}>{t('sl.filters.period', { range })}</p>
        {fields.map((field) => (
          <div key={field.key} className={styles.sheetField}>
            <label htmlFor={`sl-sheet-${field.key}`}>{field.label}</label>
            <span className={styles.sheetSelect}>
              <select id={`sl-sheet-${field.key}`} value={draft[field.key]} disabled={field.disabled} onChange={(event) => setDraft((current) => ({ ...current, [field.key]: event.target.value }))}>
                {field.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
              <ChevronDown aria-hidden />
            </span>
            {field.disabled ? <span className={styles.sheetHint}>{t('sl.source.unknown')}</span> : null}
          </div>
        ))}
        <p className={styles.sheetHint}>{t('sl.filters.hint')}</p>
      </div>
    </Dialog>
  );
}

function Skeleton() {
  const { t } = useTranslation();
  return (
    <div className={styles.skeleton} aria-busy="true" aria-label={t('sl.loading')} data-testid="lead-skeleton">
      {[92, 76, 84, 64, 88, 70].map((width, index) => <span key={index} style={{ width: `${width}%` }} />)}
    </div>
  );
}

/** Ro'yxat ichidagi holat qatori: ikonka, matn, o'ngda bitta tugma (komponentlar-E §30). */
function StateRow({ icon, title, text, action, testId }: { icon: ReactNode; title: string; text: string; action?: ReactNode; testId: string }) {
  return (
    <div className={styles.stateRow} data-testid={testId} role="status">
      <span className={styles.stateIcon} aria-hidden>{icon}</span>
      <span className={styles.stateText}><strong>{title}</strong><span>{text}</span></span>
      {action}
    </div>
  );
}

/**
 * «CSV» — ekrandagi davr va filtrlar bo'yicha lidlar fayli (hujjat-statistika-csv, «Lidlar»: Keldi, Lid, Sahifa,
 * sub1, Mijoz ****4567, Lid holati, Buyurtma, Haq, Haq holati). Fayl FE-06 dagi bilan bir xil quriladi.
 */
function CsvButton({ busy, compact, onClick }: { busy: boolean; compact: boolean; onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      className={styles.csvButton}
      data-compact={compact || undefined}
      onClick={onClick}
      disabled={busy}
      aria-busy={busy || undefined}
      aria-label={t('sl.csv.label')}
      title={t('sl.csv.label')}
      data-testid="lead-csv"
    >
      {busy ? <LoaderCircle className={styles.spin} aria-hidden /> : <Download aria-hidden />}
      {compact ? null : t('sl.csv')}
    </button>
  );
}

/**
 * Desktop va planshet: lid tafsiloti o'ngdagi panelda. Qator keshda bo'lmasa (bildirishnoma yoki havola orqali) —
 * tafsilot so'rovi o'zi qidiradi; topilmasa (boshqa sotuvchining lidi) — «Lid ochilmadi».
 */
function LeadDrawer({ id, lead, today, facts, landingOnly, onClose }: { id: string | null; lead: SellerLead | null; today: string; facts: StreamFactsOf; landingOnly: boolean | undefined; onClose: () => void }) {
  const { t } = useTranslation();
  const query = useSellerLeadDetailQuery(id, lead, today);
  const detail = query.data ? withStreamFacts(query.data, facts(query.data.lead.streamCode)) : null;
  return (
    <Drawer open={Boolean(id)} onClose={onClose} size="min(480px, 100vw)" closable={false} rootClassName={detailStyles.root} destroyOnHidden aria-labelledby="lead-detail-h">
      {id ? (
        <div data-testid="lead-detail">
          <div className={detailStyles.head}>
            <div className={detailStyles.headText}>
              <div className={detailStyles.titleRow}>
                <h3 id="lead-detail-h">{leadNumber(id)}</h3>
                {detail ? <LeadDetailHead detail={detail} today={today} /> : null}
              </div>
            </div>
            <button type="button" className={detailStyles.close} aria-label={t('sl.detail.close')} onClick={onClose}><X aria-hidden /></button>
          </div>
          {query.isError && !detail ? (
            <div className={detailStyles.state}><LoadError error={query.error} onRetry={() => void query.refetch()} heading={t('sl.detail.missing')} body={t('sl.detail.missingText')} /></div>
          ) : detail ? (
            <LeadDetailBody detail={detail} today={today} layout="panel" landingOnly={landingOnly} />
          ) : (
            <div className={detailStyles.state}><Skeleton /></div>
          )}
        </div>
      ) : null}
    </Drawer>
  );
}

/** Telefon (R8): lid tafsiloti — alohida sahifa, «Orqaga: Lidlar». */
function PhoneLeadPage({ id }: { id: string }) {
  const { t } = useTranslation();
  const [today] = useState(() => tashkentDate());
  const row = useCachedLead(id);
  const query = useSellerLeadDetailQuery(id, row, today);
  const streamsQuery = useAffiliateStreamsQuery();
  const facts = useStreamFacts(useMemo(() => streamsQuery.data?.items ?? [], [streamsQuery.data]));
  const keys = useApiKeysQuery();
  const detail = query.data ? withStreamFacts(query.data, facts(query.data.lead.streamCode)) : null;
  usePageBack({ path: BASE, label: t('sl.back') });
  usePageTitle(leadNumber(id));
  return (
    <div className={styles.page} data-layout="phone" data-testid="lead-detail">
      {query.isError && !detail ? (
        <section className={styles.card}>
          <LoadError error={query.error} onRetry={() => void query.refetch()} heading={t('sl.detail.missing')} body={t('sl.detail.missingText')} />
        </section>
      ) : detail ? (
        <div className={detailStyles.phonePage}>
          <div className={detailStyles.phoneHead}><LeadDetailHead detail={detail} today={today} /></div>
          <LeadDetailBody detail={detail} today={today} layout="page" landingOnly={keys.data ? keys.data.length === 0 : undefined} />
        </div>
      ) : (
        <section className={styles.card}><Skeleton /></section>
      )}
    </div>
  );
}

/**
 * «Lidlar va buyurtmalar» (sotuvchi-lidlar, №74; TZ 3, TZ 5, SOT-4, BUY-2, LID-5): har lid taqdiri — lid →
 * buyurtma → pul. Mijoz raqami faqat `****4567`; ism, manzil va S1/S3 varianti backenddan kelmaydi va ekranda yo'q.
 */
function LeadsPage({ routeLead, phone }: { routeLead: string | null; phone: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { message, notification } = App.useApp();
  const copyLink = useCopyLink();
  const headerSlot = usePageHeaderSlot();
  const [today] = useState(() => tashkentDate());
  const params = useLeadParams();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [phoneLimit, setPhoneLimit] = useState(PAGE_SIZE);
  const [csvBusy, setCsvBusy] = useState(false);
  usePageBack('none');
  usePageTitle(t('sl.title'));

  const { from, to } = periodRange(params.period, today);
  const range = formatRange(from, to);
  const streamsQuery = useAffiliateStreamsQuery();
  const streams = useMemo(() => streamsQuery.data?.items ?? [], [streamsQuery.data]);
  const facts = useStreamFacts(streams);
  const streamId = params.stream && (!streamsQuery.data || streams.some((stream) => stream.id === params.stream)) ? params.stream : undefined;

  // Manba: backend qatorda bermaydi. Sotuvchida hech qachon lid API kaliti bo'lmagan bo'lsa — hamma lid sahifadan
  // (filtr aniq); kalit bo'lgan bo'lsa va qatorda manba yo'q — filtr yopiq (noto'g'ri natija ko'rsatilmaydi).
  const keys = useApiKeysQuery();
  const landingOnly = keys.data ? keys.data.length === 0 : undefined;
  const [sourceSeen, setSourceSeen] = useState(false);
  const sourceKnown = landingOnly === true || sourceSeen;
  const source = sourceKnown ? params.source : undefined;

  const filterQuery: Omit<SellerLeadsQuery, 'page' | 'limit'> = {
    from, to,
    streamId,
    status: params.status,
    search: params.search ? normalizeLeadSearch(params.search) : undefined,
    order: params.order,
    commission: params.money,
    source,
    landingOnly,
  };
  const query: SellerLeadsQuery = { ...filterQuery, page: phone ? 1 : params.page, limit: phone ? phoneLimit : PAGE_SIZE };
  const list = useSellerLeadsQuery(query);
  // «hozirgina» — oxirgi javob vaqtiga nisbatan (har soniya qayta chizilmaydi).
  const now = list.dataUpdatedAt;
  // «Lidlaringiz taqdiri» — FE-06 «Statistika» bilan bir xil so'rov va kesh kaliti (raqamlar bir xil).
  const stats = useAffiliateStatsQuery(from, to, 'DAY', streamId);
  const data = list.data;
  const items = useMemo(() => data?.items ?? [], [data]);
  const filtered = Boolean(params.search || params.status || params.order || params.money || streamId || source);
  const statsAsOf = stats.dataUpdatedAt ? tashkentClock(stats.dataUpdatedAt) : null;
  usePageStatus(t('sl.live'), list.dataUpdatedAt ? tashkentClock(list.dataUpdatedAt) : null);

  // Bir marta manba kelgan bo'lsa — eslab qolinadi (bo'sh filtr natijasida pill yopilib-ochilmasin).
  if (!sourceSeen && items.some((lead) => lead.source !== null)) setSourceSeen(true);

  // Real vaqt: holati o'zgargan yoki yangi kelgan lid 5 soniya yashil fonda; tasdiqlangan lid — toast «Lidni ochish».
  // Taqqoslash faqat o'sha ro'yxat (davr, filtr, sahifa) ichida — boshqasiga o'tganda belgilanmaydi.
  const listKey = JSON.stringify(query);
  const previous = useRef<{ key: string; items: readonly SellerLead[] }>({ key: '', items: [] });
  const [fresh, setFresh] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    if (!data || list.isPlaceholderData) return undefined;
    const changed = previous.current.key === listKey ? changedLeads(previous.current.items, data.items) : [];
    previous.current = { key: listKey, items: data.items };
    if (!changed.length) return undefined;
    setFresh(new Set(changed.map((lead) => lead.id)));
    for (const lead of changed.filter((item) => item.status === 'CONFIRMED' && !item.orderStatus?.startsWith('RET')).slice(0, 2)) {
      const key = `lead-${lead.id}`;
      notification.success({
        key,
        title: t('sl.toast.confirmed', { lead: leadNumber(lead.id) }),
        description: lead.commission !== null ? t('sl.toast.confirmedText', { page: lead.streamCode, fee: som(t, lead.commission) }) : lead.streamCode,
        placement: phone ? 'top' : 'bottomRight',
        duration: 6,
        btn: <button type="button" className={styles.link} onClick={() => { notification.destroy(key); openLead(lead); }}>{t('sl.toast.open')}</button>,
      });
    }
    const timer = window.setTimeout(() => setFresh(new Set()), 5000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- faqat yangi javob kelganda
  }, [data]);

  const selectedId = phone ? null : params.lead ?? routeLead;
  const selected = useMemo(() => (selectedId ? items.find((lead) => lead.id === selectedId) ?? null : null), [items, selectedId]);
  const cached = useCachedLead(selected ? null : selectedId);
  const panelLead = selected ?? cached;

  function openLead(lead: SellerLead) {
    if (phone) {
      void navigate(`${BASE}/${encodeURIComponent(lead.id)}`);
      return;
    }
    if (routeLead) void navigate(`${BASE}?lead=${encodeURIComponent(lead.id)}`, { replace: true });
    else params.update({ lead: lead.id });
  }
  const closeLead = () => (routeLead ? void navigate(BASE, { replace: true }) : params.update({ lead: null }));

  const exportCsv = async () => {
    setCsvBusy(true);
    try {
      const result = await fetchSellerLeadsForCsv({ ...filterQuery, page: 1, limit: 100 });
      const file = buildLeadsCsv(result.items, DEFAULT_LEAD_CSV_COLUMNS, { from, to }, t);
      saveCsv(file.csv, file.fileName);
      void message.success(t('export.done', { name: file.fileName, rows: file.rows }));
      if (result.truncated) void message.warning(t('sellerStats.exportDialog.truncated', { count: result.items.length }));
    } catch (error) {
      void message.error(getApiErrorMessage(error));
    } finally {
      setCsvBusy(false);
    }
  };

  const fate = stats.data ? leadFate(stats.data.totals) : null;
  const newer = !filtered && data && fate ? Math.max(0, data.total - fate.leads) : 0;
  const statsParams = new URLSearchParams({ period: params.period, ...(streamId ? { page: streamId } : {}) });
  const statsHref = `/affiliate/stats?${statsParams.toString()}`;
  const review = reviewSummary(items);
  const firstStream = streams[0] ?? null;
  const empty = data && data.total === 0 && !filtered;
  const streamOptions = streams.map((stream) => ({ id: stream.id, code: stream.code }));
  const filterCount = [params.status, params.order, params.money, streamId, source].filter(Boolean).length;
  const resetAll = () => params.update({ q: null, status: null, order: null, money: null, stream: null, source: null });
  const csvButton = <CsvButton busy={csvBusy} compact={phone} onClick={() => void exportCsv()} />;

  // Filtr pillari: desktop va planshetda hammasi, telefonda faqat faollari («Filtrlar» varag'idan tashqari, ✕ bilan).
  const pills: { key: string; label: string; value: string; options: { value: string; label: string }[]; set: (value: string | null) => void }[] = [
    { key: 'status', label: t('sl.filter.status'), value: params.status ?? '', options: statusOptions(t), set: (value) => params.update({ status: value }) },
    { key: 'order', label: t('sl.filter.order'), value: params.order ?? '', options: orderOptions(t), set: (value) => params.update({ order: value }) },
    { key: 'money', label: t('sl.filter.money'), value: params.money ?? '', options: moneyOptions(t), set: (value) => params.update({ money: value }) },
    { key: 'stream', label: t('sl.filter.page'), value: streamId ?? '', options: [{ value: '', label: t('sl.filter.all') }, ...streamOptions.map((stream) => ({ value: stream.id, label: stream.code }))], set: (value) => params.update({ stream: value }) },
  ];
  const pill = (item: (typeof pills)[number]) => (
    <PillSelect key={item.key} label={item.label} value={item.value} onChange={item.set} options={item.options} className={styles.pill} onClear={item.value ? () => item.set(null) : undefined} clearLabel={t('sl.filter.clear', { name: item.label })} />
  );
  const sourcePill = (
    <span key="source" className={styles.pillWrap} title={sourceKnown ? undefined : t('sl.source.unknown')}>
      <PillSelect label={t('sl.filter.source')} value={source ?? ''} disabled={!sourceKnown} onChange={(value) => params.update({ source: value })} options={sourceOptions(t)} className={styles.pill} onClear={source ? () => params.update({ source: null }) : undefined} clearLabel={t('sl.filter.clear', { name: t('sl.filter.source') })} />
    </span>
  );
  const activePills = [...pills.filter((item) => item.value).map(pill), ...(source ? [sourcePill] : [])];

  const filters = phone ? (
    <>
      <div className={styles.phoneFilters} role="search" aria-label={t('sl.filters.label')}>
        <SearchBox value={params.search} onChange={(value) => params.update({ q: value || null })} />
        <button type="button" className={styles.filterButton} data-active={filterCount ? true : undefined} onClick={() => setFiltersOpen(true)} aria-haspopup="dialog">
          <ListFilter aria-hidden />
          {t('sl.filters')}
          {filterCount ? <span className={styles.filterCount}>{filterCount}</span> : null}
        </button>
        {csvButton}
      </div>
      {activePills.length ? <div className={styles.activeFilters} data-testid="lead-active-filters">{activePills}</div> : null}
    </>
  ) : (
    <div className={styles.filters} role="search" aria-label={t('sl.filters.label')}>
      <SearchBox value={params.search} onChange={(value) => params.update({ q: value || null })} />
      {pills.map(pill)}
      {sourcePill}
    </div>
  );

  let body: ReactNode;
  if (list.isError && !data) {
    body = <LoadError variant="row" error={list.error} onRetry={() => void list.refetch()} title={t('sl.error.title')} />;
  } else if (!data) {
    body = <Skeleton />;
  } else if (!items.length) {
    if (params.search) {
      body = <StateRow testId="lead-search-empty" icon={<Search />} title={t('sl.searchEmpty.title', { lead: leadNumber(normalizeLeadSearch(params.search)) })} text={t('sl.searchEmpty.text')} action={<button type="button" className={styles.btn} onClick={() => params.update({ q: null })}><RefreshCw aria-hidden />{t('sl.searchEmpty.clear')}</button>} />;
    } else if (source === 'API' && filterCount === 1) {
      body = <StateRow testId="lead-api-empty" icon={<Code2 />} title={t('sl.apiEmpty.title')} text={t('sl.apiEmpty.text')} action={<Link to="/affiliate/postback/docs" className={styles.btn}>{t('sl.apiEmpty.docs')}</Link>} />;
    } else {
      body = <StateRow testId="lead-filter-empty" icon={<SearchX />} title={t('sl.filterEmpty.title')} text={t('sl.filterEmpty.text')} action={<button type="button" className={styles.btn} onClick={resetAll}><X aria-hidden />{t('sl.filterEmpty.reset')}</button>} />;
    }
  } else if (phone) {
    body = (
      <LeadCards
        items={items}
        today={today}
        now={now}
        fresh={fresh}
        onOpen={openLead}
        more={<MoreButton shown={items.length} total={data.total} step={PAGE_SIZE} loading={list.isFetching} onMore={() => setPhoneLimit((value) => Math.min(100, value + PAGE_SIZE))} />}
      />
    );
  } else {
    body = (
      <>
        <LeadsTable items={items} today={today} now={now} fresh={fresh} selected={selectedId} onOpen={openLead} />
        <Pager page={params.page} pageSize={PAGE_SIZE} total={data.total} onPage={(page) => params.update({ p: String(page) })} totalLabel={t('sl.pager.total', { total: data.total })} />
      </>
    );
  }

  const foot = (
    <p className={styles.foot}><Lock aria-hidden />{phone ? t('sl.foot.phone') : t('sl.foot')}</p>
  );

  const emptyCard = empty ? (
    <section className={styles.list} data-testid="lead-empty">
      <div className={styles.empty}>
        <span className={styles.stateIcon} aria-hidden><Inbox /></span>
        <h2>{t('sl.empty.title')}</h2>
        {firstStream ? (
          <>
            <p>{t('sl.empty.text', { code: firstStream.code, time: dayTime(firstStream.createdAt, today) })}</p>
            <button type="button" className={`${styles.btn} ${styles.primary}`} onClick={() => void copyLink(firstStream.link)}><Copy aria-hidden />{t('sl.empty.copy')}</button>
          </>
        ) : (
          <>
            <p>{t('sl.empty.noPages')}</p>
            <Link to="/affiliate/offers" className={`${styles.btn} ${styles.primary}`}><Tag aria-hidden />{t('sl.empty.offers')}</Link>
          </>
        )}
      </div>
    </section>
  ) : null;

  const period = <PeriodPill today={today} period={params.period} onChange={(value) => params.update({ period: value })} icon={phone ? CalendarDays : undefined} />;
  return (
    <div className={styles.page} data-layout={phone ? 'phone' : undefined}>
      {phone ? (
        <div className={styles.periodRow}>{period}</div>
      ) : headerSlot ? (
        <>{period}{createPortal(csvButton, headerSlot)}</>
      ) : (
        <div className={styles.topRow}>{period}{csvButton}</div>
      )}
      {empty ? null : <FateCard fate={fate} range={range} asOf={statsAsOf} newer={newer} statsHref={statsHref} failed={stats.isError} />}
      {filters}
      {review ? (
        <div className={styles.review} role="note" data-testid="lead-review">
          <Lock aria-hidden />
          <p>
            <strong>{t('sl.review.title', { count: review.count })}</strong>
            <br />
            {t('sl.review.text', { pages: review.streamCodes.join(', '), from: clockOf(review.from), to: clockOf(review.to), count: review.count })}
          </p>
        </div>
      ) : null}
      {emptyCard ?? (
        <section className={styles.list} aria-label={t('sl.table.label')} data-testid="lead-list">
          {body}
          {data?.local && data.truncated ? <p className={styles.localNote}>{t('sl.local.truncated')}</p> : null}
          {phone ? null : foot}
        </section>
      )}
      {phone && !empty ? foot : null}
      {filtersOpen ? <FilterSheet params={params} streams={streamOptions} range={range} total={data?.total ?? null} sourceKnown={sourceKnown} onClose={() => setFiltersOpen(false)} /> : null}
      {phone ? null : <LeadDrawer id={selectedId} lead={panelLead} today={today} facts={facts} landingOnly={landingOnly} onClose={closeLead} />}
    </div>
  );
}

/** «14:24» bugun yaratilgan bo'lsa, aks holda «13.01.2027». */
function dayTime(iso: string | null | undefined, today: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const day = tashkentDate(date);
  return day === today ? tashkentClock(date) : `${day.slice(8, 10)}.${day.slice(5, 7)}.${day.slice(0, 4)}`;
}

export default function AffiliateLeadsPage() {
  const { leadId } = useParams();
  const phone = useMediaQuery('(max-width: 767.98px)');
  return phone && leadId ? <PhoneLeadPage id={leadId} /> : <LeadsPage routeLead={leadId ?? null} phone={phone} />;
}
