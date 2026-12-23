import { useQueryClient } from '@tanstack/react-query';
import { AudioLines } from 'lucide-react';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAdminLeadQuery } from '../../features/adminLeads/api/adminLeadsQueries';
import { adminRecordingsKeys, useDisputeSetterName } from '../../features/adminRecordings/api/adminRecordingsQueries';
import { useOperatorNamesQuery } from '../../features/adminMetrics/api/metricsQueries';
import { RecordingsSectionTabs } from '../../features/liveCalls/ui/RecordingsSectionTabs';
import { useOperatorsStatsQuery } from '../../features/staff/api/staffQueries';
import { useCallDownloadAttemptQuery, useCallsQuery, useQueueOperatorsQuery } from '../../features/supervisor/api/supervisorQueries';
import type { CallRecord } from '../../features/supervisor/model/supervisorTypes';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { shortOptionalName } from '../../shared/lib/personName';
import { tashkentDate } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { useNow } from '../../shared/lib/useNow';
import { usePageBack, usePageTitle } from '../../shared/ui/PageHeader/pageTitle';
import { HistoryCard, StorageCard } from '../AdminRecordingsPage/components/AdminCards';
import { AUDIT_HREF } from '../AdminRecordingsPage/model/historyRows';
import { CloseDisputeDialog, DownloadDialog } from '../AdminRecordingsPage/components/AdminDialogs';
import { CallPlayer, type AdminPlayerActions } from './components/CallPlayer';
import { CallsList } from './components/CallsList';
import { DisputeDialog } from './components/DisputeDialog';
import { DisputeFacts, DownloadDenied } from './components/DisputePanels';
import { EvaluationCard } from './components/EvaluationCard';
import { MiniPlayer } from './components/MiniPlayer';
import { LeadHistoryCard, LeadOrderCard } from './components/LeadPanels';
import type { OperatorOption } from './components/OperatorPill';
import { PhoneCallsList } from './components/PhoneCallsList';
import { ActionsSheet } from './components/PhoneSheets';
import { PlaybackScope } from './components/PlaybackScope';
import { QuotaCard } from './components/QuotaCard';
import { MissingBanner, OperatorTodayCard } from './components/SideCards';
import { callViewOf, type CallView } from './model/callView';
import { CALLS_PAGE_SIZE, callsQueryOf, parseRecordingsParams, periodRange, recordingsSearch, type RecordingsParams } from './model/recordingsParams';
import styles from './SupervisorRecordingsPage.module.css';
import player from './components/CallPlayer.module.css';

/** Telefonda bir yuklashda ko'pi bilan (backend `limit` chegarasi). */
const MAX_PHONE_ROWS = 100;

/**
 * Nazoratchining «Qo‘ng‘iroq yozuvlari» (nazoratchi-yozuvlar, FE-11): yozuvsiz qo'ng'iroq banneri, ro'yxat (tablar,
 * filtrlar, sahifalash), stereo pleyer (tinglash audit jurnaliga yoziladi — TEL-7; yuklab olish faqat admin), lid va
 * buyurtma, lid tarixi, operatorning bugungi ko'rsatkichlari, sifat bahosi va haftalik kvota (FE-64, TEL-12).
 */
export default function SupervisorRecordingsPage() {
  return <RecordingsScreen />;
}

/**
 * Yozuvlar ekrani — nazoratchi va admin (admin-yozuvlar) uchun umumiy. Admin: operatorlar xodimlar ro'yxatidan
 * (`queue-summary` adminga yopiq), pleyerda «Yuklab olish», «Nizoli deb belgilash» va «Nizoni yopish» (BE-52 — faqat
 * ADMIN, SUPERADMIN), operator va sifat kartalari o'rnida — «Saqlash va ruxsat» hamda «Yozuv tarixi» (audit jurnalidan).
 * Nazoratchi nizo belgisi va saqlash muddatini faqat ko'radi. «Sifat bahosi» va haftalik kvota ikkalasida (BE-89:
 * nazoratchi, admin va superadmin baholaydi); varaqani (mezon, og'irlik, ball) — admin.
 */
export function RecordingsScreen({ admin = false }: { admin?: boolean }) {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const narrow = useMediaQuery('(max-width: 1023.98px)');
  const layout = phone ? 'phone' : narrow ? 'tablet' : 'desktop';
  const now = useNow();
  const today = tashkentDate(now);
  const [search, setSearch] = useSearchParams();
  const params = parseRecordingsParams(search);
  // Telefon: «Yana 10 ta qo‘ng‘iroq» — `page` yuklangan bo'laklar soni, so'rov boshidan (backend chegarasi 100).
  const query = phone
    ? { ...callsQueryOf(params, today), page: 1, limit: Math.min(params.page * CALLS_PAGE_SIZE, MAX_PHONE_ROWS) }
    : callsQueryOf(params, today);
  const range = periodRange(params.period, today);

  const calls = useCallsQuery(query);
  const allCount = useCallsQuery({ ...query, tab: 'all', page: 1, limit: 1 }, params.tab !== 'all');
  const missing = useCallsQuery({ tab: 'missing', operatorId: params.operatorId ?? undefined, ...range, page: 1, limit: 1 });
  const operatorMissing = useCallsQuery({ tab: 'missing', operatorId: params.operatorId ?? undefined, from: today, to: today, page: 1, limit: 1 }, Boolean(params.operatorId));
  const live = useQueueOperatorsQuery(!admin);
  const roster = useOperatorNamesQuery(admin, true);
  const statsPeriod = params.period === 'week' ? 'week' : 'today';
  const statsScope = admin ? 'admin' : 'supervisor';
  const stats = useOperatorsStatsQuery(statsPeriod, statsScope);
  const todayStats = useOperatorsStatsQuery('today', statsScope, Boolean(params.operatorId));

  const onChange = useCallback((patch: Partial<RecordingsParams>) => {
    setSearch(recordingsSearch({ ...parseRecordingsParams(new URLSearchParams(window.location.search)), ...patch }), { replace: true });
  }, [setSearch]);
  const hrefOf = (callId: string) => `?${recordingsSearch({ ...params, callId, download: false, player: phone }).toString()}`;
  const listHref = `${admin ? '/admin' : '/supervisor'}/recordings?${recordingsSearch({ ...params, player: false }).toString()}`;
  const playerHref = `?${recordingsSearch({ ...params, player: true }).toString()}`;

  // Tanlangan qo'ng'iroq: URL dagi (ro'yxatda bo'lmasa — oxirgi ko'rilgani) yoki ro'yxatdagi birinchi tayyor yozuv
  // (telefonda — faqat URL dagi: ro'yxat sahifasida pleyer yo'q).
  const items = calls.data?.items;
  const found = params.callId ? items?.find((item) => item.id === params.callId) ?? null : null;
  const [remembered, setRemembered] = useState<CallRecord | null>(null);
  if (found && found !== remembered) setRemembered(found);
  const listed = params.callId
    ? found ?? (remembered?.id === params.callId ? remembered : null)
    : phone ? null : items?.find((item) => item.recording === 'READY') ?? null;
  // Admin: nizo belgisi qo'yilgan/olingan yozuv — ro'yxat yangilanguncha (nizoli tabdan chiqsa — doim) server javobidagisi.
  const [patched, setPatched] = useState<{ call: CallRecord; at: number } | null>(null);
  const fresher = patched && listed?.id === patched.call.id && !(found && calls.dataUpdatedAt > patched.at);
  const selectedCall = fresher ? patched.call : listed;
  const queryClient = useQueryClient();
  // Nizo belgilandi yoki olindi — «Yozuv tarixi» (audit) ham yangilanadi.
  const onSaved = (call: CallRecord) => {
    setPatched({ call, at: Date.now() });
    void queryClient.invalidateQueries({ queryKey: adminRecordingsKeys.audit(call.id) });
  };
  const view: CallView | null = selectedCall ? callViewOf(selectedCall, now) : null;
  const leadQuery = useAdminLeadQuery(view?.call.leadId ?? '');
  const card = leadQuery.data ?? null;
  const area = admin ? '/admin' : '/supervisor';
  const leadHref = view ? `${area}/leads/${encodeURIComponent(view.call.leadId)}` : `${area}/leads`;
  const [disputing, setDisputing] = useState<CallView | null>(null);
  const dispute = view?.call.retention?.dispute ?? null;
  // Qo'lda qo'yilgan nizoni kim belgilagani — faqat adminga (audit jurnali); avtomatik nizolar — «Tizim».
  const disputeBy = useDisputeSetterName(admin && dispute?.reason === 'ADMIN' ? view?.id ?? null : null);
  const disputeFacts = view && dispute ? <DisputeFacts view={view} dispute={dispute} card={card} leadHref={leadHref} by={disputeBy} /> : null;
  const [menu, setMenu] = useState<CallView | null>(null);
  const downloadAttempt = useCallDownloadAttemptQuery(!admin && params.download ? params.callId : null);
  // Admin: yuklab olish (havola bilan kelsa — oyna darhol ochiladi) va nizoni yopish oynalari.
  const [downloading, setDownloading] = useState<CallView | null>(null);
  const [closing, setClosing] = useState<CallView | null>(null);
  const downloadView = downloading ?? (admin && params.download && view?.state === 'READY' ? view : null);
  const adminActions: AdminPlayerActions | undefined = admin
    ? { onDownload: setDownloading, onCloseDispute: setClosing, integrationsHref: '/admin/integrations', auditHref: AUDIT_HREF }
    : undefined;
  const phoneNote = admin ? t('arec.l.phone') : undefined;

  const statsMap = useMemo(() => new Map((stats.data ?? []).map((row) => [row.operatorId, row])), [stats.data]);
  const countable = params.period === 'today' || params.period === 'week';
  const operators: OperatorOption[] = useMemo(() => (admin
    ? [...(roster.data?.names ?? new Map<string, string>())].map(([operatorId, name]) => ({ operatorId, name }))
    : live.data ?? [])
    .map((item) => ({ id: item.operatorId, name: item.name, count: countable && stats.data ? statsMap.get(item.operatorId)?.attempts ?? 0 : null }))
    .sort((a, b) => a.name.localeCompare(b.name, 'uz')), [admin, roster.data, live.data, statsMap, stats.data, countable]);
  // Kvota javobida faqat operator ID si: ismlar — operatorlar ro'yxati va yozuvlardan.
  const operatorNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of items ?? []) if (item.operatorName) map.set(item.operatorId, shortOptionalName(item.operatorName));
    for (const item of operators) map.set(item.id, item.name);
    return map;
  }, [items, operators]);
  const operatorsTotal = countable && stats.data ? stats.data.reduce((sum, row) => sum + row.attempts, 0) : null;
  const operatorName = params.operatorId
    ? operators.find((item) => item.id === params.operatorId)?.name ?? items?.find((item) => item.operatorId === params.operatorId)?.operatorName ?? null
    : null;

  const missingCount = missing.data?.missingRecordings ?? 0;
  const latestMissing = missing.data?.items[0] ?? null;
  const banner = missingCount > 0 ? (
    <MissingBanner
      count={missingCount}
      latest={latestMissing}
      now={now}
      onOpen={() => onChange({ tab: 'missing', page: 1, callId: missingCount === 1 ? latestMissing?.id ?? null : null })}
    />
  ) : null;

  const List = phone ? PhoneCallsList : CallsList;
  const list = (
    <List
      params={params}
      onChange={onChange}
      hrefOf={hrefOf}
      page={calls.data}
      allTotal={params.tab === 'all' ? null : allCount.data?.total ?? null}
      loading={calls.isFetching}
      error={calls.error}
      onRetry={() => void calls.refetch()}
      operators={operators}
      operatorsTotal={operatorsTotal}
      selectedId={view?.id ?? null}
      now={now}
    />
  );
  const playerCard = view ? (
    <>
      <CallPlayer view={view} onDispute={setDisputing} leadHref={leadHref} admin={adminActions} />
      {disputeFacts}
    </>
  ) : calls.data ? (
    <section className={player.player} aria-label={t('nrec.p.empty')}>
      <div className={player.stateBox} role="status">
        <span className={player.stateIcon} aria-hidden><AudioLines /></span>
        <div className={player.stateBody}>
          <p className={player.stateTitle}>{t('nrec.p.empty')}</p>
          <p className={player.stateText}>{t('nrec.p.emptyText')}</p>
        </div>
      </div>
    </section>
  ) : null;
  const leadCards = view ? (
    <div className={styles.pair}>
      <div className={styles.pairMain}><LeadOrderCard view={view} card={card} loading={leadQuery.isPending} failed={leadQuery.isError} leadHref={leadHref} phoneNote={phoneNote} /></div>
      <div className={styles.pairSide}><LeadHistoryCard view={view} card={card} loading={leadQuery.isPending} failed={leadQuery.isError} /></div>
    </div>
  ) : null;
  const historyCard = admin && view ? <HistoryCard view={view} now={now} /> : null;
  const operatorCard = !admin && params.operatorId ? (
    <OperatorTodayCard
      operatorId={params.operatorId}
      name={operatorName ?? params.operatorId}
      live={live.data?.find((item) => item.operatorId === params.operatorId) ?? null}
      stats={todayStats.data?.find((row) => row.operatorId === params.operatorId) ?? null}
      missing={operatorMissing.data ? { count: operatorMissing.data.missingRecordings, latest: operatorMissing.data.items[0] ?? null } : null}
      now={now}
    />
  ) : null;

  // TEL-7: yuklab olish havolasi — nazoratchiga 403, urinish audit jurnalida; yozuvni shu sahifada tinglash mumkin.
  if (!admin && params.download && params.callId) {
    const callId = params.callId;
    return (
      <div className={styles.page} data-layout={layout} data-testid="supervisor-recordings">
        {downloadAttempt.data || downloadAttempt.isError ? (
          <DownloadDenied
            callId={callId}
            view={view}
            at={downloadAttempt.data?.at ?? downloadAttempt.errorUpdatedAt}
            onListen={() => onChange({ callId, download: false })}
            onBack={() => onChange({ callId: null, download: false })}
          />
        ) : null}
      </div>
    );
  }

  const closeDownload = () => {
    setDownloading(null);
    if (params.download) onChange({ download: false });
  };
  const dialog = (
    <>
      {admin && disputing ? <DisputeDialog view={disputing} card={card} onSaved={onSaved} onClose={() => setDisputing(null)} /> : null}
      {downloadView ? <DownloadDialog view={downloadView} onClose={closeDownload} /> : null}
      {/* Nizoli tabda belgisi olingan yozuv ro'yxatdan chiqadi — pleyer yangilangan yozuv bilan qoladi. */}
      {closing ? <CloseDisputeDialog view={closing} onClose={() => setClosing(null)} onClosed={onSaved} /> : null}
    </>
  );
  // FE-67: «Yozuvlar | Jonli» — faqat nazoratchiga (admin jonli tinglash ekrani — taklif savoli).
  const sections = admin ? null : <RecordingsSectionTabs current="recordings" />;
  // FE-64 (BE-89): «Sifat bahosi» pleyer ostida (nazoratchi, admin va superadmin baholaydi), «Haftalik kvota» — ro'yxat yonida.
  const scorecardHref = `${area}/recordings/scorecard`;
  const evaluationCard = <EvaluationCard key={view?.id ?? 'none'} view={view} now={now} scorecardHref={scorecardHref} admin={admin} />;
  const quotaCard = (
    <QuotaCard now={now} operatorId={params.operatorId} onOperator={(operatorId) => onChange({ operatorId, page: 1, callId: null })} scorecardHref={scorecardHref} names={operatorNames} />
  );

  if (layout === 'phone') {
    return (
      <PlaybackScope key={view?.id ?? 'none'} view={view} open={Boolean(params.callId)}>
        {params.player && view ? (
          <PhonePlayerPage title={view.lead} backHref={listHref}>
            <CallPlayer view={view} phone onDispute={setDisputing} onMenu={setMenu} leadHref={leadHref} admin={adminActions} />
            {disputeFacts}
            {evaluationCard}
            <LeadOrderCard view={view} card={card} loading={leadQuery.isPending} failed={leadQuery.isError} leadHref={leadHref} phoneNote={phoneNote} />
            <LeadHistoryCard view={view} card={card} loading={leadQuery.isPending} failed={leadQuery.isError} />
            {historyCard}
          </PhonePlayerPage>
        ) : (
          <div className={styles.page} data-layout={layout} data-testid="supervisor-recordings">
            {sections}
            {banner}
            {list}
            {operatorCard}
            {quotaCard}
            {admin ? <StorageCard phone /> : null}
            <MiniPlayer href={playerHref} />
          </div>
        )}
        {admin && menu ? (
          <ActionsSheet
            view={menu}
            onClose={() => setMenu(null)}
            onDispute={() => {
              setMenu(null);
              setDisputing(menu);
            }}
            onDownload={() => {
              setMenu(null);
              setDownloading(menu);
            }}
            onCloseDispute={() => {
              setMenu(null);
              setClosing(menu);
            }}
          />
        ) : null}
        {dialog}
      </PlaybackScope>
    );
  }

  if (layout !== 'desktop') {
    return (
      <PlaybackScope key={view?.id ?? 'none'} view={view} open={Boolean(params.callId)}>
        <div className={styles.page} data-layout={layout} data-testid="supervisor-recordings">
          {sections}
          {banner}
          {playerCard}
          {evaluationCard}
          {list}
          {leadCards}
          {admin ? (
            <>
              {historyCard}
              <StorageCard />
              {quotaCard}
            </>
          ) : (
            <div className={styles.pair}>
              {operatorCard ? <div className={styles.pairMain}>{operatorCard}</div> : null}
              <div className={styles.pairMain}>{quotaCard}</div>
            </div>
          )}
          {dialog}
        </div>
      </PlaybackScope>
    );
  }

  return (
    <PlaybackScope key={view?.id ?? 'none'} view={view} open={Boolean(params.callId)}>
      <div className={styles.page} data-layout={layout} data-testid="supervisor-recordings">
        {sections}
        {banner}
        <div className={styles.columns}>
          <div className={styles.left}>
            {list}
            {operatorCard}
            {quotaCard}
            {admin ? <StorageCard /> : null}
          </div>
          <div className={styles.right}>
            {playerCard}
            {evaluationCard}
            {leadCards}
            {historyCard}
          </div>
        </div>
        {dialog}
      </div>
    </PlaybackScope>
  );
}

/** Telefondagi pleyer sahifasi (holatlar 17): yuqori qatorda «‹ L-1276», orqaga — ro'yxat (yozuv tanlangan qoladi). */
function PhonePlayerPage({ title, backHref, children }: { title: string; backHref: string; children: ReactNode }) {
  const { t } = useTranslation();
  usePageBack({ path: backHref, label: t('nrec.m.back') });
  usePageTitle(title);
  return <div className={styles.page} data-layout="phone" data-testid="supervisor-recordings" data-view="player">{children}</div>;
}
