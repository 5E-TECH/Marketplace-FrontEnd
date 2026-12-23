import { App } from 'antd';
import { Headphones, Info, Mic, Phone, PhoneCall, PhoneOff, Radio, Timer, TriangleAlert, UsersRound, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAppSelector } from '../../app/store/hooks';
import { selectAuthUser } from '../../features/auth/model/authSlice';
import { FraudErrorBlock, FraudSpinner } from '../../features/adminFraud/ui/FraudStates';
import ui from '../../features/adminFraud/ui/fraudUi.module.css';
import { MissingNote } from '../../features/leadDistribution/ui/DistributionParts';
import ld from '../../features/leadDistribution/ui/leadDistribution.module.css';
import { useLiveCallsQuery, useMonitorMutation, type MonitorAction } from '../../features/liveCalls/api/liveCallsQueries';
import {
  activeSession, clockText, isTalking, liveCounts, longestCall, matchesLiveFilter, monitorBlock, parseLiveFilter, sessionCall, sortLive,
  talkSeconds, type MonitorBlock,
} from '../../features/liveCalls/lib/liveCallRules';
import { LIVE_FILTERS, MONITOR_MODES, type LiveCall, type LiveCallsView, type LiveFilter, type MonitorMode, type MonitorSession } from '../../features/liveCalls/model/liveCallTypes';
import { RecordingsSectionTabs } from '../../features/liveCalls/ui/RecordingsSectionTabs';
import { Avatar } from '../../features/staff/ui/StaffBadges';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { leadNumber } from '../../shared/lib/leadNumber';
import { tashkentClock } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { useNow } from '../../shared/lib/useNow';
import { Badge, DotLabel } from '../../shared/ui/Badge/Badge';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog/ConfirmDialog';
import { usePageBack, usePageStatus } from '../../shared/ui/PageHeader/pageTitle';
import styles from './SupervisorLiveCallsPage.module.css';

type Translate = ReturnType<typeof useTranslation>['t'];

const MODE_ICONS: Record<MonitorMode, LucideIcon> = { LISTEN: Headphones, WHISPER: Mic, BARGE: UsersRound };

/** Qo'shilish tasdig'i: qaysi suhbatga va qanday (yangi seans yoki rejimni almashtirish). */
interface BargeTarget {
  call: LiveCall;
  kind: 'start' | 'change';
}

/**
 * «Jonli qo‘ng‘iroqlar» (FE-67; sahifalar-royxati №128 `nazoratchi-jonli`, karkas-E: «Qo‘ng‘iroq yozuvlari» ichidagi
 * «Jonli» yorlig'i; TZ TEL-11). Dizayn taxtasi chizilmagan — mavjud E sahifalar nusxasi: yorliqlar va sonlar — «Navbat |
 * Taqsimot», ro'yxat — «Operatorlar — Hozir». Faol qo'ng'iroqlar har 5 soniyada; nazoratchi suhbatni tinglaydi, operatorga
 * shivirlaydi yoki suhbatga qo'shiladi (qo'shilish — faqat tasdiq oynasidan keyin). Tizim nazoratchining biriktirilgan
 * telefoniga qo'ng'iroq qiladi. Mijoz raqami — faqat oxirgi 4 raqam. Hamma amal audit jurnaliga yoziladi (server).
 */
/** «Telefoningiz jiringlaydi» xabarining kaliti — go'shak olinganda yopish uchun. */
const RINGING_TOAST = 'live-monitor-ringing';

export default function SupervisorLiveCallsPage() {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const narrow = useMediaQuery('(max-width: 1023.98px)');
  const placement = phone ? 'top' as const : 'bottomRight' as const;
  const now = useNow();
  const selfId = String(useAppSelector(selectAuthUser)?.id ?? '');
  const [params, setParams] = useSearchParams();
  const filter = parseLiveFilter(params.get('state'));
  // Telefoningiz jiringlayotganda ro'yxat tezroq so'raladi (oldingi javobdan: seans `CONNECTING`).
  const [fast, setFast] = useState(false);
  const query = useLiveCallsQuery(fast);
  const view = query.data;
  const session = activeSession(view?.session);
  const connecting = session?.state === 'CONNECTING';
  if (connecting !== fast) setFast(connecting);
  const mutation = useMonitorMutation();
  const [barge, setBarge] = useState<BargeTarget | null>(null);
  // «Real vaqtda yangilanadi · 14:37» — yuqori qatorda; planshetda u tor (o'sha qatorda faqat sarlavha), «Operatorlar»dagidek.
  const status = view && !(narrow && !phone) ? tashkentClock(query.dataUpdatedAt) : null;
  usePageStatus(status ? t('nq.live') : null, status);
  // Yorliq — o'sha bo'lim sahifasi (sarlavha ham «Qo‘ng‘iroq yozuvlari»): «‹ Qo‘ng‘iroq yozuvlari» havolasi kerak emas.
  usePageBack('none');
  useEndedToast(view?.session ?? null, placement);
  // Go'shak olindi (yoki seans tugadi) — «Telefoningiz jiringlaydi» xabari eskirdi, yopiladi.
  useEffect(() => {
    if (!connecting) notification.destroy(RINGING_TOAST);
  }, [connecting, notification]);

  const run = (action: MonitorAction, call: LiveCall | null) => {
    mutation.mutate(action, {
      onSuccess: (next) => {
        setBarge(null);
        if (action.kind === 'start') {
          const where = call ? { lead: leadNumber(call.leadId), operator: call.operatorName } : null;
          notification.info({ key: RINGING_TOAST, title: t('lc.toast.started'), description: where ? t('lc.toast.startedText', where) : undefined, placement, duration: 5 });
        } else if (action.kind === 'change') {
          notification.success({ title: t('lc.toast.mode', { mode: t(`lc.action.${next.mode}`) }), placement, duration: 4 });
        } else {
          notification.success({ title: t('lc.toast.stopped'), placement, duration: 4 });
        }
      },
      onError: (error) => {
        setBarge(null);
        notification.error({ title: t('lc.toast.failed'), description: getApiErrorMessage(error), placement, duration: 6 });
      },
    });
  };

  /** Qatordagi yoki seans panelidagi rejim tugmasi: qo'shilish — faqat tasdiq oynasidan keyin. */
  const choose = (call: LiveCall, mode: MonitorMode) => {
    const kind = session?.callId === call.id ? 'change' : 'start';
    if (kind === 'change' && session?.mode === mode) return;
    if (mode === 'BARGE') {
      setBarge({ call, kind });
      return;
    }
    run({ kind, callId: call.id, mode }, call);
  };

  let body: ReactNode;
  if (query.isError && !view) {
    body = (
      <section className={ui.card}>
        <FraudErrorBlock title={t('lc.errorTitle')} text={t('lc.errorText')} error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} testId="live-error" />
      </section>
    );
  } else if (!view) {
    body = <section className={ui.card} aria-busy><FraudSpinner>{t('lc.loading')}</FraudSpinner></section>;
  } else {
    const items = sortLive(view.items);
    const current = session ? sessionCall(items, session) : null;
    body = (
      <>
        <Tiles view={view} items={items} now={now} />
        <AccessNote view={view} />
        {session ? (
          <SessionPanel
            session={session}
            call={current}
            now={now}
            busy={mutation.isPending}
            onMode={(mode) => (current ? choose(current, mode) : undefined)}
            onStop={() => run({ kind: 'stop', callId: session.callId }, current)}
          />
        ) : null}
        <LiveList
          view={view}
          items={items}
          filter={filter}
          now={now}
          selfId={selfId}
          layout={phone ? 'phone' : 'desktop'}
          busy={mutation.isPending}
          onFilter={(value) => {
            const next = new URLSearchParams(window.location.search);
            if (value === 'all') next.delete('state');
            else next.set('state', value);
            setParams(next, { replace: true });
          }}
          onChoose={choose}
        />
      </>
    );
  }

  return (
    <div className={styles.page} data-testid="supervisor-live">
      <RecordingsSectionTabs current="live" />
      {body}
      <ConfirmDialog
        open={barge !== null}
        title={t('lc.barge.title')}
        description={barge ? (
          <div className={styles.stack} data-testid="barge-confirm">
            <p className={styles.sessionText}>{t('lc.barge.text', { customer: barge.call.customerName, operator: barge.call.operatorName })}</p>
            <p className={ui.note}><Info aria-hidden />{t('lc.barge.audit')}</p>
          </div>
        ) : null}
        confirmText={t('lc.barge.confirm')}
        cancelText={t('lc.cancel')}
        loading={mutation.isPending}
        onCancel={() => setBarge(null)}
        onConfirm={() => {
          if (barge) run({ kind: barge.kind, callId: barge.call.id, mode: 'BARGE' }, barge.call);
        }}
      />
    </div>
  );
}

/**
 * Seans o'zi tugasa (suhbat tugadi, telefon olinmadi, provayder ulamadi) — bir marta xabar. Faqat shu sahifada faol
 * ko'rilgan seans uchun: sahifa ochilganda eski tugagan seans xabar bermaydi. «To‘xtatish» ning o'z xabari bor.
 */
function useEndedToast(session: MonitorSession | null, placement: 'top' | 'bottomRight') {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const seen = useRef(new Set<string>());
  const told = useRef(new Set<string>());
  const id = session?.id;
  const state = session?.state;
  const reason = session?.endReason;
  useEffect(() => {
    if (!id) return;
    if (state !== 'ENDED') {
      seen.current.add(id);
      return;
    }
    if (!seen.current.has(id) || told.current.has(id) || !reason || reason === 'STOPPED') return;
    told.current.add(id);
    notification.warning({ title: t(`lc.toast.ended.${reason}`), placement, duration: 6 });
  }, [id, state, reason, notification, t, placement]);
}

function Tiles({ view, items, now }: { view: LiveCallsView; items: readonly LiveCall[]; now: number }) {
  const { t } = useTranslation();
  const counts = liveCounts(items);
  const longest = longestCall(items);
  const seconds = longest ? talkSeconds(longest, now) : null;
  const server = view.source === 'server';
  return (
    <ul className={ld.tiles} aria-label={t('lc.tiles')}>
      <li className={ld.tile} data-testid="live-tile-active">
        <span className={ld.tileLabel}><PhoneCall aria-hidden />{t('lc.tile.active')}</span>
        <span className={ld.tileValue}>{counts.all}</span>
        <span className={ld.tileSub}>{server ? t('lc.tile.activeSub', { talking: counts.talking, ringing: counts.ringing }) : t('lc.tile.activeSubCalls')}</span>
      </li>
      <li className={ld.tile} data-testid="live-tile-monitored">
        <span className={ld.tileLabel}><Headphones aria-hidden />{t('lc.tile.monitored')}</span>
        <span className={ld.tileValue}>{server ? counts.monitored : '—'}</span>
        <span className={ld.tileSub}>{server ? t('lc.tile.monitoredSub') : t('lc.tile.monitoredNone')}</span>
      </li>
      <li className={ld.tile} data-testid="live-tile-longest">
        <span className={ld.tileLabel}><Timer aria-hidden />{t('lc.tile.longest')}</span>
        <span className={ld.tileValue}>{longest && seconds !== null ? clockText(seconds) : '—'}</span>
        <span className={ld.tileSub}>{longest ? t('lc.tile.longestSub', { operator: longest.operatorName, lead: leadNumber(longest.leadId) }) : t('lc.tile.longestNone')}</span>
      </li>
    </ul>
  );
}

/** Tinglash nega ishlamaydi (sahifa darajasida) yoki tizim qaysi telefoningizga qo'ng'iroq qiladi. */
function AccessNote({ view }: { view: LiveCallsView }) {
  const { t } = useTranslation();
  if (view.source !== 'server' || !view.monitor) {
    return <MissingNote title={t('lc.missing.title')} text={t('lc.missing.text')} testId="live-missing" />;
  }
  const { monitor } = view;
  if (!monitor.enabled) {
    const reason = monitor.reason ?? 'TELEPHONY_NOT_CONFIGURED';
    return (
      <div className={ui.warnNote} role="status" data-testid="live-off">
        <TriangleAlert aria-hidden />
        <div>
          <p>{t(`lc.off.${reason}.title`)}</p>
          <p>{t(`lc.off.${reason}.text`)}</p>
        </div>
      </div>
    );
  }
  if (!monitor.phone) return null;
  return <p className={ui.note} data-testid="live-phone"><Phone aria-hidden />{t(`lc.phone.${monitor.phone.kind}`, { value: monitor.phone.value })}</p>;
}

interface SessionPanelProps {
  session: MonitorSession;
  call: LiveCall | null;
  now: number;
  busy: boolean;
  onMode: (mode: MonitorMode) => void;
  onStop: () => void;
}

/** Siz kuzatayotgan suhbat: holat (telefoningiz jiringlayapti / tinglanmoqda / shivirlanmoqda / qo'shildingiz), rejim va to'xtatish. */
function SessionPanel({ session, call, now, busy, onMode, onStop }: SessionPanelProps) {
  const { t } = useTranslation();
  const connecting = session.state === 'CONNECTING';
  const Icon = connecting ? PhoneCall : MODE_ICONS[session.mode];
  const seconds = call ? talkSeconds(call, now) : null;
  const who = call
    ? [t('lc.session.who', { lead: leadNumber(call.leadId), operator: call.operatorName, customer: call.customerName }), call.productName].filter(Boolean).join(' · ')
    : t('lc.session.callGone');
  return (
    <section className={styles.session} data-state={session.state} data-mode={session.mode} aria-labelledby="lc-session-h" data-testid="live-session">
      <p className={styles.sessionLabel}>{t('lc.session.label')}</p>
      <div className={styles.sessionHead}>
        <div className={styles.sessionTitle}>
          <span className={styles.sessionIcon} aria-hidden><Icon /></span>
          <div>
            <h2 id="lc-session-h" role="status" data-testid="live-session-state">{connecting ? t('lc.session.CONNECTING') : t(`lc.session.${session.mode}`)}</h2>
            <p>{who}</p>
          </div>
        </div>
        {seconds !== null ? <span className={styles.sessionTalk}>{t('lc.session.talk', { time: clockText(seconds) })}</span> : null}
      </div>
      <p className={styles.sessionText}>{connecting ? t(`lc.session.text.CONNECTING.${session.mode}`) : t(`lc.session.text.${session.mode}`)}</p>
      <div className={styles.sessionControls}>
        <div className={styles.segment} role="radiogroup" aria-label={t('lc.session.modes')}>
          {MONITOR_MODES.map((mode) => {
            const ModeIcon = MODE_ICONS[mode];
            return (
              <button key={mode} type="button" role="radio" aria-checked={session.mode === mode} disabled={busy || !call} onClick={() => onMode(mode)}>
                <ModeIcon aria-hidden />
                {t(`lc.action.${mode}`)}
              </button>
            );
          })}
        </div>
        <button type="button" className={`${ui.btn} ${ui.dangerSoft}`} disabled={busy} onClick={onStop}>
          <PhoneOff aria-hidden />
          {t('lc.session.stop')}
        </button>
      </div>
    </section>
  );
}

interface LiveListProps {
  view: LiveCallsView;
  items: readonly LiveCall[];
  filter: LiveFilter;
  now: number;
  selfId: string;
  layout: 'phone' | 'desktop';
  busy: boolean;
  onFilter: (filter: LiveFilter) => void;
  onChoose: (call: LiveCall, mode: MonitorMode) => void;
}

function LiveList({ view, items, filter, now, selfId, layout, busy, onFilter, onChoose }: LiveListProps) {
  const { t } = useTranslation();
  const counts = liveCounts(items);
  const shown = items.filter((call) => matchesLiveFilter(call, filter));
  const phone = layout === 'phone';
  const count = (key: LiveFilter) => (key === 'all' ? counts.all : key === 'talking' ? counts.talking : counts.ringing);
  const empty = (
    <div className={styles.message} data-testid="live-empty">
      <span className={styles.messageIcon} aria-hidden><Radio /></span>
      <h3>{t(`lc.empty.${filter}`)}</h3>
      <p>{t(filter === 'all' ? 'lc.empty.allText' : 'lc.empty.filterText')}</p>
    </div>
  );
  const rowProps = (call: LiveCall) => ({ call, view, now, selfId, busy, onChoose });

  return (
    <section className={styles.list} data-layout={layout} aria-labelledby="lc-list-h">
      <div className={styles.listHead}>
        <h2 id="lc-list-h">{t('lc.title')}</h2>
        <span>{t(view.source === 'server' ? 'lc.list.hint' : 'lc.list.hintCalls')}</span>
      </div>
      <div className={styles.tabs} role="tablist" aria-label={t('lc.filters')}>
        {LIVE_FILTERS.map((key) => (
          <button key={key} type="button" role="tab" className={styles.tab} aria-selected={filter === key} onClick={() => onFilter(key)}>
            {t(`lc.filter.${key}`)}
            <span className={styles.count}>{count(key)}</span>
          </button>
        ))}
      </div>
      {phone ? (
        <div className={styles.mCard}>
          {shown.length ? (
            <ul className={styles.mList} aria-label={t('lc.m.list')}>
              {shown.map((call) => <LiveCard key={call.id} {...rowProps(call)} />)}
            </ul>
          ) : empty}
        </div>
      ) : (
        <div className={styles.tableScroll}>
          <table className={styles.table}>
            <caption className={styles.visuallyHidden}>{t('lc.caption')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('lc.col.operator')}</th>
                <th scope="col">{t('lc.col.lead')}</th>
                <th scope="col">{t('lc.col.state')}</th>
                <th scope="col" className={styles.end}><span className={styles.visuallyHidden}>{t('lc.col.actions')}</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.length ? shown.map((call) => <LiveRow key={call.id} {...rowProps(call)} />) : (
                <tr className={styles.messageRow}><td colSpan={4}>{empty}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      <ul className={styles.foot}>
        <li>{t('lc.foot.modes')}</li>
        <li>{t('lc.foot.audit')}</li>
      </ul>
    </section>
  );
}

interface RowProps {
  call: LiveCall;
  view: LiveCallsView;
  now: number;
  selfId: string;
  busy: boolean;
  onChoose: (call: LiveCall, mode: MonitorMode) => void;
}

const operatorHref = (call: LiveCall) => `/supervisor/operators?operator=${encodeURIComponent(call.operatorId)}`;
const leadHref = (call: LiveCall) => `/supervisor/leads/${encodeURIComponent(call.leadId)}`;
const customerLine = (call: LiveCall) => [call.customerName, call.customerPhoneMasked, call.productName].filter(Boolean).join(' · ');

function LiveRow({ call, view, now, selfId, busy, onChoose }: RowProps) {
  const { t } = useTranslation();
  const own = activeSession(view.session)?.callId === call.id;
  return (
    <tr data-testid="live-row" data-call={call.id} data-own={own || undefined}>
      <td>
        <span className={styles.who}>
          <Avatar name={call.operatorName} />
          <Link to={operatorHref(call)} className={styles.nameLink} title={t('lc.openOperator', { name: call.operatorName })}>{call.operatorName}</Link>
        </span>
      </td>
      <td data-wrap>
        <span className={styles.stack}>
          <span><Link to={leadHref(call)} className={styles.leadLink}>{leadNumber(call.leadId)}</Link></span>
          <span>{customerLine(call)}</span>
        </span>
      </td>
      <td>
        <span className={styles.stack}>
          <span><CallState call={call} now={now} inline /></span>
          <span><MonitorState call={call} view={view} selfId={selfId} /></span>
        </span>
      </td>
      <td className={styles.end}><Actions call={call} view={view} selfId={selfId} busy={busy} onChoose={onChoose} /></td>
    </tr>
  );
}

function LiveCard({ call, view, now, selfId, busy, onChoose }: RowProps) {
  const own = activeSession(view.session)?.callId === call.id;
  return (
    <li data-testid="live-row" data-call={call.id} data-own={own || undefined}>
      <div className={styles.mTop}>
        <Avatar name={call.operatorName} size={36} />
        <span className={styles.mWho}>
          <Link to={operatorHref(call)} className={styles.nameLink}>{call.operatorName}</Link>
          <span><CallState call={call} now={now} inline /></span>
        </span>
      </div>
      <span className={styles.mLine}><Link to={leadHref(call)} className={styles.leadLink}>{leadNumber(call.leadId)}</Link>{customerLine(call)}</span>
      <span className={styles.mLine}><MonitorState call={call} view={view} selfId={selfId} /></span>
      <div className={styles.mActions}><Actions call={call} view={view} selfId={selfId} busy={busy} onChoose={onChoose} /></div>
    </li>
  );
}

/** «Suhbatda · 03:05» yoki «Mijozga qo‘ng‘iroq · 14:32 dan». */
function CallState({ call, now, inline = false }: { call: LiveCall; now: number; inline?: boolean }) {
  const { t } = useTranslation();
  const talking = isTalking(call);
  const seconds = talkSeconds(call, now);
  const label = <DotLabel tone={talking ? 'success' : 'warning'}>{t(`lc.status.${call.status}`)}</DotLabel>;
  const time = talking && seconds !== null
    ? <span className={styles.clock}>{clockText(seconds)}</span>
    : <span>{t('lc.since', { time: tashkentClock(Date.parse(call.requestedAt)) })}</span>;
  if (inline) return <>{label} · {time}</>;
  return <span className={styles.stack}>{label}{time}</span>;
}

/** Kim kuzatyapti: hech kim / «Nodira K. tinglayapti» / «Siz · tinglanmoqda». Server bermasa — «—». */
function MonitorState({ call, view, selfId }: { call: LiveCall; view: LiveCallsView; selfId: string }) {
  const { t } = useTranslation();
  if (view.source !== 'server') return <span className={styles.muted}>—</span>;
  const session = activeSession(view.session);
  if (session?.callId === call.id) {
    const key = session.state === 'CONNECTING' ? 'CONNECTING' : session.mode;
    return <Badge tone="action" icon={MODE_ICONS[session.mode]} testId="live-monitor-self">{t(`lc.monitor.self.${key}`)}</Badge>;
  }
  const monitor = call.monitor;
  if (!monitor) return <span className={styles.muted}>{t('lc.monitor.none')}</span>;
  const key = monitor.state === 'CONNECTING' ? 'CONNECTING' : monitor.mode;
  const mine = monitor.supervisorId === selfId;
  return (
    <Badge tone={mine ? 'action' : monitor.mode === 'BARGE' ? 'warning' : 'info'} icon={MODE_ICONS[monitor.mode]} testId="live-monitor">
      {t(`lc.monitor.${key}`, { name: monitor.supervisorName })}
    </Badge>
  );
}

function blockText(t: Translate, block: MonitorBlock, call: LiveCall): string {
  if (block === 'busy') return t('lc.block.busy', { name: call.monitor?.supervisorName ?? '' });
  return t(`lc.block.${block}`);
}

/** Tinglash · Shivirlash · Qo'shilish. O'chiq tugma sababini `title` da aytadi (sahifa darajasidagi sabab — yuqoridagi izohda). */
function Actions({ call, view, selfId, busy, onChoose }: { call: LiveCall; view: LiveCallsView; selfId: string; busy: boolean; onChoose: RowProps['onChoose'] }) {
  const { t } = useTranslation();
  const block = monitorBlock(call, view, selfId);
  // O'zingiz kuzatayotgan suhbatda rejim — seans panelidan; qatordagi tugmalar ham ishlaydi (rejimni almashtiradi).
  const disabled = busy || (block !== null && block !== 'own');
  const reason = block && block !== 'own' ? blockText(t, block, call) : undefined;
  const session = activeSession(view.session);
  return (
    <span className={styles.actions}>
      {MONITOR_MODES.map((mode) => {
        const Icon = MODE_ICONS[mode];
        const label = t(`lc.action.${mode}`);
        const current = block === 'own' && session?.mode === mode;
        return (
          <button
            key={mode}
            type="button"
            className={styles.act}
            data-mode={mode}
            disabled={disabled || current}
            title={reason ?? label}
            aria-label={t('lc.action.aria', { action: label, lead: leadNumber(call.leadId), operator: call.operatorName })}
            aria-pressed={block === 'own' ? current : undefined}
            onClick={() => onChoose(call, mode)}
          >
            <Icon aria-hidden />
            <span className={styles.actText}>{label}</span>
          </button>
        );
      })}
    </span>
  );
}
