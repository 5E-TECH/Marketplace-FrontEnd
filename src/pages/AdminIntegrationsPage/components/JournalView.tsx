import { App, Drawer } from 'antd';
import { Ban, Braces, Calendar, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, CircleX, Clock3, CreditCard, Download, Inbox, MessageSquare, PlugZap, RotateCcw, Search, Send, Share2, TriangleAlert, X } from 'lucide-react';
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  useCardPayoutsQuery,
  useChannelsQuery,
  useDeliveriesQuery,
  useDeliveryPages,
  useDeliveryQuery,
  useDlqQuery,
  useExportDeliveriesMutation,
  useRetryDeliveryMutation,
  useRetryDlqMutation,
} from '../../../features/adminIntegrations/api/integrationQueries';
import { PAGE_SIZE } from '../../../features/adminIntegrations/lib/integrationView';
import type { ChannelKey, DeliveryChannel, DeliveryStatus, DlqMessage, IntegrationChannel, IntegrationDelivery } from '../../../features/adminIntegrations/model/integrationTypes';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortTime } from '../../../shared/lib/dayTime';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { addDays, tashkentDate, tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import { useDebouncedValue } from '../../../shared/lib/useDebouncedValue';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { CheckBox } from '../../../shared/ui/CheckBox/CheckBox';
import { Dialog, DialogCancel, DialogHint, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { PillSelect, type PillOption } from '../../../shared/ui/PillSelect/PillSelect';
import styles from '../AdminIntegrationsPage.module.css';
import { channelLabel, deliverySubject, deliverySubtitle, deliveryTitle, eventLabel, money } from './labels';
import { CardHead, EmptyBlock, RowsSkeleton, type T } from './parts';

export interface JournalFilters {
  status: DeliveryStatus | '';
  channel: DeliveryChannel | '';
  event: string;
  period: 'today' | 'week' | 'month';
  q: string;
  page: number;
}

const placement = (phone: boolean) => (phone ? 'top' : 'bottomRight');
const subject = deliverySubject;

function periodRange(period: JournalFilters['period'], now: number): { from: string; to: string } {
  const today = tashkentDate(now);
  return { from: addDays(today, period === 'today' ? 0 : period === 'week' ? -6 : -29), to: today };
}

/** «08.01–14.01.2027» */
const rangeText = (from: string, to: string) => (from === to ? tashkentDay(`${to}T12:00:00+05:00`) : `${tashkentDay(`${from}T12:00:00+05:00`).slice(0, 5)}–${tashkentDay(`${to}T12:00:00+05:00`)}`);

function DeliveryState({ row, t, now }: { row: IntegrationDelivery; t: T; now: number }) {
  if (row.status === 'PENDING') {
    return (
      <span className={styles.stack}>
        <Badge tone="warning" icon={Clock3} testId="delivery-state">{t('itg.dstate.PENDING')}</Badge>
        {row.nextAttemptAt ? <span className={styles.cellSub}>{t('itg.dstate.next', { time: shortTime(row.nextAttemptAt, now) })}</span> : null}
      </span>
    );
  }
  if (row.status === 'FAILED') {
    return (
      <span className={styles.stack}>
        <Badge tone="danger" icon={CircleX} testId="delivery-state">{t('itg.dstate.FAILED')}</Badge>
        <span className={styles.cellSub}>{row.maxAttempts > 1 && row.attempts >= row.maxAttempts ? t('itg.dstate.exhausted', { count: row.attempts }) : t('itg.dstate.noRetry', { error: row.error ?? '—' })}</span>
      </span>
    );
  }
  if (row.status === 'SKIPPED') return <Badge tone="muted" icon={Ban} testId="delivery-state">{t('itg.dstate.SKIPPED')}</Badge>;
  return <Badge tone="success" icon={CircleCheck} testId="delivery-state">{t('itg.dstate.SENT')}</Badge>;
}

const answerText = (row: IntegrationDelivery) => (row.responseCode !== null ? String(row.responseCode) : row.error ?? '—');
const attemptsText = (row: IntegrationDelivery) => (row.maxAttempts > 1 ? `${row.attempts} / ${row.maxAttempts}` : String(row.attempts));

function SubjectCell({ row, t }: { row: IntegrationDelivery; t: T }) {
  const id = subject(row);
  const link = row.leadId ? `/admin/leads/${encodeURIComponent(row.leadId)}` : row.orderId ? `/admin/orders/${encodeURIComponent(row.orderId)}` : null;
  return (
    <span className={styles.stack}>
      {id && link ? <Link to={link} className={styles.orderLink}>{leadNumber(id)}</Link> : <span className={styles.cellMain}>—</span>}
      <span className={styles.cellSub}>{row.channel === 'SMS' ? t('itg.dl.order') : row.streamCode ? t('itg.dl.page', { code: row.streamCode }) : '—'}</span>
    </span>
  );
}

function recipientOf(row: IntegrationDelivery, t: T) {
  if (row.channel === 'SMS') return { main: t('itg.dl.customer'), sub: t('itg.dl.customerPhone') };
  return { main: row.sellerName ?? '—', sub: row.channel === 'CAPI' ? t('itg.dl.metaPixel') : t('itg.dl.tracker') };
}

// ── Kanal kartalari ──

const CHANNEL_ICON: Record<ChannelKey, typeof Send> = { POSTBACK: Share2, CAPI: Send, SMS: MessageSquare, CARD_PAYOUT: CreditCard, DLQ: Inbox };
const STATE_TONE: Record<IntegrationChannel['state'], 'success' | 'warning' | 'danger' | 'neutral'> = { OK: 'success', RETRYING: 'warning', ERROR: 'danger', NOT_CONNECTED: 'neutral', EMPTY: 'success', HAS_MESSAGES: 'danger' };

function ChannelCard({ channel, t, now }: { channel: IntegrationChannel; t: T; now: number }) {
  const Icon = CHANNEL_ICON[channel.key];
  const tone = STATE_TONE[channel.state];
  const lines: ReactNode[] = [];
  const order = (id: string | null) => (id ? <Link to={`/admin/leads/${encodeURIComponent(id)}`} className={styles.orderLink}>{leadNumber(id)}</Link> : null);
  if (channel.key === 'DLQ') {
    lines.push(<span key="m" className={styles.kpiSub}>{channel.messages ? t('itg.ch.dlqFailed') : t('itg.ch.dlqEmpty')}</span>);
    if (channel.oldestAt) lines.push(<span key="o" className={styles.kpiSub}>{t('itg.ch.dlqOldest', { time: shortTime(channel.oldestAt, now), consumer: channel.oldestConsumer ?? '—' })}</span>);
  } else if (channel.key === 'CARD_PAYOUT') {
    lines.push(<span key="c" className={styles.kpiSub}>{channel.state === 'ERROR' ? t('itg.ch.cardFailed', { count: channel.failed7d }) : t('itg.ch.cardOff')}</span>);
  } else {
    if (channel.state === 'RETRYING') lines.push(<span key="q" className={styles.kpiSub}>{t('itg.ch.queued', { count: channel.queued, owner: channel.queuedOwner ?? '—' })}</span>);
    if (channel.state === 'ERROR' && channel.error) lines.push(<span key="e" className={styles.kpiSub}>{order(channel.errorOrderId)} · {channel.error}</span>);
    if (channel.last && channel.state !== 'RETRYING') {
      lines.push(
        <span key="l" className={styles.kpiSub}>
          {channel.state === 'ERROR' ? t('itg.ch.lastOk', { time: shortTime(channel.last.at, now) }) : t('itg.ch.last', { time: shortTime(channel.last.at, now) })}
          {channel.last.event ? ` · ${eventLabel(t, channel.last.event)}` : ''}
          {channel.last.orderId ? <> · {order(channel.last.orderId)}</> : null}
        </span>,
      );
    }
    if (channel.key !== 'SMS') {
      lines.push(<span key="f" className={styles.kpiSub}>{channel.key === 'POSTBACK' ? t('itg.ch.failedPostback', { count: channel.failed7d }) : t('itg.ch.failed', { count: channel.failed7d })}{channel.failedOrderId ? <> · {order(channel.failedOrderId)}</> : null}</span>);
    }
  }
  const stateKey = channel.key === 'DLQ' && channel.state === 'HAS_MESSAGES' ? t('itg.ch.messages', { count: channel.messages }) : t(`itg.chstate.${channel.state}` as TranslationKey);
  return (
    <article className={styles.channel} data-tone={tone === 'danger' ? 'danger' : tone === 'warning' ? 'warning' : undefined} data-testid={`channel-${channel.key}`}>
      <span className={styles.kpiHead}><span className={styles.kpiIcon} data-tone={tone === 'danger' || tone === 'warning' ? tone : undefined} aria-hidden><Icon /></span><span className={styles.kpiLabel}>{t(`itg.channel.${channel.key}` as TranslationKey)}</span></span>
      <span className={styles.channelState}><span className={styles.dot} data-tone={tone} aria-hidden />{stateKey}</span>
      {lines}
    </article>
  );
}

// ── So'rov va javob (oyna va telefon sahifasi) ──

const ATTEMPT_STATE: Record<string, TranslationKey> = { WAITING: 'itg.try.waiting', PLANNED: 'itg.try.planned' };

export function DeliveryDetailBody({ row, now }: { row: IntegrationDelivery; now: number }) {
  const { t } = useTranslation();
  const log = row.attemptLog ?? [];
  const answered = log.filter((item) => item.state === 'DONE' || item.state === 'FAILED').reverse();
  const id = subject(row);
  return (
    <>
      <dl className={styles.facts}>
        <dt>{t('itg.dl.channel')}</dt>
        <dd>{row.channel === 'POSTBACK' ? t('itg.dl.channelHmac') : channelLabel(t, row.channel)}</dd>
        <dt>{t('itg.dl.event')}</dt>
        <dd>{eventLabel(t, row.event)}{id ? ` · ${leadNumber(id)}` : ''}</dd>
        {row.streamCode ? <><dt>{t('itg.dl.pageLabel')}</dt><dd>{row.streamCode}{row.sellerName ? ` · ${row.sellerName}` : ''}</dd></> : null}
        <dt>{t('itg.dl.state')}</dt>
        <dd>{t(`itg.dstate.${row.status}` as TranslationKey)} · {attemptsText(row)}{row.nextAttemptAt ? ` · ${t('itg.dl.nextShort', { time: shortTime(row.nextAttemptAt, now) })}` : ''}</dd>
      </dl>
      {log.length ? (
        <div className={styles.stack}>
          <p className={styles.sectionLabel}>{t('itg.dl.attempts')}</p>
          <ol className={styles.attempts}>
            {log.map((item) => (
              <li key={item.n} className={styles.attempt} data-state={item.state}>
                <span>{t('itg.dl.attemptN', { n: item.n })}</span>
                <span>{shortTime(item.at, now)}</span>
                <span>{item.state === 'DONE' || item.state === 'FAILED' ? (item.code !== null ? String(item.code) : t('itg.dl.timeout')) : item.state === 'PLANNED' && item.n === row.maxAttempts ? t('itg.try.plannedLast') : t(ATTEMPT_STATE[item.state])}</span>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
      {row.request ? (
        <div className={styles.stack}>
          <p className={styles.sectionLabel}>{t('itg.dl.request')}</p>
          <dl className={styles.facts}>
            <dt>URL</dt>
            <dd><span className={styles.code}>{row.request.url}</span></dd>
            {row.request.method ? <><dt>{t('itg.dl.method')}</dt><dd>{row.request.method}</dd></> : null}
            {row.channel === 'POSTBACK' ? <><dt>{t('itg.dl.signature')}</dt><dd>{t('itg.dl.signatureHidden')}</dd></> : null}
            {Object.entries(row.request.params).map(([key, value]) => <Fragment key={key}><dt>{key}</dt><dd>{value}</dd></Fragment>)}
          </dl>
        </div>
      ) : null}
      {answered.length ? (
        <div className={styles.stack}>
          <p className={styles.sectionLabel}>{t('itg.dl.answer')}</p>
          {answered.map((item) => (
            <div key={item.n} className={styles.response}>
              <span>{t('itg.dl.answerOf', { n: item.n, time: shortTime(item.at, now) })}</span>
              <code>{item.code !== null ? `${item.code}${item.error ? ` · ${item.error}` : ''}` : item.error ?? t('itg.dl.timeout')}</code>
            </div>
          ))}
        </div>
      ) : null}
      {row.channel === 'POSTBACK' ? <p className={styles.cellSub}>{t('itg.dl.ssrf')}</p> : null}
    </>
  );
}


/** «Postbackni qayta yuborish» — faqat «Xato» postback (5 urinish tugagan). */
export function RetryDeliveryDialog({ row, phone, onClose }: { row: IntegrationDelivery; phone: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const retry = useRetryDeliveryMutation();
  const [failure, setFailure] = useState<string | null>(null);
  const id = subject(row);
  const last = row.attemptLog?.filter((item) => item.state === 'DONE' || item.state === 'FAILED').at(-1);
  const run = () => {
    setFailure(null);
    retry.mutate(row.id, {
      onSuccess: (result) => {
        notification.success({
          title: t('itg.dl.retryDoneTitle'),
          description: t('itg.dl.retryDoneText', { subject: id ? leadNumber(id) : '—', event: eventLabel(t, row.event), code: result.responseCode ?? '—', seller: row.sellerName ?? '—' }),
          placement: placement(phone),
          duration: 5,
        });
        onClose();
      },
      onError: (error) => setFailure(getApiErrorMessage(error)),
    });
  };
  return (
    <Dialog
      open
      title={t('itg.dl.retryTitle')}
      description={t('itg.dl.retryTo', { seller: row.sellerName ?? '—' })}
      icon={<RotateCcw />}
      locked={retry.isPending}
      onClose={onClose}
      testId="retry-delivery-dialog"
      footer={<><DialogCancel onClick={onClose} disabled={retry.isPending}>{t('itg.cancel')}</DialogCancel><DialogPrimary onClick={run} saving={retry.isPending} savingLabel={t('itg.resend.saving')} icon={<RotateCcw />}>{t('itg.action.resend')}</DialogPrimary></>}
    >
      <div className={styles.dialogBody}>
        <dl className={styles.facts}>
          <dt>{t('itg.dl.event')}</dt>
          <dd>{eventLabel(t, row.event)}{id ? ` · ${leadNumber(id)}` : ''}</dd>
          {row.streamCode ? <><dt>{t('itg.dl.pageLabel')}</dt><dd>{row.streamCode}</dd></> : null}
          <dt>{t('itg.dl.lastAttempt')}</dt>
          <dd>{tashkentDateTime(last?.at ?? row.updatedAt)} · {last ? (last.code ?? t('itg.dl.timeout')) : answerText(row)}</dd>
          <dt>{t('itg.dl.attempts')}</dt>
          <dd>{attemptsText(row)}</dd>
        </dl>
        {failure ? <div className={styles.result} data-tone="danger" role="alert"><CircleAlert aria-hidden /><span><strong>{t('itg.resend.failed')}</strong>{failure}</span></div> : null}
        <DialogHint>{t('itg.dl.retryHint1')}</DialogHint>
        <DialogHint>{t('itg.dl.retryHint2')}</DialogHint>
      </div>
    </Dialog>
  );
}

export function DeliveryDrawer({ id, listed, now, onClose, onRetry }: { id: string | null; listed: IntegrationDelivery | null; now: number; onClose: () => void; onRetry: (row: IntegrationDelivery) => void }) {
  const { t } = useTranslation();
  const fetched = useDeliveryQuery(id);
  const row = fetched.data ?? listed;
  const retryable = row?.channel === 'POSTBACK' && row.status === 'FAILED';
  return (
    <Drawer open={Boolean(id)} onClose={onClose} size="min(560px, 100vw)" closable={false} rootClassName={styles.drawer} aria-labelledby="itg-dl-title" destroyOnHidden>
      <div className={styles.drawerHead}>
        <div>
          <h3 id="itg-dl-title">{row ? deliveryTitle(row, t) : t('itg.dl.body')}</h3>
          {row ? <p>{deliverySubtitle(row, t)}</p> : null}
        </div>
        <button type="button" className={styles.iconButton} aria-label={t('dialog.close')} title={t('dialog.close')} onClick={onClose}><X aria-hidden /></button>
      </div>
      <div className={styles.drawerBody} data-testid="delivery-detail">
        {fetched.isError && !row ? <LoadError variant="row" error={fetched.error} onRetry={() => void fetched.refetch()} /> : row ? <DeliveryDetailBody row={row} now={now} /> : <RowsSkeleton rows={4} />}
      </div>
      <div className={styles.drawerFoot}>
        {retryable && row ? <button type="button" className={styles.button} aria-haspopup="dialog" onClick={() => onRetry(row)}><RotateCcw aria-hidden />{t('itg.dl.retryNow')}</button> : null}
        <button type="button" className={`${styles.button} ${styles.primary}`} onClick={onClose}>{t('dialog.close')}</button>
      </div>
    </Drawer>
  );
}

// ── Karta to'lovlari va DLQ ──

function CardPayouts({ phone, now }: { phone: boolean; now: number }) {
  const { t } = useTranslation();
  const query = useCardPayoutsQuery();
  const items = query.data ?? [];
  if (!items.length) return null;
  return (
    <section className={`${styles.card} ${styles.flushCard}`} aria-labelledby="itg-cp-h" data-testid="card-payouts">
      <div className={styles.cardPad} style={phone ? undefined : { display: 'contents' }}>
        <CardHead id="itg-cp-h" title={t('itg.cp.title')} sub={t('itg.cp.sub', { count: items.length })} />
      </div>
      <div className={styles.tableScroll}>
        <table className={styles.table}>
          <caption className={styles.visuallyHidden}>{t('itg.cp.title')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('itg.cp.time')}</th>
              <th scope="col">{t('itg.cp.withdrawal')}</th>
              <th scope="col">{t('itg.cp.card')}</th>
              <th scope="col" className={styles.right}>{t('itg.cp.amount')}</th>
              <th scope="col">{t('itg.cp.answer')}</th>
              <th scope="col">{t('itg.col.state')}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} data-tone={item.status === 'FAILED' ? 'danger' : undefined}>
                <td><span className={styles.cellStrong}>{shortTime(item.at, now)}</span></td>
                <td><span className={styles.stack}><span className={styles.cellMain}>{item.sellerName}</span><span className={styles.cellSub}>{t('itg.cp.requested', { time: shortTime(item.requestedAt, now) })}</span></span></td>
                <td><span className={styles.cellMain}>{item.cardMasked}</span></td>
                <td className={styles.right}><span className={`${styles.stack} ${styles.stackEnd}`}><span className={styles.cellStrong}>{money(t, item.amount)}</span><span className={styles.cellSub}>{t('itg.cp.toCard', { amount: money(t, item.requested) })}</span></span></td>
                <td><span className={styles.stack}>{item.code ? <span className={styles.code}>{item.code}</span> : null}{item.error ? <span className={styles.cellSub}>{item.error}</span> : null}</span></td>
                <td>{item.status === 'FAILED' ? <span className={styles.stack}><Badge tone="danger">{t('itg.cp.failed')}</Badge><span className={styles.cellSub}>{t('itg.cp.returned', { amount: money(t, item.requested) })}</span></span> : <Badge tone={item.status === 'PAID' ? 'success' : 'warning'}>{t(`itg.cp.${item.status}` as TranslationKey)}</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={styles.foot}>{t('itg.cp.foot')}</p>
    </section>
  );
}

function DlqSection({ phone, now }: { phone: boolean; now: number }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const query = useDlqQuery();
  const retry = useRetryDlqMutation();
  const [picked, setPicked] = useState<string[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const items = query.data ?? [];
  if (!items.length) return null;
  const chosen = picked.filter((id) => items.some((item) => item.id === id));
  const targets = chosen.length ? chosen : items.map((item) => item.id);
  const toggle = (id: string) => setPicked((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  const all = chosen.length === items.length;
  const run = () => {
    setFailure(null);
    retry.mutate(targets, {
      onSuccess: (result) => {
        notification.success({ title: t('itg.dlq.doneTitle', { count: result.retried }), description: t('itg.dlq.doneText'), placement: placement(phone), duration: 5 });
        setPicked([]);
        setConfirm(false);
      },
      onError: (error) => setFailure(getApiErrorMessage(error)),
    });
  };
  const subjectOf = (item: DlqMessage) => (item.orderId ? <><Link to={`/admin/orders/${encodeURIComponent(item.orderId)}`} className={styles.orderLink}>{leadNumber(item.orderId)}</Link>{item.note ? ` · ${item.note}` : ''}</> : item.note ?? '—');
  return (
    <section className={`${styles.card} ${styles.flushCard}`} aria-labelledby="itg-dlq-h" data-testid="dlq">
      <div className={styles.cardPad} style={phone ? undefined : { display: 'contents' }}>
        <CardHead
          id="itg-dlq-h"
          title={t('itg.dlq.title')}
          sub={t('itg.dlq.sub', { time: shortTime(items[0].at, now), count: items.length })}
          tools={<button type="button" className={styles.button} aria-haspopup="dialog" onClick={() => { setFailure(null); setConfirm(true); }}><RotateCcw aria-hidden />{t('itg.dlq.retry', { count: targets.length })}</button>}
        />
      </div>
      <div className={styles.tableScroll}>
        <table className={styles.table}>
          <caption className={styles.visuallyHidden}>{t('itg.dlq.caption')}</caption>
          <thead>
            <tr>
              <th scope="col" className={styles.checkCell}><CheckBox aria-label={t('itg.dlq.pickAll')} checked={all} indeterminate={Boolean(chosen.length) && !all} onChange={() => setPicked(all ? [] : items.map((item) => item.id))} /></th>
              <th scope="col">{t('itg.dlq.at')}</th>
              <th scope="col">{t('itg.dl.event')}</th>
              <th scope="col">{t('itg.dlq.consumer')}</th>
              <th scope="col">{t('itg.col.attempts')}</th>
              <th scope="col">{t('itg.dlq.reason')}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td className={styles.checkCell}><CheckBox aria-label={t('itg.dlq.pick', { event: item.event })} checked={chosen.includes(item.id)} onChange={() => toggle(item.id)} /></td>
                <td><span className={styles.cellStrong}>{shortTime(item.at, now)}</span></td>
                <td><span className={styles.stack}><span className={styles.code}>{item.event}</span><span className={styles.cellSub}>{subjectOf(item)}</span></span></td>
                <td><span className={styles.cellMain}>{item.consumer}</span></td>
                <td><span className={styles.cellStrong}>{item.attempts}</span></td>
                <td><span className={styles.errorText}>{item.error ?? '—'}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={styles.foot}>{t('itg.dlq.foot')}</p>
      {confirm ? (
        <Dialog
          open
          title={t('itg.dlq.dialogTitle')}
          description={t('itg.dlq.dialogPicked', { count: targets.length })}
          icon={<RotateCcw />}
          locked={retry.isPending}
          onClose={() => setConfirm(false)}
          testId="dlq-dialog"
          footer={<><DialogCancel onClick={() => setConfirm(false)} disabled={retry.isPending}>{t('itg.cancel')}</DialogCancel><DialogPrimary onClick={run} saving={retry.isPending} savingLabel={t('itg.resend.saving')} icon={<RotateCcw />}>{t('itg.dlq.retry', { count: targets.length })}</DialogPrimary></>}
        >
          <div className={styles.dialogBody}>
            {failure ? <div className={styles.result} data-tone="danger" role="alert"><CircleAlert aria-hidden /><span><strong>{t('itg.resend.failed')}</strong>{failure}</span></div> : null}
            <DialogHint>{t('itg.dlq.hint1')}</DialogHint>
            <DialogHint>{t('itg.dlq.hint2')}</DialogHint>
          </div>
        </Dialog>
      ) : null}
    </section>
  );
}

// ── Asosiy ko'rinish ──

interface JournalViewProps {
  phone: boolean;
  now: number;
  filters: JournalFilters;
  onFilters: (patch: Partial<JournalFilters>) => void;
  onOpen: (row: IntegrationDelivery) => void;
}

const STATUS_CHIPS: ReadonlyArray<{ value: DeliveryStatus | ''; key: TranslationKey; count?: 'PENDING' | 'FAILED' | 'SKIPPED' }> = [
  { value: '', key: 'itg.chip.all' },
  { value: 'PENDING', key: 'itg.dstate.PENDING', count: 'PENDING' },
  { value: 'FAILED', key: 'itg.dstate.FAILED', count: 'FAILED' },
  { value: 'SKIPPED', key: 'itg.dstate.SKIPPED', count: 'SKIPPED' },
];
const EVENTS = ['lead', 'rejected', 'delivered', 'test', 'Lead', 'order_confirmed', 'order_shipped'] as const;

/**
 * «Jurnal» (№162): kanal kartalari (postback, CAPI, SMS, karta to'lovi, DLQ), qayta urinish banneri, karta to'lovi
 * xatolari, DLQ, yuborishlar jurnali (filtr, CSV). Backendda hali yo'q bo'lsa — halol «ulanmagan» holati.
 */
export function JournalView({ phone, now, filters, onFilters, onOpen }: JournalViewProps) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const channels = useChannelsQuery();
  const search = useDebouncedValue(filters.q, 300);
  const range = periodRange(filters.period, now);
  const base = { status: filters.status || undefined, channel: filters.channel || undefined, event: filters.event || undefined, search: search.trim() || undefined, ...range };
  const connected = channels.data !== null && channels.data !== undefined;
  const query = useDeliveriesQuery({ ...base, page: filters.page, limit: PAGE_SIZE }, connected && !phone);
  const pages = useDeliveryPages(base, connected && phone);
  const exporter = useExportDeliveriesMutation();
  const last = phone ? pages.data?.pages[pages.data.pages.length - 1] : query.data;
  const rows = useMemo(() => (phone ? pages.data?.pages.flatMap((item) => item?.items ?? []) ?? [] : query.data?.items ?? []), [phone, pages.data, query.data]);
  const counts = last?.counts ?? null;
  const total = last?.total ?? 0;

  if (channels.isPending) return <RowsSkeleton rows={6} />;
  if (channels.isError && channels.data === undefined) return <LoadError variant="block" error={channels.error} onRetry={() => void channels.refetch()} />;
  if (!connected) {
    return (
      <section className={styles.card} data-testid="journal-off">
        <EmptyBlock icon={<PlugZap />} title={t('itg.jr.offTitle')} text={t('itg.jr.offText')} action={<Link className={styles.link} to="/admin/integrations">{t('itg.jr.offLink')}</Link>} />
      </section>
    );
  }

  const queued = rows.find((row) => row.channel === 'POSTBACK' && row.status === 'PENDING' && row.error);
  const exportCsv = () => {
    exporter.mutate(base, {
      onSuccess: (file) => notification.success({ title: t('itg.jr.exportDone'), description: t('itg.jr.exportDoneText', { file: file.fileName }), placement: placement(phone), duration: 4 }),
      onError: (error) => notification.error({ title: t('itg.jr.exportFailed'), description: getApiErrorMessage(error), placement: placement(phone) }),
    });
  };
  const channelOptions: PillOption[] = [{ value: '', label: t('itg.filter.all') }, ...(['POSTBACK', 'CAPI', 'SMS'] as const).map((value) => ({ value, label: channelLabel(t, value) }))];
  const eventOptions: PillOption[] = [{ value: '', label: t('itg.filter.all') }, ...EVENTS.map((value) => ({ value, label: eventLabel(t, value) }))];
  const periodOptions: PillOption[] = (['today', 'week', 'month'] as const).map((value) => ({ value, label: value === 'week' ? rangeText(periodRange('week', now).from, periodRange('week', now).to) : t(`itg.jr.period.${value}`) }));
  const anyFilter = Boolean(filters.status || filters.channel || filters.event || filters.q.trim() || filters.period !== 'week');
  const clear = () => onFilters({ status: '', channel: '', event: '', q: '', period: 'week', page: 1 });

  const failedLoad = phone ? pages.isError && !pages.data : query.isError && !query.data;
  const loading = phone ? pages.isPending : query.isPending;
  let content: ReactNode;
  if (failedLoad) {
    content = <LoadError variant="row" error={phone ? pages.error : query.error} onRetry={() => void (phone ? pages.refetch() : query.refetch())} />;
  } else if (loading) {
    content = <RowsSkeleton rows={6} />;
  } else if (!rows.length) {
    content = anyFilter
      ? <EmptyBlock icon={<Search />} title={t('itg.jr.filterEmpty')} text={t('itg.jr.filterEmptyText')} action={<button type="button" className={styles.button} onClick={clear}>{t('itg.jr.clearFilters')}</button>} testId="deliveries-empty" />
      : <EmptyBlock icon={<Send />} title={t('itg.jr.empty')} text={t('itg.jr.emptyText')} testId="deliveries-empty" />;
  } else if (phone) {
    content = (
      <ul className={styles.list} aria-label={t('itg.jr.title')}>
        {rows.map((row) => {
          const id = subject(row);
          const recipient = recipientOf(row, t);
          return (
            <li key={row.id} className={styles.listItem} data-tone={row.status === 'FAILED' || row.status === 'PENDING' ? 'attention' : undefined}>
              <button type="button" className={styles.listButton} aria-label={t('itg.dl.openAria', { subject: id ? leadNumber(id) : eventLabel(t, row.event), channel: channelLabel(t, row.channel) })} onClick={() => onOpen(row)}>
                <span className={styles.listBody}>
                  <span className={styles.listTop}>
                    <strong>{shortTime(row.createdAt, now)} · {id ? leadNumber(id) : '—'}</strong>
                    <span className={styles.listBadges}><DeliveryState row={row} t={t} now={now} /></span>
                  </span>
                  <span className={styles.listName}>{eventLabel(t, row.event)}<span> · {channelLabel(t, row.channel)}</span></span>
                  <span className={styles.listLine}>{recipient.main} · {t('itg.dl.attemptShort', { value: attemptsText(row) })} · {answerText(row)}</span>
                </span>
                <ChevronRight aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
    );
  } else {
    content = (
      <div className={styles.tableScroll}>
        <table className={styles.table} data-testid="deliveries-table">
          <caption className={styles.visuallyHidden}>{t('itg.jr.caption')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('itg.dl.time')}</th>
              <th scope="col">{t('itg.dl.channelEvent')}</th>
              <th scope="col">{t('itg.dl.subject')}</th>
              <th scope="col" className={styles.wideOnly}>{t('itg.dl.recipient')}</th>
              <th scope="col">{t('itg.col.attempts')}</th>
              <th scope="col">{t('itg.dl.answerCol')}</th>
              <th scope="col">{t('itg.col.state')}</th>
              <th scope="col" className={styles.menuCell}><span className={styles.visuallyHidden}>{t('itg.dl.body')}</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const recipient = recipientOf(row, t);
              const id = subject(row);
              return (
                <tr key={row.id} data-tone={row.status === 'FAILED' ? 'danger' : row.status === 'PENDING' ? 'attention' : undefined} data-delivery={row.id}>
                  <td><span className={styles.cellStrong}>{shortTime(row.createdAt, now)}</span></td>
                  <td><span className={styles.stack}><span className={styles.cellMain}>{eventLabel(t, row.event)}</span><span className={styles.cellSub}>{channelLabel(t, row.channel)}</span></span></td>
                  <td><SubjectCell row={row} t={t} /></td>
                  <td className={styles.wideOnly}><span className={styles.stack}><span className={styles.cellMain}>{recipient.main}</span><span className={styles.cellSub}>{recipient.sub}</span></span></td>
                  <td><span className={styles.cellStrong}>{attemptsText(row)}</span></td>
                  <td><span className={row.status === 'FAILED' ? styles.errorText : styles.cellMain} data-testid="delivery-code">{answerText(row)}</span></td>
                  <td><DeliveryState row={row} t={t} now={now} /></td>
                  <td className={styles.menuCell}>
                    <button type="button" className={styles.iconButton} aria-haspopup="dialog" aria-label={t('itg.dl.openAria', { subject: id ? leadNumber(id) : eventLabel(t, row.event), channel: channelLabel(t, row.channel) })} title={t('itg.dl.body')} onClick={() => onOpen(row)}><Braces aria-hidden /></button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  const from = rows.length ? (filters.page - 1) * PAGE_SIZE + 1 : 0;
  const to = (filters.page - 1) * PAGE_SIZE + rows.length;
  const filterSub = filters.status ? t('itg.jr.subFiltered', { filter: t(`itg.dstate.${filters.status}` as TranslationKey), count: total }) : t('itg.jr.sub', { range: rangeText(range.from, range.to) });
  return (
    <div className={styles.journal}>
      <div className={styles.channels} aria-label={t('itg.jr.channels')} role="list">
        {(channels.data ?? []).map((channel) => <div role="listitem" key={channel.key} style={{ display: 'contents' }}><ChannelCard channel={channel} t={t} now={now} /></div>)}
      </div>
      {queued ? (
        <section className={styles.banner} data-tone="warning" role="status" data-testid="postback-retry-banner">
          <span className={styles.bannerIcon} aria-hidden><TriangleAlert /></span>
          <div className={styles.bannerBody}>
            <strong>{t('itg.jr.bannerTitle', { seller: queued.sellerName ?? '—', time: shortTime(queued.attemptLog?.[0]?.at ?? queued.createdAt, now) })}</strong>
            <p>{t('itg.jr.bannerText', { subject: leadNumber(subject(queued) ?? ''), event: eventLabel(t, queued.event), count: queued.attempts, error: queued.error ?? '—', time: queued.nextAttemptAt ? shortTime(queued.nextAttemptAt, now) : '—', max: queued.maxAttempts })}</p>
            <div className={styles.bannerActions}><button type="button" className={styles.link} aria-haspopup="dialog" onClick={() => onOpen(queued)}>{t('itg.jr.bannerOpen')}</button></div>
          </div>
        </section>
      ) : null}
      <CardPayouts phone={phone} now={now} />
      <DlqSection phone={phone} now={now} />
      <section className={`${styles.card} ${styles.flushCard}`} aria-labelledby="itg-jr-h" data-testid="deliveries">
        <div className={styles.cardPad} style={phone ? undefined : { display: 'contents' }}>
          <CardHead
            id="itg-jr-h"
            title={t('itg.jr.title')}
            sub={filterSub}
            tools={<button type="button" className={styles.button} onClick={exportCsv} disabled={exporter.isPending}><Download aria-hidden />{t('itg.jr.export')}</button>}
          />
          <div className={styles.chips} role="group" aria-label={t('itg.jr.statusFilter')}>
            {STATUS_CHIPS.map((chip) => (
              <button key={chip.value || 'all'} type="button" className={styles.pill} aria-pressed={filters.status === chip.value} onClick={() => onFilters({ status: chip.value, page: 1 })}>
                {t(chip.key)}
                {chip.count && counts ? <span className={styles.count}>{counts[chip.count]}</span> : null}
              </button>
            ))}
          </div>
          <div className={styles.filters} role="search" aria-label={t('itg.jr.filterAria')}>
            <label className={styles.search}>
              <Search aria-hidden />
              <input type="search" aria-label={t('itg.jr.search')} placeholder={t('itg.jr.search')} value={filters.q} onChange={(event) => onFilters({ q: event.target.value, page: 1 })} />
            </label>
            <PillSelect label={t('itg.jr.channel')} value={filters.channel} onChange={(value) => onFilters({ channel: value as DeliveryChannel | '', page: 1 })} options={channelOptions} />
            <PillSelect label={t('itg.jr.event')} value={filters.event} onChange={(value) => onFilters({ event: value, page: 1 })} options={eventOptions} />
            <PillSelect label={t('itg.jr.period')} value={filters.period} onChange={(value) => onFilters({ period: value as JournalFilters['period'], page: 1 })} options={periodOptions} icon={Calendar} />
          </div>
        </div>
        {content}
        {phone ? (
          rows.length ? (
            <div className={styles.more}>
              {pages.hasNextPage ? <button type="button" className={`${styles.button} ${styles.large} ${styles.wide}`} disabled={pages.isFetchingNextPage} onClick={() => void pages.fetchNextPage()}>{t('itg.jr.more', { count: Math.min(PAGE_SIZE, total - rows.length) })}</button> : null}
              <p role="status">{t('itg.jr.shown', { shown: rows.length, total })}</p>
            </div>
          ) : null
        ) : rows.length ? (
          <div className={styles.pagerRow}>
            <span><strong>{from}–{to}</strong>{t('itg.jr.pagerSuffix', { total })}</span>
            <div className={styles.pagerButtons}>
              <button type="button" className={styles.button} disabled={filters.page <= 1} onClick={() => onFilters({ page: filters.page - 1 })}><ChevronLeft aria-hidden />{t('itg.hook.prev')}</button>
              <button type="button" className={styles.button} disabled={to >= total} onClick={() => onFilters({ page: filters.page + 1 })}>{t('itg.hook.next')}<ChevronRight aria-hidden /></button>
            </div>
          </div>
        ) : null}
        {rows.some((row) => row.status === 'FAILED' && row.channel === 'CAPI') ? <p className={styles.note}><CircleAlert aria-hidden />{t('itg.jr.noteCapi')}</p> : null}
        {rows.some((row) => row.status === 'FAILED' && row.channel === 'POSTBACK') ? <p className={styles.note}><CircleAlert aria-hidden />{t('itg.jr.notePostback')}</p> : null}
        <p className={styles.foot}>{t('itg.jr.foot')}</p>
      </section>
    </div>
  );
}
