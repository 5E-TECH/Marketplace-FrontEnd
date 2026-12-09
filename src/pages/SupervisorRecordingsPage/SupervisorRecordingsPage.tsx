import { AudioLines } from 'lucide-react';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAdminLeadQuery } from '../../features/adminLeads/api/adminLeadsQueries';
import { useOperatorsStatsQuery } from '../../features/staff/api/staffQueries';
import { useCallDownloadAttemptQuery, useCallsQuery, useQueueOperatorsQuery } from '../../features/supervisor/api/supervisorQueries';
import type { CallRecord } from '../../features/supervisor/model/supervisorTypes';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { tashkentDate } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { useNow } from '../../shared/lib/useNow';
import { usePageBack, usePageTitle } from '../../shared/ui/PageHeader/pageTitle';
import { CallPlayer } from './components/CallPlayer';
import { CallsList } from './components/CallsList';
import { DisputeDialog } from './components/DisputeDialog';
import { DisputeFacts, DownloadDenied } from './components/DisputePanels';
import { MiniPlayer } from './components/MiniPlayer';
import { LeadHistoryCard, LeadOrderCard } from './components/LeadPanels';
import type { OperatorOption } from './components/OperatorPill';
import { PhoneCallsList } from './components/PhoneCallsList';
import { ActionsSheet } from './components/PhoneSheets';
import { PlaybackScope } from './components/PlaybackScope';
import { MissingBanner, OperatorTodayCard, QualityCard } from './components/SideCards';
import { callViewOf, type CallView } from './model/callView';
import { CALLS_PAGE_SIZE, callsQueryOf, parseRecordingsParams, periodRange, recordingsSearch, type RecordingsParams } from './model/recordingsParams';
import styles from './SupervisorRecordingsPage.module.css';
import player from './components/CallPlayer.module.css';

/** Telefonda bir yuklashda ko'pi bilan (backend `limit` chegarasi). */
const MAX_PHONE_ROWS = 100;

/**
 * Nazoratchining «Qo‘ng‘iroq yozuvlari» (nazoratchi-yozuvlar, FE-11): yozuvsiz qo'ng'iroq banneri, ro'yxat (tablar,
 * filtrlar, sahifalash), stereo pleyer (tinglash audit jurnaliga yoziladi — TEL-7; yuklab olish faqat admin), lid va
 * buyurtma, lid tarixi, operatorning bugungi ko'rsatkichlari va sifat bahosi (2-bosqich).
 */
export default function SupervisorRecordingsPage() {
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
  const live = useQueueOperatorsQuery();
  const statsPeriod = params.period === 'week' ? 'week' : 'today';
  const stats = useOperatorsStatsQuery(statsPeriod);
  const todayStats = useOperatorsStatsQuery('today', Boolean(params.operatorId));

  const onChange = useCallback((patch: Partial<RecordingsParams>) => {
    setSearch(recordingsSearch({ ...parseRecordingsParams(new URLSearchParams(window.location.search)), ...patch }), { replace: true });
  }, [setSearch]);
  const hrefOf = (callId: string) => `?${recordingsSearch({ ...params, callId, download: false, player: phone }).toString()}`;
  const listHref = `/supervisor/recordings?${recordingsSearch({ ...params, player: false }).toString()}`;
  const playerHref = `?${recordingsSearch({ ...params, player: true }).toString()}`;

  // Tanlangan qo'ng'iroq: URL dagi (ro'yxatda bo'lmasa — oxirgi ko'rilgani) yoki ro'yxatdagi birinchi tayyor yozuv
  // (telefonda — faqat URL dagi: ro'yxat sahifasida pleyer yo'q).
  const items = calls.data?.items;
  const found = params.callId ? items?.find((item) => item.id === params.callId) ?? null : null;
  const [remembered, setRemembered] = useState<CallRecord | null>(null);
  if (found && found !== remembered) setRemembered(found);
  const selectedCall = params.callId
    ? found ?? (remembered?.id === params.callId ? remembered : null)
    : phone ? null : items?.find((item) => item.recording === 'READY') ?? null;
  const view: CallView | null = selectedCall ? callViewOf(selectedCall, now) : null;
  const leadQuery = useAdminLeadQuery(view?.call.leadId ?? '');
  const leadHref = view ? `/supervisor/leads/${encodeURIComponent(view.call.leadId)}` : '/supervisor/leads';
  const [disputing, setDisputing] = useState<CallView | null>(null);
  const [menu, setMenu] = useState<CallView | null>(null);
  const downloadAttempt = useCallDownloadAttemptQuery(params.download ? params.callId : null);

  const statsMap = useMemo(() => new Map((stats.data ?? []).map((row) => [row.operatorId, row])), [stats.data]);
  const countable = params.period === 'today' || params.period === 'week';
  const operators: OperatorOption[] = useMemo(() => (live.data ?? [])
    .map((item) => ({ id: item.operatorId, name: item.name, count: countable && stats.data ? statsMap.get(item.operatorId)?.attempts ?? 0 : null }))
    .sort((a, b) => a.name.localeCompare(b.name, 'uz')), [live.data, statsMap, stats.data, countable]);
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
  const card = leadQuery.data ?? null;
  const playerCard = view ? (
    <>
      <CallPlayer view={view} onDispute={setDisputing} leadHref={leadHref} />
      {view.call.dispute ? <DisputeFacts view={view} dispute={view.call.dispute} card={card} leadHref={leadHref} /> : null}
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
      <div className={styles.pairMain}><LeadOrderCard view={view} card={card} loading={leadQuery.isPending} failed={leadQuery.isError} leadHref={leadHref} /></div>
      <div className={styles.pairSide}><LeadHistoryCard view={view} card={card} loading={leadQuery.isPending} failed={leadQuery.isError} /></div>
    </div>
  ) : null;
  const operatorCard = params.operatorId ? (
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
  if (params.download && params.callId) {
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

  const dialog = disputing ? <DisputeDialog view={disputing} card={card} onClose={() => setDisputing(null)} /> : null;

  if (layout === 'phone') {
    return (
      <PlaybackScope key={view?.id ?? 'none'} view={view} open={Boolean(params.callId)}>
        {params.player && view ? (
          <PhonePlayerPage title={view.lead} backHref={listHref}>
            <CallPlayer view={view} phone onDispute={setDisputing} onMenu={setMenu} leadHref={leadHref} />
            {view.call.dispute ? <DisputeFacts view={view} dispute={view.call.dispute} card={card} leadHref={leadHref} /> : null}
            <LeadOrderCard view={view} card={card} loading={leadQuery.isPending} failed={leadQuery.isError} leadHref={leadHref} />
            <LeadHistoryCard view={view} card={card} loading={leadQuery.isPending} failed={leadQuery.isError} />
          </PhonePlayerPage>
        ) : (
          <div className={styles.page} data-layout={layout} data-testid="supervisor-recordings">
            {banner}
            {list}
            {operatorCard}
            <QualityCard />
            <MiniPlayer href={playerHref} />
          </div>
        )}
        {menu ? (
          <ActionsSheet
            view={menu}
            onClose={() => setMenu(null)}
            onDispute={() => {
              setMenu(null);
              setDisputing(menu);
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
          {banner}
          {playerCard}
          {list}
          {leadCards}
          <div className={styles.pair}>
            {operatorCard ? <div className={styles.pairMain}>{operatorCard}</div> : null}
            <div className={styles.pairMain}><QualityCard /></div>
          </div>
          {dialog}
        </div>
      </PlaybackScope>
    );
  }

  return (
    <PlaybackScope key={view?.id ?? 'none'} view={view} open={Boolean(params.callId)}>
      <div className={styles.page} data-layout={layout} data-testid="supervisor-recordings">
        {banner}
        <div className={styles.columns}>
          <div className={styles.left}>
            {list}
            {operatorCard}
          </div>
          <div className={styles.right}>
            {playerCard}
            {leadCards}
            <QualityCard />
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
