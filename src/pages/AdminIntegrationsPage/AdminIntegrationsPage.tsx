import { Ellipsis, ExternalLink, MapPinned, RefreshCw, Webhook } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useCurrentUserQuery } from '../../features/auth/api/useCurrentUserQuery';
import { useDeliveryQuery, useRecentActsQuery, useShipmentTotalQuery, useSummaryQuery, useWebhookQuery } from '../../features/adminIntegrations/api/integrationQueries';
import type { AdminShipment, DeliveryChannel, DeliveryStatus, ElchiWebhook, HandoverActRow, IntegrationDelivery, OrderParcelInfo, ParcelTab, WebhookResult } from '../../features/adminIntegrations/model/integrationTypes';
import { WEBHOOK_RESULTS } from '../../features/adminIntegrations/model/integrationTypes';
import { fetchActPdf } from '../../features/fulfillment/api/fulfillmentApi';
import { actCode } from '../../features/adminIntegrations/lib/integrationView';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { leadNumber } from '../../shared/lib/leadNumber';
import { tashkentClock, tashkentDateTime } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { Dialog } from '../../shared/ui/Dialog/Dialog';
import { LoadError } from '../../shared/ui/LoadError/LoadError';
import { usePageBack, usePageStatus, usePageTitle } from '../../shared/ui/PageHeader/pageTitle';
import { PrintDialog } from '../../shared/ui/PrintDialog/PrintDialog';
import PlaceholderPage from '../PlaceholderPage/PlaceholderPage';
import styles from './AdminIntegrationsPage.module.css';
import { DeliveryDetailBody, DeliveryDrawer, JournalView, RetryDeliveryDialog, type JournalFilters } from './components/JournalView';
import { deliverySubtitle, deliveryTitle, orderPath, webhookSubtitle, webhookTitle } from './components/labels';
import { ForecastView } from './components/ForecastView';
import { GeoSyncDialog, RefreshDialog, ResendDialog, type ParcelTarget } from './components/ParcelDialogs';
import { AttentionCard, IntegrationBanner, KpiGrid, QueueCard } from './components/ParcelsOverview';
import { ParcelsSection, type ParcelAction, type ParcelFilters } from './components/ParcelsSection';
import { EmptyBlock, RowsSkeleton } from './components/parts';
import { StatusMap } from './components/StatusMap';
import { WebhookDetailBody, WebhookDrawer, WebhooksSection, type OpenWebhook, type WebhookFilters } from './components/WebhooksSection';

export const INTEGRATIONS_PATH = '/admin/integrations';
type View = 'parcels' | 'forecast' | 'journal' | 'system';

const PARCEL_TABS: readonly ParcelTab[] = ['elchi', 'delivered', 'problem', 'queue', 'all'];
const PARCEL_PERIODS = ['today', 'yesterday', 'week', 'month'];
const JOURNAL_STATUSES: readonly DeliveryStatus[] = ['PENDING', 'FAILED', 'SKIPPED', 'SENT'];
const JOURNAL_CHANNELS: readonly DeliveryChannel[] = ['POSTBACK', 'CAPI', 'SMS'];
/** Sverka sahifasi faqat moliya va superadmin uchun (`/finance`). */
const FINANCE_VIEWERS = new Set(['FINANCE', 'SUPERADMIN']);

const pageNumber = (value: string | null) => Math.max(1, Number.parseInt(value ?? '1', 10) || 1);

/** Yarim daqiqalik soat: «Real vaqtda yangilanadi · 14:37», «4 soat 32 daqiqadan beri». */
function useClock(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

function viewOf(pathname: string): View {
  if (pathname.startsWith(`${INTEGRATIONS_PATH}/forecast`)) return 'forecast';
  if (pathname.startsWith(`${INTEGRATIONS_PATH}/journal`)) return 'journal';
  if (pathname.startsWith(`${INTEGRATIONS_PATH}/system`)) return 'system';
  return 'parcels';
}

/** Telefon: webhook tanasi — to'liq sahifa («Orqaga: Integratsiyalar»). */
function WebhookPage({ eventId, rowId, now }: { eventId: string; rowId: string | null; now: number }) {
  const { t } = useTranslation();
  const query = useWebhookQuery(eventId, rowId);
  const row = query.data ?? null;
  usePageTitle(row ? webhookTitle(row, t) : t('itg.hook.body'));
  if (query.isError) return <LoadError variant="page" error={query.error} onRetry={() => void query.refetch()} />;
  if (query.isPending) return <RowsSkeleton rows={6} />;
  if (!row) return <section className={styles.card}><EmptyBlock icon={<Webhook />} title={t('itg.hook.notFound')} action={<Link className={styles.link} to={INTEGRATIONS_PATH}>{t('itg.backToList')}</Link>} /></section>;
  return (
    <div className={styles.page} data-layout="phone">
      <section className={styles.card} data-testid="webhook-detail">
        <p className={styles.cellSub}>{webhookSubtitle(row, t)}</p>
        <WebhookDetailBody row={row} now={now} />
      </section>
    </div>
  );
}

/** Telefon: «So‘rov va javob» — to'liq sahifa. */
function DeliveryPage({ id, now }: { id: string; now: number }) {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const query = useDeliveryQuery(id);
  const [retrying, setRetrying] = useState<IntegrationDelivery | null>(null);
  const row = query.data ?? null;
  usePageTitle(row ? deliveryTitle(row, t) : t('itg.dl.body'));
  if (query.isError) return <LoadError variant="page" error={query.error} onRetry={() => void query.refetch()} />;
  if (!row) return <RowsSkeleton rows={6} />;
  return (
    <div className={styles.page} data-layout="phone">
      <section className={styles.card} data-testid="delivery-detail">
        <p className={styles.cellSub}>{deliverySubtitle(row, t)}</p>
        <DeliveryDetailBody row={row} now={now} />
        {row.channel === 'POSTBACK' && row.status === 'FAILED' ? (
          <button type="button" className={`${styles.button} ${styles.large} ${styles.wide}`} aria-haspopup="dialog" onClick={() => setRetrying(row)}><RefreshCw aria-hidden />{t('itg.dl.retryNow')}</button>
        ) : null}
      </section>
      {retrying ? <RetryDeliveryDialog row={retrying} phone={phone} onClose={() => setRetrying(null)} /> : null}
    </div>
  );
}

/**
 * Admin → «Integratsiyalar» (FE-37): «Elchi posilkalari» (KPI, diqqat talab qiladi, posilkalar va yaratish navbati,
 * webhook jurnali, holatlar mosligi), «Elchi prognozi» (FE-79, ELC-7), «Jurnal» (postback, CAPI, SMS, karta to'lovi, DLQ), «Tizim holati» (keyingi
 * bosqich). Rollar: ADMIN, SUPERADMIN (marshrut va backend `@Roles`).
 */
export default function AdminIntegrationsPage() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { eventId, deliveryId } = useParams();
  const [params, setParams] = useSearchParams();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const now = useClock();
  const role = useCurrentUserQuery().data?.role ?? null;
  const view = viewOf(pathname);
  const detail = Boolean(eventId || deliveryId);

  usePageStatus(phone || detail ? null : t('itg.live'), phone || detail ? null : tashkentClock(now));
  // «Elchi prognozi», «Jurnal» va «Tizim holati» — bo'limlar (pill), orqaga havolasi kerak emas; tana sahifalari — «Orqaga: Integratsiyalar».
  usePageBack(view !== 'parcels' && !detail ? 'none' : null);

  if (eventId) return <WebhookPage eventId={eventId} rowId={params.get('row')} now={now} />;
  if (deliveryId) return <DeliveryPage id={deliveryId} now={now} />;
  return <IntegrationsHome view={view} phone={phone} now={now} role={role} params={params} setParams={setParams} navigate={navigate} />;
}

interface HomeProps {
  view: View;
  phone: boolean;
  now: number;
  role: string | null;
  params: URLSearchParams;
  setParams: ReturnType<typeof useSearchParams>[1];
  navigate: ReturnType<typeof useNavigate>;
}

function IntegrationsHome({ view, phone, now, role, params, setParams, navigate }: HomeProps) {
  const { t } = useTranslation();
  const [sheet, setSheet] = useState(false);
  const [geo, setGeo] = useState(false);
  const finance = role !== null && FINANCE_VIEWERS.has(role);

  const patchParams = useCallback((patch: Record<string, string | number | null>) => {
    // Joriy URL dan: router holati o'tish (transition) ichida kechikib yangilanadi — tab bosilib darhol qidiruv yozilsa,
    // eski parametrlar yangi tabni bosib ketmasin. Brauzer URL i navigatsiyada darhol yangilanadi.
    setParams(() => {
      const next = new URLSearchParams(window.location.search);
      Object.entries(patch).forEach(([key, value]) => {
        if (value === null || value === '' || (value === 1 && key.endsWith('sahifa'))) next.delete(key);
        else next.set(key, String(value));
      });
      return next;
    }, { replace: true });
  }, [setParams]);

  const views: ReadonlyArray<{ key: View; path: string; label: string }> = [
    { key: 'parcels', path: INTEGRATIONS_PATH, label: t('itg.view.parcels') },
    { key: 'forecast', path: `${INTEGRATIONS_PATH}/forecast`, label: t('itg.view.forecast') },
    { key: 'journal', path: `${INTEGRATIONS_PATH}/journal`, label: t('itg.view.journal') },
    { key: 'system', path: `${INTEGRATIONS_PATH}/system`, label: t('itg.view.system') },
  ];
  const financeLink = finance ? (
    <Link className={`${styles.link} ${styles.topLink}`} to="/finance">{phone ? t('itg.sverkaShort') : t('itg.sverka')}<ExternalLink aria-hidden /></Link>
  ) : null;

  return (
    <div className={styles.page} data-layout={phone ? 'phone' : undefined}>
      <div className={styles.topRow}>
        <nav className={styles.sections} aria-label={t('itg.view.aria')}>
          {views.map((item) => (
            <Link key={item.key} to={item.path} className={styles.pill} aria-current={view === item.key ? 'page' : undefined}>{item.label}</Link>
          ))}
        </nav>
        {phone ? null : (
          <div className={styles.topActions}>
            {view === 'parcels' ? <button type="button" className={styles.button} aria-haspopup="dialog" onClick={() => setGeo(true)}><MapPinned aria-hidden />{t('itg.geo.title')}</button> : null}
            {financeLink}
          </div>
        )}
      </div>
      {phone ? (
        <div className={styles.liveRow}>
          <span className={styles.live}><RefreshCw aria-hidden />{t('itg.live')} · <strong>{tashkentClock(now)}</strong></span>
          <span className={styles.topActions}>
            {financeLink}
            {view === 'parcels' ? <button type="button" className={styles.iconButton} aria-haspopup="dialog" aria-label={t('itg.moreActions')} title={t('itg.moreActions')} onClick={() => setSheet(true)}><Ellipsis aria-hidden /></button> : null}
          </span>
        </div>
      ) : null}
      {view === 'parcels' ? <ParcelsView phone={phone} now={now} params={params} patchParams={patchParams} navigate={navigate} /> : null}
      {view === 'forecast' ? <ForecastView phone={phone} now={now} /> : null}
      {view === 'journal' ? <JournalHome phone={phone} now={now} params={params} patchParams={patchParams} navigate={navigate} /> : null}
      {view === 'system' ? <PlaceholderPage /> : null}
      {sheet ? (
        <Dialog open title={t('itg.moreActions')} icon={<Ellipsis />} onClose={() => setSheet(false)} testId="page-actions">
          <ul className={styles.sheetList} role="menu">
            <li role="none">
              <button type="button" role="menuitem" className={styles.sheetItem} onClick={() => { setSheet(false); window.setTimeout(() => setGeo(true)); }}>
                <MapPinned aria-hidden /><span><span>{t('itg.geo.title')}</span><small>{t('itg.geo.sub')}</small></span>
              </button>
            </li>
          </ul>
        </Dialog>
      ) : null}
      {geo ? <GeoSyncDialog phone={phone} onClose={() => setGeo(false)} /> : null}
    </div>
  );
}

interface ViewProps {
  phone: boolean;
  now: number;
  params: URLSearchParams;
  patchParams: (patch: Record<string, string | number | null>) => void;
  navigate: ReturnType<typeof useNavigate>;
}

function ParcelsView({ phone, now, params, patchParams, navigate }: ViewProps) {
  const { t } = useTranslation();
  const summary = useSummaryQuery();
  const queueTotal = useShipmentTotalQuery('missing');
  const createdTotal = useShipmentTotalQuery('created');
  const acts = useRecentActsQuery();
  const [refreshing, setRefreshing] = useState<ParcelTarget | null>(null);
  const [resending, setResending] = useState<{ row: AdminShipment; info: OrderParcelInfo | null } | null>(null);
  const [printing, setPrinting] = useState<{ id: string; at: string; count: number | null } | null>(null);
  const [openHook, setOpenHook] = useState<{ open: OpenWebhook; row: ElchiWebhook | null } | null>(null);

  const tabParam = params.get('tab') as ParcelTab | null;
  const parcelFilters: ParcelFilters = {
    tab: tabParam && PARCEL_TABS.includes(tabParam) ? tabParam : 'elchi',
    q: params.get('q') ?? '',
    product: params.get('mahsulot') ?? '',
    region: params.get('viloyat') ?? '',
    act: params.get('akt') ?? '',
    period: PARCEL_PERIODS.includes(params.get('davr') ?? '') ? params.get('davr') ?? '' : '',
    page: pageNumber(params.get('sahifa')),
  };
  const resultParam = params.get('natija') as WebhookResult | null;
  const hookFilters: WebhookFilters = {
    parcel: params.get('posilka') ?? '',
    result: resultParam && WEBHOOK_RESULTS.includes(resultParam) ? resultParam : '',
    page: pageNumber(params.get('wsahifa')),
  };
  // Havola orqali ochilgan webhook tanasi (`?webhook=…&row=…`), kompyuter va planshetda — o'ng oyna.
  const linkedHook = params.get('webhook');
  const drawerOpen: OpenWebhook | null = openHook?.open ?? (linkedHook && !phone ? { eventId: linkedHook, rowId: params.get('row') } : null);

  const setParcelFilters = (patch: Partial<ParcelFilters>) => patchParams({
    ...(patch.tab !== undefined ? { tab: patch.tab === 'elchi' ? null : patch.tab } : {}),
    ...(patch.q !== undefined ? { q: patch.q } : {}),
    ...(patch.product !== undefined ? { mahsulot: patch.product } : {}),
    ...(patch.region !== undefined ? { viloyat: patch.region } : {}),
    ...(patch.act !== undefined ? { akt: patch.act } : {}),
    ...(patch.period !== undefined ? { davr: patch.period } : {}),
    ...(patch.page !== undefined ? { sahifa: patch.page } : {}),
  });
  const setHookFilters = (patch: Partial<WebhookFilters>) => patchParams({
    ...(patch.parcel !== undefined ? { posilka: patch.parcel } : {}),
    ...(patch.result !== undefined ? { natija: patch.result } : {}),
    ...(patch.page !== undefined ? { wsahifa: patch.page } : {}),
  });
  const showQueue = () => {
    setParcelFilters({ tab: 'queue', page: 1 });
    window.setTimeout(() => document.getElementById('itg-parcels')?.focus());
  };
  const openWebhook = (row: ElchiWebhook) => {
    const rowId = row.id ?? null;
    if (phone) {
      void navigate(`${INTEGRATIONS_PATH}/webhooks/${encodeURIComponent(row.eventId)}${rowId ? `?row=${encodeURIComponent(rowId)}` : ''}`);
      return;
    }
    setOpenHook({ open: { eventId: row.eventId, rowId }, row });
  };
  const openWebhookById = (id: string) => {
    if (phone) void navigate(`${INTEGRATIONS_PATH}/webhooks/${encodeURIComponent(id)}`);
    else setOpenHook({ open: { eventId: id, rowId: null }, row: null });
  };
  const closeWebhook = () => {
    setOpenHook(null);
    if (linkedHook) patchParams({ webhook: null, row: null });
  };
  const actOf = (id: string): HandoverActRow | undefined => (acts.data ?? []).find((act) => act.id === id);
  const onAction = (action: ParcelAction, row: AdminShipment, info: OrderParcelInfo | null) => {
    if (action === 'refresh') setRefreshing({ orderId: row.salesOrderId, orderStatus: row.orderStatus, elchiStatus: row.elchiStatus ?? null, elchiStatusAt: row.elchiStatusAt ?? null });
    if (action === 'resend') setResending({ row, info });
    if (action === 'order') void navigate(orderPath(row.salesOrderId));
    if (action === 'act' && row.act) setPrinting({ id: row.act.id, at: row.act.at, count: actOf(row.act.id)?.parcelCount ?? null });
    if (action === 'webhooks') {
      setHookFilters({ parcel: leadNumber(row.salesOrderId), result: '', page: 1 });
      window.setTimeout(() => document.getElementById('itg-webhooks')?.focus());
    }
  };
  const attentionTarget = (orderId: string): ParcelTarget => {
    const item = summary.data?.attention.find((entry) => entry.orderId === orderId);
    return { orderId, orderStatus: item?.ourStatus ?? null, elchiStatus: item?.elchiStatus ?? null, elchiStatusAt: item?.elchiStatusAt ?? null };
  };

  const summaryData = summary.isError ? null : summary.data;
  const queueCount = queueTotal.data;
  return (
    <>
      <IntegrationBanner summary={summaryData} onQueue={showQueue} />
      <KpiGrid summary={summaryData} queueTotal={queueCount} createdTotal={createdTotal.data} acts={acts.data} />
      <div className={styles.split}>
        {summaryData ? (
          <div className={styles.splitMain}>
            <AttentionCard summary={summaryData} now={now} phone={phone} onRefresh={(orderId) => setRefreshing(attentionTarget(orderId))} onWebhook={openWebhookById} />
          </div>
        ) : null}
        <div className={summaryData ? styles.splitSide : styles.splitMain}>
          <QueueCard queueTotal={queueCount} acts={acts.data} onQueue={showQueue} />
        </div>
      </div>
      <ParcelsSection phone={phone} now={now} filters={parcelFilters} onFilters={setParcelFilters} queueTotal={queueCount} acts={acts.data} onAction={onAction} />
      <WebhooksSection phone={phone} now={now} filters={hookFilters} onFilters={setHookFilters} onOpen={openWebhook} />
      <StatusMap phone={phone} />
      {phone ? null : <WebhookDrawer open={drawerOpen} row={openHook?.row ?? null} now={now} onClose={closeWebhook} />}
      {refreshing ? <RefreshDialog target={refreshing} phone={phone} onClose={() => setRefreshing(null)} /> : null}
      {resending ? <ResendDialog row={resending.row} info={resending.info} phone={phone} onClose={() => setResending(null)} /> : null}
      {printing ? (
        <PrintDialog
          open
          title={t('itg.act.printTitle', { code: actCode(printing.id) })}
          description={tashkentDateTime(printing.at)}
          load={() => fetchActPdf(printing.id, `topshirish-akti-${printing.id}.pdf`)}
          facts={printing.count !== null ? [[t('itg.act.parcels'), String(printing.count)]] : undefined}
          onClose={() => setPrinting(null)}
          testId="act-print"
        />
      ) : null}
    </>
  );
}

function JournalHome({ phone, now, params, patchParams, navigate }: ViewProps) {
  const [opened, setOpened] = useState<IntegrationDelivery | null>(null);
  const [retrying, setRetrying] = useState<IntegrationDelivery | null>(null);
  const status = params.get('holat') as DeliveryStatus | null;
  const channel = params.get('kanal') as DeliveryChannel | null;
  const period = params.get('davr');
  const filters: JournalFilters = useMemo(() => ({
    status: status && JOURNAL_STATUSES.includes(status) ? status : '',
    channel: channel && JOURNAL_CHANNELS.includes(channel) ? channel : '',
    event: params.get('hodisa') ?? '',
    period: period === 'today' || period === 'month' ? period : 'week',
    q: params.get('q') ?? '',
    page: pageNumber(params.get('sahifa')),
  }), [status, channel, period, params]);
  const linked = params.get('yozuv');
  const setFilters = (patch: Partial<JournalFilters>) => patchParams({
    ...(patch.status !== undefined ? { holat: patch.status } : {}),
    ...(patch.channel !== undefined ? { kanal: patch.channel } : {}),
    ...(patch.event !== undefined ? { hodisa: patch.event } : {}),
    ...(patch.period !== undefined ? { davr: patch.period === 'week' ? null : patch.period } : {}),
    ...(patch.q !== undefined ? { q: patch.q } : {}),
    ...(patch.page !== undefined ? { sahifa: patch.page } : {}),
  });
  const open = (row: IntegrationDelivery) => {
    if (phone) void navigate(`${INTEGRATIONS_PATH}/journal/${encodeURIComponent(row.id)}`);
    else setOpened(row);
  };
  const drawerId = opened?.id ?? (linked && !phone ? linked : null);
  const close = () => {
    setOpened(null);
    if (linked) patchParams({ yozuv: null });
  };
  return (
    <>
      <JournalView phone={phone} now={now} filters={filters} onFilters={setFilters} onOpen={open} />
      {phone ? null : <DeliveryDrawer id={drawerId} listed={opened} now={now} onClose={close} onRetry={setRetrying} />}
      {retrying ? <RetryDeliveryDialog row={retrying} phone={phone} onClose={() => { setRetrying(null); close(); }} /> : null}
    </>
  );
}
