import { ChevronDown, ClockAlert, Coffee, PowerOff, Timer } from 'lucide-react';
import type { MouseEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  bookedUntilOf,
  isOverdueCallback,
  isOwnedCallback,
  isRedLead,
  reminderAt,
  returnsToQueueAt,
  waitingMinutes,
} from '../../../features/supervisor/lib/queueView';
import type { QueueLead, QueueOperator, QueueTab } from '../../../features/supervisor/model/supervisorTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatMinutes } from '../../../shared/lib/duration';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import { statusKey } from '../../../shared/ui/StatusBadge/statusConfig';
import { countdown, countdownTone, minutesSince } from '../model/queueFormat';
import { bookedActivity, presence, untilText } from '../model/queueText';
import styles from '../SupervisorQueuePage.module.css';

const clockOf = (value: string | null | undefined) => (value ? tashkentClock(Date.parse(value)) : '—');

interface QueueCardsProps {
  tab: QueueTab;
  rows: readonly QueueLead[];
  /** Filtrdagi jami: hammasi ko'rsatilmagan bo'lsa — «Yana N ta» va «10 / 18 ta ko'rsatildi». */
  total?: number;
  operators: ReadonlyMap<string, QueueOperator>;
  /** Operator bo'yicha bronlar soni — «bronlari 2/5». */
  bookedCount?: ReadonlyMap<string, number>;
  now: number;
  /** Bo'sh holat, xato yoki yuklanish o'rnida. */
  message?: ReactNode;
  loading?: boolean;
  isFresh?: (id: string) => boolean;
  onOpenLead: (id: string) => void;
  onMore?: () => void;
}

/**
 * Telefon (nazoratchi-navbat.mobil, .holatlar 14–15): jadval o'rnida kartalar. Navbatda — o'rin, lid, holat; mijoz ·
 * mahsulot; vaqt va kutish. Bronda — lid · mijoz va qolgan vaqt; operator va bronlari; hozir va muddat.
 * Rejalashtirilgan — vaqt · lid va holat; mijoz · mahsulot; operator · holati · sabab; navbatga qaytish yoki eslatma.
 * Karta bosilsa lid tafsiloti alohida sahifada ochiladi.
 */
export function QueueCards({ tab, rows, total, operators, bookedCount, now, message, loading, isFresh, onOpenLead, onMore }: QueueCardsProps) {
  const { t } = useTranslation();
  const open = (id: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    onOpenLead(id);
  };
  const href = (id: string) => `/supervisor/leads/${encodeURIComponent(id)}`;

  if (loading) return <div className={styles.cardList} aria-busy="true">{[0, 1, 2].map((key) => <span key={key} className={styles.cardSkeleton} />)}</div>;
  if (message) return <div className={`${styles.cardList} ${styles.cardMessage}`}>{message}</div>;

  const items = rows.map((lead) => {
    const id = leadNumber(lead.id);
    const fresh = isFresh?.(lead.id) ?? false;
    if (tab === 'queue') {
      const position = lead.queuePosition ?? 0;
      const minutes = waitingMinutes(lead, now);
      const red = isRedLead(lead, now);
      const wait = minutes ? formatMinutes(t, minutes) : t('nq.justNow');
      const kind = t(lead.status === 'CALLBACK' ? (isOwnedCallback(lead) ? 'nq.kind.scheduled' : 'nq.kind.auto') : 'nq.kind.applied');
      const label = t('nq.m.open', { position, id, name: lead.customerName, status: t(statusKey('lead', lead.status)).toLowerCase(), wait, red: red ? t('nq.m.red') : '' });
      return (
        <li key={lead.id} data-fresh={fresh || undefined} data-testid="queue-card">
          <Link to={href(lead.id)} className={styles.qCard} aria-label={label} onClick={open(lead.id)}>
            <span className={styles.qCardTop}>
              <span className={styles.qCardId}>
                <span className={styles.qPosition} data-first={position === 1 || undefined} aria-hidden>{position}</span>
                <span>{id}</span>
              </span>
              <StatusBadge family="lead" code={lead.status} />
            </span>
            <span className={styles.qCardName}>{lead.customerName} <span>· {lead.productName || '—'}</span></span>
            <span className={styles.qCardBottom}>
              <span>{kind} {clockOf(lead.status === 'CALLBACK' ? lead.callbackAt : lead.createdAt)}</span>
              {red ? <span className={styles.qCardAlert} data-tone="danger"><ClockAlert aria-hidden />{wait}</span>
                : minutes ? <span className={styles.qCardWait}>{wait}</span> : <span className={styles.qCardUntil}>{wait}</span>}
            </span>
          </Link>
        </li>
      );
    }
    const operator = lead.operatorId ? operators.get(lead.operatorId) : undefined;
    const operatorName = lead.operatorName ?? operator?.name ?? '—';
    if (tab === 'booked') {
      const until = bookedUntilOf(lead);
      const left = Number.isNaN(until) ? null : until - now;
      const tone = left === null ? null : countdownTone(left);
      const count = Math.max(operator?.activeBookings ?? 0, lead.operatorId ? bookedCount?.get(lead.operatorId) ?? 0 : 0);
      const activity = bookedActivity(t, lead, operator, now);
      const label = t('nq.m.openBooked', { id, name: lead.customerName, operator: operatorName, left: left === null ? '—' : countdown(left) });
      return (
        <li key={lead.id} data-testid="booked-card">
          <Link to={href(lead.id)} className={styles.qCard} aria-label={label} onClick={open(lead.id)}>
            <span className={styles.qCardTop}>
              <span className={styles.qCardId}>{id} · {lead.customerName}</span>
              {left === null ? null : tone ? (
                <span className={styles.qCardAlert} data-tone={tone}><Timer aria-hidden />{countdown(left)}</span>
              ) : <span className={styles.qCardWait}>{countdown(left)}</span>}
            </span>
            <span className={styles.qCardName} data-flat>
              {operatorName} {operator ? <span>· {t('nq.bookings', { count, max: operator.maxBookings })}</span> : null}
            </span>
            <span className={styles.qCardBottom} data-flat>
              <span className={styles.qCardActivity} data-muted={activity.muted || undefined}>{activity.text}</span>
              <span>{t('nq.m.deadline', { time: Number.isNaN(until) ? '—' : tashkentClock(until) })}</span>
            </span>
          </Link>
        </li>
      );
    }
    const at = Date.parse(lead.callbackAt ?? '');
    const overdue = isOverdueCallback(lead, now);
    const away = operator && operator.state !== 'ONLINE' ? operator.state : null;
    const back = tashkentClock(returnsToQueueAt(lead));
    const AwayIcon = away === 'BREAK' ? Coffee : PowerOff;
    const state = overdue ? t('nq.sched.overdue', { count: minutesSince(at, now) }) : away ? t(away === 'BREAK' ? 'nq.sched.break' : 'nq.sched.offline') : untilText(t, at, now);
    const note = overdue ? t('nq.sched.returns', { time: back }) : away ? t('nq.sched.awayText', { time: back })
      : reminderAt(lead) <= now ? t('nq.sched.reminded', { time: tashkentClock(reminderAt(lead)) }) : null;
    const outcome = lead.lastAttempt?.outcome;
    const who = [operatorName, presence(t, operator), outcome ? t(`opw.outcome.${outcome}`) : null].filter(Boolean).join(' · ');
    const label = t('nq.m.openScheduled', { time: clockOf(lead.callbackAt), id, name: lead.customerName, operator: operatorName, state });
    return (
      <li key={lead.id} data-testid="scheduled-card">
        <Link to={href(lead.id)} className={styles.qCard} aria-label={label} onClick={open(lead.id)}>
          <span className={styles.qCardTop} data-wrap>
            <span className={styles.qCardId}>
              <span><span className={styles.schedTime} data-overdue={overdue || undefined}>{clockOf(lead.callbackAt)}</span> · {id}</span>
            </span>
            {overdue ? <span className={styles.chip} data-tone="danger"><ClockAlert aria-hidden />{state}</span>
              : away ? <span className={styles.chip} data-tone="warning"><AwayIcon aria-hidden />{state}</span>
                : <span className={styles.qCardUntil}>{state}</span>}
          </span>
          <span className={styles.qCardName} data-flat>{lead.customerName} <span>· {lead.productName || '—'}</span></span>
          <span className={styles.qCardWho}>{who}</span>
          {note ? <span className={styles.qCardNote}>{note}</span> : null}
        </Link>
      </li>
    );
  });

  const shown = rows.length;
  const all = total ?? shown;
  const calls = tab === 'scheduled';
  return (
    <div className={styles.cardList}>
      <ul>{items}</ul>
      <div className={styles.cardListFoot}>
        {shown < all && onMore ? (
          <button type="button" className={styles.moreButton} onClick={onMore}>
            <ChevronDown aria-hidden />
            {t(calls ? 'nq.m.moreCalls' : 'nq.m.moreLeads', { count: all - shown })}
          </button>
        ) : null}
        <p role="status">
          {shown < all ? t(calls ? 'nq.m.shownCalls' : 'nq.m.shownLeads', { shown, total: all }) : t(calls ? 'nq.m.allCalls' : 'nq.m.allLeads', { count: shown })}
        </p>
      </div>
    </div>
  );
}
