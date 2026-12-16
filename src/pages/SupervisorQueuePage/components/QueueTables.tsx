import { ClockAlert, Coffee, PowerOff, Search, Timer } from 'lucide-react';
import type { ReactNode } from 'react';
import {
  bookedUntilOf,
  isOverdueCallback,
  isOwnedCallback,
  isRedLead,
  reminderAt,
  returnsToQueueAt,
  waitingMinutes,
} from '../../../features/supervisor/lib/queueView';
import type { QueueLead, QueueOperator } from '../../../features/supervisor/model/supervisorTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatMinutes } from '../../../shared/lib/duration';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import { countdown, countdownTone, minutesSince } from '../model/queueFormat';
import { bookedActivity, presence, untilText } from '../model/queueText';
import { LeadLink } from './LeadLink';
import styles from '../SupervisorQueuePage.module.css';

const SKELETON = [0, 1, 2];
const clockOf = (value: string | null | undefined) => (value ? tashkentClock(Date.parse(value)) : '—');

/** O'rin: 1 — «keyingi», yangi tushgan — «yangi». */
function Position({ lead, fresh }: { lead: QueueLead; fresh: boolean }) {
  const { t } = useTranslation();
  const position = lead.queuePosition ?? 0;
  if (position === 1) return <Stack top={position} sub={t('nq.pos.next')} />;
  if (fresh) return <Stack top={position} sub={t('nq.pos.fresh')} />;
  return <strong className={styles.tabular}>{position}</strong>;
}

/** Kutish vaqti: qizil ro'yxatda — qizil, soat belgisi bilan; 0 — «hozirgina». */
function Waiting({ lead, now }: { lead: QueueLead; now: number }) {
  const { t } = useTranslation();
  const minutes = waitingMinutes(lead, now);
  if (isRedLead(lead, now)) return <span className={styles.alert} data-tone="danger"><ClockAlert aria-hidden />{formatMinutes(t, minutes)}</span>;
  return minutes ? <>{formatMinutes(t, minutes)}</> : <span className={styles.muted}>{t('nq.justNow')}</span>;
}

/** Ikki qatorli katak: qalin yuqori qator va kichik kulrang izoh. */
function Stack({ top, sub, weight }: { top: ReactNode; sub?: ReactNode; weight?: 500 }) {
  return (
    <span className={styles.stack}>
      <span data-weight={weight}>{top}</span>
      {sub ? <span>{sub}</span> : null}
    </span>
  );
}

/** Mahsulot nomi katagi: uzun bo'lsa «…» bilan qisqaradi (CSS `td[data-clip]`), to'liq nom — `title` da. */
function ProductCell({ name, col }: { name: string | null | undefined; col?: 'product' }) {
  return <td data-col={col} data-clip="" title={name || undefined}>{name || '—'}</td>;
}

interface MessageProps {
  title: string;
  text: string;
  action?: ReactNode;
}

/** Jadval ichidagi xabar qatori: bo'sh navbat, filtr natijasi bo'sh. */
export function TableMessage({ title, text, action }: MessageProps) {
  return (
    <div className={styles.message} data-testid="queue-empty">
      <span className={styles.messageIcon} aria-hidden><Search /></span>
      <span className={styles.messageText}>
        <span>{title}</span>
        <span>{text}</span>
      </span>
      {action}
    </div>
  );
}

interface TableShellProps {
  caption: string;
  head: ReactNode;
  columns: number;
  loading?: boolean;
  body: ReactNode;
  message?: ReactNode;
  /** Planshet (nazoratchi-navbat.planshet): zichroq ustunlar, qator 56 px, havola 44 px teginish maydoni. */
  compact?: boolean;
}

function TableShell({ caption, head, columns, loading, body, message, compact }: TableShellProps) {
  return (
    <div className={styles.tableScroll}>
      <table className={styles.table} aria-busy={loading || undefined} data-compact={compact || undefined}>
        <caption className={styles.visuallyHidden}>{caption}</caption>
        <thead><tr>{head}</tr></thead>
        <tbody>
          {loading ? SKELETON.map((row) => (
            <tr key={row} className={styles.skeletonRow} aria-hidden>
              {Array.from({ length: columns }, (_, cell) => <td key={cell}><span className={styles.bone} style={{ width: cell === 1 ? 52 : cell === 2 ? 110 : 64 }} /></td>)}
            </tr>
          )) : message ? (
            <tr className={styles.messageRow}><td colSpan={columns}>{message}</td></tr>
          ) : body}
        </tbody>
      </table>
    </div>
  );
}

interface QueueTableProps {
  rows: readonly QueueLead[];
  operators: ReadonlyMap<string, QueueOperator>;
  now: number;
  caption: string;
  loading?: boolean;
  message?: ReactNode;
  onOpenLead: (id: string) => void;
  /** Yangi tushgan lid (TC1) — qator ko'k fonda, o'rni ostida «yangi». */
  isFresh?: (id: string) => boolean;
  /** Planshet: «Lid · mijoz» va «Holat · vaqti» birlashgan 5 ustun. */
  compact?: boolean;
}

/**
 * «Navbatda» jadvali: o'rin (1 — «keyingi»), lid, mijoz, mahsulot, holat, vaqti (rejalashtirilgan / avtomatik /
 * ariza), kutmoqda (qizil — qizil ro'yxatda), urinish, oxirgi urinish (natija · operator holati yoki vaqti).
 */
export function QueueTable({ rows, operators, now, caption, loading, message, onOpenLead, isFresh, compact }: QueueTableProps) {
  const { t } = useTranslation();
  if (compact) return <CompactQueueTable rows={rows} now={now} caption={caption} loading={loading} message={message} onOpenLead={onOpenLead} isFresh={isFresh} operators={operators} />;
  const head = (
    <>
      <th scope="col">{t('nq.col.position')}</th>
      <th scope="col">{t('nq.col.lead')}</th>
      <th scope="col">{t('nq.col.customer')}</th>
      <th scope="col" data-col="product">{t('nq.col.product')}</th>
      <th scope="col">{t('nq.col.status')}</th>
      <th scope="col" data-col="time">{t('nq.col.time')}</th>
      <th scope="col" className={styles.num}>{t('nq.col.waiting')}</th>
      <th scope="col" className={styles.num} data-col="attempts">{t('nq.col.attempts')}</th>
      <th scope="col" data-col="last">{t('nq.col.last')}</th>
    </>
  );
  const body = rows.map((lead) => {
    const owned = isOwnedCallback(lead);
    const red = isRedLead(lead, now);
    const attempt = lead.lastAttempt;
    const attemptOperator = attempt?.operatorId ? operators.get(attempt.operatorId) : undefined;
    const attemptSub = attempt
      ? owned
        ? [attempt.operatorName, presence(t, attemptOperator ?? (lead.operatorId ? operators.get(lead.operatorId) : undefined))].filter(Boolean).join(' · ')
        : `${attempt.operatorName} · ${clockOf(attempt.at)}`
      : null;
    const fresh = isFresh?.(lead.id) ?? false;
    return (
      <tr key={lead.id} data-testid="queue-row" data-red={red || undefined} data-fresh={fresh || undefined}>
        <td><Position lead={lead} fresh={fresh} /></td>
        <td><LeadLink id={lead.id} onOpen={onOpenLead} /></td>
        <td data-clip="" title={lead.customerName}><Stack top={lead.customerName} sub={lead.regionName ?? '—'} /></td>
        <ProductCell name={lead.productName} col="product" />
        <td><StatusBadge family="lead" code={lead.status} /></td>
        <td data-col="time">
          <Stack
            top={clockOf(lead.status === 'CALLBACK' ? lead.callbackAt : lead.createdAt)}
            sub={t(lead.status === 'CALLBACK' ? (owned ? 'nq.kind.scheduled' : 'nq.kind.auto') : 'nq.kind.applied')}
          />
        </td>
        <td className={styles.num}><Waiting lead={lead} now={now} /></td>
        <td className={styles.num} data-col="attempts">{lead.attemptsCount}</td>
        <td data-col="last">{attempt ? <Stack top={t(`opw.outcome.${attempt.outcome}`)} sub={attemptSub} weight={500} /> : <span className={styles.muted}>—</span>}</td>
      </tr>
    );
  });
  return <TableShell caption={caption} head={head} columns={9} loading={loading} message={message} body={body} />;
}

/** Planshet (nazoratchi-navbat.planshet): O‘rin, Lid · mijoz, Mahsulot, Holat · vaqti, Kutmoqda. */
function CompactQueueTable({ rows, now, caption, loading, message, onOpenLead, isFresh }: QueueTableProps) {
  const { t } = useTranslation();
  const head = (
    <>
      <th scope="col">{t('nq.col.position')}</th>
      <th scope="col">{t('nq.col.leadCustomer')}</th>
      <th scope="col">{t('nq.col.product')}</th>
      <th scope="col">{t('nq.col.statusTime')}</th>
      <th scope="col" className={styles.num}>{t('nq.col.waiting')}</th>
    </>
  );
  const body = rows.map((lead) => {
    const fresh = isFresh?.(lead.id) ?? false;
    const kind = t(lead.status === 'CALLBACK' ? (isOwnedCallback(lead) ? 'nq.kind.scheduled' : 'nq.kind.auto') : 'nq.kind.applied');
    return (
      <tr key={lead.id} data-testid="queue-row" data-fresh={fresh || undefined}>
        <td><Position lead={lead} fresh={fresh} /></td>
        <td><Stack top={<><LeadLink id={lead.id} onOpen={onOpenLead} /> · {lead.customerName}</>} sub={lead.regionName ?? '—'} /></td>
        <ProductCell name={lead.productName} />
        <td className={styles.statusCell}>
          <span className={styles.chipStack}>
            <StatusBadge family="lead" code={lead.status} />
            <span>{clockOf(lead.status === 'CALLBACK' ? lead.callbackAt : lead.createdAt)} · {kind}</span>
          </span>
        </td>
        <td className={styles.num}><Waiting lead={lead} now={now} /></td>
      </tr>
    );
  });
  return <TableShell caption={caption} head={head} columns={5} loading={loading} message={message} body={body} compact />;
}

interface BookedTableProps extends QueueTableProps {
  /** Operator bo'yicha bronlar soni (filtrsiz ro'yxatdan) — «bronlari 2/5». */
  bookedCount: ReadonlyMap<string, number>;
}

/** «Bronda» jadvali: lid · mijoz, mahsulot, operator (bronlari N/5), hozir, bron olindi, natija muddati, qoldi. */
export function BookedTable({ rows, operators, bookedCount, now, caption, loading, message, onOpenLead, compact }: BookedTableProps) {
  const { t } = useTranslation();
  const head = (
    <>
      <th scope="col">{t('nq.col.lead')}</th>
      <th scope="col" data-col="product">{t('nq.col.product')}</th>
      <th scope="col">{t('nq.col.operator')}</th>
      <th scope="col">{t('nq.col.now')}</th>
      <th scope="col" data-col="bookedAt">{t('nq.col.bookedAt')}</th>
      <th scope="col">{t('nq.col.deadline')}</th>
      <th scope="col" className={styles.num}>{t('nq.col.left')}</th>
    </>
  );
  const body = rows.map((lead) => {
    const operator = lead.operatorId ? operators.get(lead.operatorId) : undefined;
    const count = Math.max(operator?.activeBookings ?? 0, lead.operatorId ? bookedCount.get(lead.operatorId) ?? 0 : 0);
    const until = bookedUntilOf(lead);
    const left = Number.isNaN(until) ? null : until - now;
    const tone = left === null ? null : countdownTone(left);
    const activity = bookedActivity(t, lead, operator, now);
    const current = activity.muted ? <span className={styles.muted}>{activity.text}</span> : activity.text;
    return (
      <tr key={lead.id} data-testid="booked-row">
        <td>
          <Stack top={<><LeadLink id={lead.id} onOpen={onOpenLead} /> · {lead.customerName}</>} sub={lead.regionName ?? '—'} />
        </td>
        <ProductCell name={lead.productName} col="product" />
        <td><Stack top={lead.operatorName ?? operator?.name ?? '—'} sub={operator ? t('nq.bookings', { count, max: operator.maxBookings }) : null} /></td>
        <td>{current}</td>
        <td className={styles.tabular} data-col="bookedAt">{clockOf(lead.statusAt)}</td>
        <td className={styles.tabular}>{Number.isNaN(until) ? '—' : tashkentClock(until)}</td>
        <td className={styles.num}>
          {left === null ? '—' : tone ? (
            <span className={styles.alert} data-tone={tone}><Timer aria-hidden />{countdown(left)}</span>
          ) : countdown(left)}
        </td>
      </tr>
    );
  });
  return <TableShell caption={caption} head={head} columns={7} loading={loading} message={message} body={body} compact={compact} />;
}

/**
 * «Rejalashtirilgan» jadvali: vaqt (o'tgan — qizil), lid · mijoz, mahsulot, operator va uning holati, sabab, holat:
 * vaqti o'tdi (navbatga qaytish vaqti), operator tanaffusda/oflayn, eslatma ketdi, «N daqiqadan keyin».
 */
export function ScheduledTable({ rows, operators, now, caption, loading, message, onOpenLead, compact }: QueueTableProps) {
  const { t } = useTranslation();
  const head = (
    <>
      <th scope="col">{t('nq.col.at')}</th>
      <th scope="col">{t('nq.col.lead')}</th>
      <th scope="col" data-col="product">{t('nq.col.product')}</th>
      <th scope="col">{t('nq.col.operator')}</th>
      <th scope="col" data-col="reason">{t('nq.col.reason')}</th>
      <th scope="col">{t('nq.col.status')}</th>
    </>
  );
  const until = (at: number) => untilText(t, at, now);
  const body = rows.map((lead) => {
    const operator = lead.operatorId ? operators.get(lead.operatorId) : undefined;
    const at = Date.parse(lead.callbackAt ?? '');
    const overdue = isOverdueCallback(lead, now);
    const back = tashkentClock(returnsToQueueAt(lead));
    const away = operator && operator.state !== 'ONLINE' ? operator.state : null;
    let state: ReactNode;
    if (overdue) {
      state = (
        <span className={styles.chipStack}>
          <span className={styles.chip} data-tone="danger"><ClockAlert aria-hidden />{t('nq.sched.overdue', { count: minutesSince(at, now) })}</span>
          <span>{t('nq.sched.returns', { time: back })}</span>
        </span>
      );
    } else if (away) {
      const Icon = away === 'BREAK' ? Coffee : PowerOff;
      state = (
        <span className={styles.chipStack}>
          <span className={styles.chip} data-tone="warning"><Icon aria-hidden />{t(away === 'BREAK' ? 'nq.sched.break' : 'nq.sched.offline')}</span>
          <span>{t('nq.sched.awayText', { time: back })}</span>
        </span>
      );
    } else if (reminderAt(lead) <= now) {
      state = <Stack top={until(at)} sub={t('nq.sched.reminded', { time: tashkentClock(reminderAt(lead)) })} weight={500} />;
    } else {
      state = <span className={styles.muted}>{until(at)}</span>;
    }
    const outcome = lead.lastAttempt?.outcome;
    return (
      <tr key={lead.id} data-testid="scheduled-row">
        <td><span className={styles.schedTime} data-overdue={overdue || undefined}>{clockOf(lead.callbackAt)}</span></td>
        <td><LeadLink id={lead.id} onOpen={onOpenLead} /> <strong>· {lead.customerName}</strong></td>
        <ProductCell name={lead.productName} col="product" />
        <td><Stack top={lead.operatorName ?? operator?.name ?? '—'} sub={presence(t, operator)} /></td>
        <td data-col="reason">{outcome ? t(`opw.outcome.${outcome}`) : <span className={styles.muted}>—</span>}</td>
        <td>{state}</td>
      </tr>
    );
  });
  return <TableShell caption={caption} head={head} columns={6} loading={loading} message={message} body={body} compact={compact} />;
}
