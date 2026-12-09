import { Dropdown } from 'antd';
import { ArrowRightLeft, ClockAlert, Ellipsis, ExternalLink, Lock, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAdminLeadQuery, useCallRecordingQuery } from '../../../features/adminLeads/api/adminLeadsQueries';
import type { AdminLeadAttempt, AdminLeadCard } from '../../../features/adminLeads/model/adminLeadTypes';
import {
  bookedUntilOf,
  isOverdueCallback,
  isOwnedCallback,
  isRedLead,
  isRedNew,
  reminderAt,
  returnsToQueueAt,
  waitingMinutes,
} from '../../../features/supervisor/lib/queueView';
import { RED_WAIT_MINUTES, type QueueLead, type QueueOperator } from '../../../features/supervisor/model/supervisorTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { tashkentClock, tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { AudioPlayer } from '../../../shared/ui/AudioPlayer/AudioPlayer';
import { formatAudioTime } from '../../../shared/ui/AudioPlayer/audioTime';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import { statusKey } from '../../../shared/ui/StatusBadge/statusConfig';
import rowMenu from '../../../shared/ui/RowMenu/RowMenu.module.css';
import { countdown, countdownTone } from '../model/queueFormat';
import styles from './LeadDetail.module.css';

const MINUTE = 60_000;
type Translate = ReturnType<typeof useTranslation>['t'];
const clock = (value: string | number | null | undefined) => {
  const time = typeof value === 'number' ? value : value ? Date.parse(value) : Number.NaN;
  return Number.isNaN(time) ? '—' : tashkentClock(time);
};

export interface LeadDetailProps {
  id: string;
  /** Navbat ro'yxatidagi lid (navbatdan chiqqan bo'lsa — null, ma'lumot lid kartasidan). */
  lead: QueueLead | null;
  queueSize: number;
  operators: ReadonlyMap<string, QueueOperator>;
  now: number;
  onClose: () => void;
  onTransfer: (lead: QueueLead) => void;
  /** Telefon: alohida sahifa — sarlavhada «✕» yo'q (yuqorida «‹ Navbat»). */
  page?: boolean;
}

/**
 * Lid tafsiloti (nazoratchi-navbat, o'ng panel 480; telefonda alohida sahifa): holat va qizil ro'yxat belgisi, «Nega
 * kutyapti / Nega navbatda» (kutish, o'rni, urinish va izoh), urinishlar yozuvi bilan, lid ma'lumoti (telefon
 * yashirin), lid tarixi, pastda «Lid kartasi» va «Operatorga o‘tkazish» (M2).
 */
export function LeadDetail({ id, lead, queueSize, operators, now, onClose, onTransfer, page = false }: LeadDetailProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const cardQuery = useAdminLeadQuery(id);
  const card = cardQuery.data ?? null;
  const [menuOpen, setMenuOpen] = useState(false);
  const label = leadNumber(id);
  const name = lead?.customerName ?? card?.customerName ?? '';
  const title = name ? `${label} · ${name}` : label;
  const status = lead?.status ?? card?.status ?? null;
  const red = lead ? isRedLead(lead, now) : false;
  const overdue = lead ? isOverdueCallback(lead, now) : false;
  const cardHref = `/supervisor/leads/${encodeURIComponent(id)}`;
  const transferable = lead !== null;

  const why = lead ? whyParts(t, lead, queueSize, operators, now) : null;
  const badges = (
    <div className={styles.badges}>
      {status ? <StatusBadge family="lead" code={status} /> : null}
      {overdue ? <span className={styles.chip} data-tone="danger"><ClockAlert aria-hidden />{t('nq.d.overdue')}</span>
        : red ? <span className={styles.chip} data-tone="danger"><ClockAlert aria-hidden />{t('nq.d.red')}</span> : null}
    </div>
  );
  const sub = <p className={styles.sub}>{lead ? subLine(t, lead) : t('nq.d.subGone', { product: card?.product?.name ?? '—' })}</p>;
  const rest = (
    <>
      {card?.attemptLog?.length ? <AttemptsSection id={id} attempts={card.attemptLog} /> : null}
      <LeadSection lead={lead} card={card} />
      {card ? <HistorySection lead={lead} card={card} operators={operators} now={now} last /> : cardQuery.isError ? (
        <Section title={t('nq.d.historyTitle')} last><p className={styles.muted}>{t('nq.d.historyFailed')}</p></Section>
      ) : (
        <Section title={t('nq.d.historyTitle')} last><span className={styles.bone} /><span className={styles.bone} /></Section>
      )}
    </>
  );
  const transferButton = (
    <button type="button" className={styles.primary} aria-haspopup="dialog" disabled={!transferable} onClick={() => lead && onTransfer(lead)}>
      <ArrowRightLeft aria-hidden />
      {t('nq.d.transfer')}
    </button>
  );

  // Telefon (nazoratchi-navbat.holatlar 18–19): ichki sahifa — kartalar ketma-ket, amallar pastki panelda.
  if (page) {
    return (
      <div className={styles.panel} data-page data-testid="lead-detail">
        <section className={styles.headCard} aria-labelledby="nq-detail-title">
          {badges}
          <h2 id="nq-detail-title">{title}</h2>
          {sub}
          {why ? <div className={styles.tiles}>{why.tiles}</div> : null}
        </section>
        {why ? <Section title={why.title}><p className={styles.text}>{why.text}</p></Section> : (
          <Section title={t('nq.d.whyQueue')}><p className={styles.text}>{t('nq.d.textGone')}</p></Section>
        )}
        {rest}
        <p className={styles.m2Note}>
          <span className={styles.m2}>{t('nq.d.m2')}</span>
          <span>{t('nq.d.m2Note')}</span>
        </p>
        <div className={styles.foot}>
          <Link to={cardHref} className={styles.secondary}>{t('nq.d.card')}</Link>
          {transferButton}
        </div>
      </div>
    );
  }

  return (
    <div className={styles.panel} data-testid="lead-detail">
      <div className={styles.head}>
        <div className={styles.headText}>
          <h2 id="nq-detail-title">{title}</h2>
          {badges}
          {sub}
        </div>
        <Dropdown
          trigger={['click']}
          placement="bottomRight"
          rootClassName={rowMenu.root}
          open={menuOpen}
          onOpenChange={setMenuOpen}
          menu={{
            items: [
              { key: 'card', icon: <ExternalLink aria-hidden />, label: t('nq.d.card') },
              { key: 'transfer', icon: <ArrowRightLeft aria-hidden />, label: t('nq.d.transfer'), disabled: !transferable },
            ],
            onClick: ({ key }) => {
              setMenuOpen(false);
              if (key === 'card') void navigate(cardHref);
              if (key === 'transfer' && lead) window.setTimeout(() => onTransfer(lead));
            },
          }}
        >
          <button type="button" className={styles.iconButton} aria-label={t('nq.d.actions', { name: title })} title={t('nq.d.actions', { name: title })} aria-expanded={menuOpen}>
            <Ellipsis aria-hidden />
          </button>
        </Dropdown>
        <button type="button" className={styles.iconButton} aria-label={t('nq.d.close')} title={t('nq.d.close')} onClick={onClose}>
          <X aria-hidden />
        </button>
      </div>

      <div className={styles.body}>
        {why ? (
          <Section title={why.title}>
            <div className={styles.tiles}>{why.tiles}</div>
            <p className={styles.note}>{why.text}</p>
          </Section>
        ) : (
          <Section title={t('nq.d.whyQueue')}><p className={styles.note}>{t('nq.d.textGone')}</p></Section>
        )}
        {rest}
      </div>

      <div className={styles.foot}>
        <Link to={cardHref} className={styles.secondary}><ExternalLink aria-hidden />{t('nq.d.card')}</Link>
        <span className={styles.m2Group}>
          <span className={styles.m2} title={t('nq.d.m2Hint')}>{t('nq.d.m2')}</span>
          {transferButton}
        </span>
      </div>
    </div>
  );
}

/** Sarlavha ostidagi qator: «Oshxona tarozisi · ariza 13:58 · navbatda 14-o‘rin». */
function subLine(t: Translate, lead: QueueLead): string {
  const product = lead.productName || '—';
  const position = lead.queuePosition;
  if (lead.status === 'BOOKED') return t('nq.d.subBooked', { product, time: clock(lead.statusAt), operator: lead.operatorName ?? '—' });
  if (position === null) return t('nq.d.subPlanned', { product, time: clock(lead.callbackAt), operator: lead.operatorName ?? '—' });
  if (lead.status === 'CALLBACK') return t(isOwnedCallback(lead) ? 'nq.d.subScheduled' : 'nq.d.subAuto', { product, time: clock(lead.callbackAt), position });
  return t('nq.d.subApplied', { product, time: clock(lead.createdAt), position });
}

function Section({ title, children, last }: { title: string; children: ReactNode; last?: boolean }) {
  return (
    <section className={styles.section} data-last={last || undefined}>
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function Tile({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'danger' | 'warning' | null }) {
  return (
    <div className={styles.tile}>
      <span>{label}</span>
      <span data-tone={tone ?? undefined}>{value}</span>
      {sub ? <span>{sub}</span> : null}
    </div>
  );
}

/** Lid egasi holati izohda: «Feruza Y. 14:15 dan tanaffusda». */
function ownerText(t: Translate, lead: QueueLead, operator: QueueOperator | undefined): string {
  const name = lead.operatorName ?? operator?.name ?? '—';
  if (operator?.state === 'BREAK') return operator.since ? t('nq.d.ownerBreakSince', { operator: name, time: clock(operator.since) }) : t('nq.d.ownerBreak', { operator: name });
  if (operator?.state === 'OFFLINE') return t('nq.d.ownerOffline', { operator: name });
  return t('nq.d.ownerOnline', { operator: name });
}

interface WhyParts {
  title: string;
  tiles: ReactNode;
  text: string;
}

/**
 * «Nega kutyapti / Nega navbatda / Bron / Rejalashtirilgan qo'ng'iroq»: uchta ko'rsatkich va qoidaga asoslangan izoh.
 * Panelda — bitta bo'lim; telefon sahifasida ko'rsatkichlar sarlavha kartasida, izoh alohida kartada.
 */
function whyParts(t: Translate, lead: QueueLead, queueSize: number, operators: ReadonlyMap<string, QueueOperator>, now: number): WhyParts {
  const operator = lead.operatorId ? operators.get(lead.operatorId) : undefined;
  const id = leadNumber(lead.id);
  const position = lead.queuePosition;
  const attempts = lead.status === 'NEW' && !lead.attemptsCount
    ? <Tile label={t('nq.d.attempts')} value={0} sub={t('nq.d.noCalls')} />
    : <Tile label={t('nq.d.attempts')} value={t('nq.d.attemptsOf', { count: lead.attemptsCount })} sub={t('nq.d.attemptsRule')} />;

  if (lead.status === 'BOOKED') {
    const until = bookedUntilOf(lead);
    const left = Number.isNaN(until) ? null : until - now;
    return {
      title: t('nq.d.booking'),
      tiles: (
        <>
          <Tile label={t('nq.d.left')} value={left === null ? '—' : countdown(left)} sub={Number.isNaN(until) ? null : t('nq.d.leftUntil', { time: tashkentClock(until) })} tone={left === null ? null : countdownTone(left)} />
          <Tile label={t('nq.d.bookedAt')} value={clock(lead.statusAt)} sub={lead.operatorName} />
          {attempts}
        </>
      ),
      text: t('nq.d.textBooked', { operator: lead.operatorName ?? '—', time: clock(lead.statusAt), until: clock(until) }),
    };
  }

  if (position === null) {
    const at = Date.parse(lead.callbackAt ?? '');
    return {
      title: t('nq.d.planned'),
      tiles: (
        <>
          <Tile label={t('nq.d.callAt')} value={clock(at)} tone={at <= now ? 'danger' : null} />
          <Tile label={t('nq.d.operator')} value={lead.operatorName ?? '—'} sub={operator ? t(`staff.block.state.${operator.state}`) : null} />
          {attempts}
        </>
      ),
      text: t('nq.d.textPlanned', { time: clock(at), operator: lead.operatorName ?? '—', reminder: clock(reminderAt(lead)), back: clock(returnsToQueueAt(lead)) }),
    };
  }

  const minutes = waitingMinutes(lead, now);
  const red = isRedLead(lead, now);
  const positionSub = position === 1 ? t('nq.d.next') : position === queueSize ? t('nq.d.last') : null;
  const tail = position === 1 ? t('nq.d.tailFirst') : t('nq.d.tailPosition', { position });
  let since: string;
  let text: string;
  if (lead.status === 'NEW') {
    since = t('nq.d.sinceApplied', { time: clock(lead.createdAt) });
    text = position === 1 ? t('nq.d.textNewFirst', { id }) : t('nq.d.textNew', { id, count: position - 1 });
  } else if (isOwnedCallback(lead)) {
    since = t('nq.d.sinceScheduled', { time: clock(lead.callbackAt) });
    text = t('nq.d.textOverdue', { time: clock(lead.callbackAt), owner: ownerText(t, lead, operator), back: clock(returnsToQueueAt(lead)), tail });
  } else {
    since = t('nq.d.sinceAuto', { time: clock(lead.callbackAt) });
    const outcome = lead.lastAttempt ? t(`opw.outcome.${lead.lastAttempt.outcome}`) : '—';
    text = t('nq.d.textAuto', { outcome, time: clock(lead.callbackAt), tail });
  }
  return {
    title: t(lead.status === 'NEW' ? 'nq.d.whyWaiting' : 'nq.d.whyQueue'),
    tiles: (
      <>
        <Tile label={t('nq.d.waiting')} value={minutes ? t('nq.minutes', { count: minutes }) : t('nq.justNow')} sub={since} tone={red ? 'danger' : null} />
        <Tile label={t('nq.d.position')} value={t('nq.d.positionValue', { position, total: queueSize })} sub={positionSub} />
        {attempts}
      </>
    ),
    text,
  };
}

/** Urinishlar: «1-urinish · 10:51 · Feruza Y.», natija belgisi, izoh va suhbat davomiyligi, yozuv (bosilganda ochiladi). */
function AttemptsSection({ id, attempts }: { id: string; attempts: readonly AdminLeadAttempt[] }) {
  const { t } = useTranslation();
  const shown = attempts.filter((attempt) => attempt.outcome !== 'IN_CALL');
  if (!shown.length) return null;
  return (
    <Section title={t('nq.d.attemptsTitle')}>
      {shown.map((attempt, index) => {
        const number = index + 1;
        const outcome = t(`opw.outcome.${attempt.outcome as Exclude<AdminLeadAttempt['outcome'], 'IN_CALL'>}`);
        const parts = [outcome, attempt.comment ? `«${attempt.comment}»` : null, attempt.durationSeconds ? t('nq.d.talk', { time: formatAudioTime(attempt.durationSeconds) }) : null].filter(Boolean);
        return (
          <div key={`${attempt.at}-${number}`} className={styles.attempt}>
            <div className={styles.attemptHead}>
              <span>{t('nq.d.attemptHead', { number, time: clock(attempt.at), operator: attempt.operatorName })}</span>
              <AttemptBadge outcome={attempt.outcome} />
            </div>
            <span className={styles.attemptText}>{parts.join(' · ')}</span>
            {attempt.callId && attempt.recording === 'READY' ? (
              <LazyRecording callId={attempt.callId} name={t('nq.d.recording', { id: leadNumber(id), number })} seconds={attempt.durationSeconds} />
            ) : attempt.callId && attempt.recording === 'NONE' && attempt.durationSeconds ? (
              <span className={styles.muted}>{t('nq.d.recordingMissing')}</span>
            ) : null}
          </div>
        );
      })}
    </Section>
  );
}

/** Natija → lid holati belgisi (urinishdan keyin lid qaysi holatga o'tdi). */
function AttemptBadge({ outcome }: { outcome: AdminLeadAttempt['outcome'] }) {
  const status = outcome === 'CONFIRMED' ? 'CONFIRMED' : outcome === 'REJECTED' ? 'REJECTED' : outcome === 'INVALID' ? 'INVALID' : outcome === 'DUPLICATE' ? 'MERGED' : outcome === 'IN_CALL' ? 'BOOKED' : 'CALLBACK';
  return <StatusBadge family="lead" code={status} />;
}

/**
 * Yozuv: avval ixcham «▶ ── 00:47» ko'rinishi; bosilganda havola so'raladi (TEL-7: tinglash audit jurnaliga yoziladi —
 * panel ochilishi emas, faqat tinglash).
 */
function LazyRecording({ callId, name, seconds }: { callId: string; name: string; seconds: number | null }) {
  const { t } = useTranslation();
  const [requested, setRequested] = useState(false);
  const recording = useCallRecordingQuery(requested ? callId : null);
  if (requested && recording.data) return <AudioPlayer src={recording.data} title={name} compact />;
  if (requested && recording.isError) return <span className={styles.muted}>{t('nq.d.recordingFailed')}</span>;
  return (
    <div className={styles.lazyPlayer} role="group" aria-label={name}>
      <button type="button" aria-label={t('nq.d.play', { name })} onClick={() => setRequested(true)} disabled={requested}>
        <svg viewBox="0 0 24 24" aria-hidden><path d="M8 5v14l11-7z" fill="currentColor" /></svg>
      </button>
      <span className={styles.lazyTrack} aria-hidden />
      <span className={styles.lazyTime}>{seconds ? formatAudioTime(seconds) : '—'}</span>
    </div>
  );
}

/** Lid: mijoz, telefon (nazoratchiga yashirin), viloyat, mahsulot, ariza vaqti va manbasi. */
function LeadSection({ lead, card }: { lead: QueueLead | null; card: AdminLeadCard | null }) {
  const { t } = useTranslation();
  const fresh = (lead?.status ?? card?.status) === 'NEW';
  const createdAt = lead?.createdAt ?? card?.createdAt ?? null;
  const source = card?.source ?? null;
  const rows: Array<[string, ReactNode, ReactNode?]> = [
    [t('nq.d.customer'), lead?.customerName ?? card?.customerName ?? '—', t('nq.d.fromForm')],
    [t('nq.d.phone'), <span className={styles.hidden}><Lock aria-hidden />{t('nq.d.phoneHidden')}</span>],
    [t('nq.d.region'), lead?.regionName ?? card?.address?.regionName ?? '—', fresh ? t('nq.d.fromForm') : null],
    [t('nq.d.product'), lead?.productName || card?.product?.name || '—'],
    [t('nq.d.applied'), createdAt ? tashkentDateTime(createdAt) : '—', fresh && source && ['LANDING', 'SITE', 'API'].includes(source) ? t(`nq.d.source.${source}`) : null],
  ];
  return (
    <Section title={t('nq.d.leadTitle')}>
      <dl className={styles.facts}>
        {rows.map(([term, value, sub]) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{value}{sub ? <small>{sub}</small> : null}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

interface HistoryItem {
  at: number;
  title: string;
  sub?: string | null;
  badge?: ReactNode;
}

/**
 * Lid tarixi: backend tarixi (keldi, urinishlar) va navbat qoidalaridan kelib chiqadigan voqealar — qizil ro'yxatga
 * tushdi (10 daqiqa), qo'ng'iroq vaqti keldi, 15 daqiqadan keyin navbatga qaytdi.
 */
function HistorySection({ lead, card, operators, now, last }: { lead: QueueLead | null; card: AdminLeadCard; operators: ReadonlyMap<string, QueueOperator>; now: number; last?: boolean }) {
  const { t } = useTranslation();
  const redBadge = <span className={styles.chip} data-tone="danger"><ClockAlert aria-hidden />{t('nq.d.redBadge')}</span>;
  const attempts = (card.attemptLog ?? []).filter((attempt) => attempt.outcome !== 'IN_CALL');
  const items: HistoryItem[] = [];
  let attemptIndex = 0;
  const entries = card.history ?? [];
  entries.forEach((entry, index) => {
    const at = Date.parse(entry.at);
    if (entry.fromStatus === null || entry.fromStatus === undefined) {
      items.push({ at, title: t('nq.d.h.created'), sub: t('nq.d.h.createdSub'), badge: <StatusBadge family="lead" code="NEW" /> });
    } else if (entry.toStatus === 'BOOKED') {
      // Bron qadami alohida ko'rsatilmaydi — faqat lid hozir bronda bo'lsa (oxirgi yozuv).
      if (index === entries.length - 1) items.push({ at, title: t('nq.d.h.booked'), sub: entry.actor, badge: <StatusBadge family="lead" code="BOOKED" /> });
    } else if (entry.fromStatus === 'BOOKED') {
      const attempt = attempts[attemptIndex];
      attemptIndex += 1;
      const outcome = attempt ? t(`opw.outcome.${attempt.outcome as Exclude<AdminLeadAttempt['outcome'], 'IN_CALL'>}`) : t(statusKey('lead', entry.toStatus));
      const planned = entry.toStatus === 'CALLBACK' && attempt && (attempt.outcome === 'CALL_LATER' || attempt.outcome === 'THINKING') && card.nextAttemptAt;
      items.push({
        at,
        title: t('nq.d.h.attempt', { number: attemptIndex, outcome }),
        sub: planned ? t('nq.d.h.attemptAt', { operator: entry.actor, time: clock(card.nextAttemptAt) }) : [entry.actor, entry.note].filter(Boolean).join(' · '),
        badge: <StatusBadge family="lead" code={entry.toStatus} />,
      });
    } else {
      items.push({ at, title: t('nq.d.h.status'), sub: [entry.actor, entry.note].filter(Boolean).join(' · '), badge: <StatusBadge family="lead" code={entry.toStatus} /> });
    }
  });

  if (lead && isRedNew(lead, now)) {
    items.push({ at: Date.parse(lead.createdAt) + RED_WAIT_MINUTES * MINUTE, title: t('nq.d.h.red'), sub: t('nq.d.h.redSub'), badge: redBadge });
  }
  if (lead && isOwnedCallback(lead) && isOverdueCallback(lead, now)) {
    const operator = lead.operatorId ? operators.get(lead.operatorId) : undefined;
    const name = lead.operatorName ?? operator?.name ?? '—';
    const due = operator?.state === 'BREAK' ? 'nq.d.h.dueBreak' : operator?.state === 'OFFLINE' ? 'nq.d.h.dueOffline' : 'nq.d.h.dueOnline';
    items.push({ at: Date.parse(lead.callbackAt ?? ''), title: t('nq.d.h.due'), sub: t(due, { operator: name }) });
    if (lead.queuePosition !== null) items.push({ at: returnsToQueueAt(lead), title: t('nq.d.h.returned'), sub: t('nq.d.h.returnedSub'), badge: redBadge });
  }
  items.sort((a, b) => a.at - b.at);

  return (
    <Section title={t('nq.d.historyTitle')} last={last}>
      <ol className={styles.timeline}>
        {items.map((item, index) => (
          <li key={`${item.at}-${index}`}>
            <span className={styles.timelineTime}>{clock(item.at)}</span>
            <span className={styles.timelineDot} aria-hidden><span /></span>
            {index < items.length - 1 ? <span className={styles.timelineLine} aria-hidden /> : null}
            <span className={styles.timelineBody}>
              <span>{item.title}</span>
              {item.sub ? <span className={styles.timelineSub}>{item.sub}</span> : null}
              {item.badge ? <span>{item.badge}</span> : null}
            </span>
          </li>
        ))}
      </ol>
    </Section>
  );
}
