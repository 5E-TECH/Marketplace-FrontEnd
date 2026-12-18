import { CircleAlert, CircleCheck, CircleHelp, Copy, FileText, Info, Plug, RefreshCw, Repeat2, TriangleAlert, Undo2, WifiOff } from 'lucide-react';
import { Link } from 'react-router-dom';
import { actCode, canRefresh, sinceParts } from '../../../features/adminIntegrations/lib/integrationView';
import type { AttentionItem, HandoverActRow, IntegrationSummary } from '../../../features/adminIntegrations/model/integrationTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { countText } from '../../../shared/lib/countText';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { tashkentClock, tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import styles from '../AdminIntegrationsPage.module.css';
import { orderPath } from './labels';
import { CardHead, ElchiChip, OrderBadge, OrderLink, type T } from './parts';

interface OverviewProps {
  phone: boolean;
  now: number;
  /** Taklif §3 — `null`: backendda yo'q (KPI faqat backend sonlaridan), `undefined`: yuklanmoqda. */
  summary: IntegrationSummary | null | undefined;
  queueTotal: number | undefined;
  createdTotal: number | undefined;
  acts: HandoverActRow[] | null | undefined;
  onRefresh: (orderId: string) => void;
  onWebhook: (eventId: string) => void;
  onQueue: () => void;
}

const clock = (value: string | null | undefined) => (value ? tashkentClock(Date.parse(value)) : '—');

/** «Elchi API javob bermayapti» va «N ta posilka yaratilmadi» (holatlar №2, №3). */
export function IntegrationBanner({ summary, onQueue }: { summary: IntegrationSummary | null | undefined; onQueue: () => void }) {
  const { t } = useTranslation();
  if (!summary) return null;
  if (summary.api.state === 'DOWN') {
    return (
      <section className={styles.banner} role="alert" aria-labelledby="itg-down-h" data-testid="elchi-down-banner">
        <span className={styles.bannerIcon} aria-hidden><WifiOff /></span>
        <div className={styles.bannerBody}>
          <strong id="itg-down-h">{t('itg.down.title', { time: clock(summary.api.downSince) })}</strong>
          <p>{t('itg.down.errors', { count: summary.api.errors5m })}</p>
          <p>{t('itg.down.queue', { count: summary.queue.pending })}</p>
        </div>
        {summary.api.checkedAt ? <span className={styles.bannerMeta}>{t('itg.down.checked', { time: clock(summary.api.checkedAt) })}</span> : null}
      </section>
    );
  }
  if (summary.queue.failed > 0) {
    return (
      <section className={styles.banner} role="alert" aria-labelledby="itg-failed-h" data-testid="create-failed-banner">
        <span className={styles.bannerIcon} aria-hidden><CircleAlert /></span>
        <div className={styles.bannerBody}>
          <strong id="itg-failed-h">
            {t('itg.failed.title', { count: summary.queue.failed })}
            {summary.queue.failedOrderId ? <> — {leadNumber(summary.queue.failedOrderId)}</> : null}
          </strong>
          <p>{t('itg.failed.text')}</p>
          <div className={styles.bannerActions}>
            <button type="button" className={styles.link} onClick={onQueue}>{t('itg.failed.openQueue')}</button>
            {summary.queue.failedOrderId ? <Link className={styles.link} to={orderPath(summary.queue.failedOrderId)}>{t('itg.failed.openOrder')}</Link> : null}
          </div>
        </div>
      </section>
    );
  }
  return null;
}

function ApiCard({ summary, t }: { summary: IntegrationSummary; t: T }) {
  const { api } = summary;
  const tone = api.state === 'UP' ? 'success' : api.state === 'DOWN' ? 'danger' : 'neutral';
  return (
    <div className={`${styles.kpi} ${styles.kpiApi}`} data-tone={api.state === 'DOWN' ? 'danger' : undefined} data-testid="kpi-api">
      <span className={styles.kpiHead}>
        <span className={styles.kpiIcon} aria-hidden><Plug /></span>
        <span className={styles.kpiLabel}>{t('itg.kpi.api')}</span>
      </span>
      <span className={styles.kpiState}>
        <span className={styles.kpiStateText}><span className={styles.dot} data-tone={tone} aria-hidden />{t(`itg.api.${api.state}`)}</span>
      </span>
      <span className={styles.kpiText}>
        {api.state === 'UP' ? t('itg.api.errors', { count: api.errors5m }) : api.state === 'DOWN' ? t('itg.api.downSince', { time: clock(api.downSince), count: api.errors5m }) : t('itg.api.notConnected')}
      </span>
      {api.state !== 'NOT_CONNECTED' ? <span className={styles.kpiSub}>{t('itg.api.alert', { count: api.alertThreshold })}</span> : null}
    </div>
  );
}

function Kpi({ label, value, sub, danger, testId }: { label: string; value: number | string; sub: string | null; danger?: boolean; testId: string }) {
  const { t } = useTranslation();
  return (
    <div className={styles.kpi} data-tone={danger ? 'danger' : undefined} data-testid={testId}>
      <span className={styles.kpiLabel}>{label}</span>
      <span className={styles.kpiValue}>{value}<span className={styles.kpiUnit}>{' '}{t('itg.kpi.unit')}</span></span>
      {sub ? <span className={styles.kpiSub}>{sub}</span> : null}
    </div>
  );
}

/** KPI qatori (4 karta): Elchi API, yaratish navbati, Elchi'da, bugun yakunlandi. */
export function KpiGrid({ summary, queueTotal, createdTotal, acts }: Pick<OverviewProps, 'summary' | 'queueTotal' | 'createdTotal' | 'acts'>) {
  const { t } = useTranslation();
  const queue = queueTotal ?? (summary ? summary.queue.pending + summary.queue.failed : undefined);
  const down = summary?.api.state === 'DOWN';
  const failed = summary?.queue.failed ?? 0;
  const lastAct = acts?.[0];
  const queueSub = down
    ? t('itg.kpi.queueRetrying', { time: clock(summary?.queue.since ?? summary?.api.downSince ?? null) })
    : failed > 0
      ? t('itg.kpi.queueFailed', { count: failed })
      : lastAct
        ? t('itg.kpi.lastAct', { code: actCode(lastAct.id) })
        : acts && acts.length === 0 ? t('itg.kpi.noAct') : null;
  return (
    <div className={styles.kpis}>
      {summary ? <ApiCard summary={summary} t={t} /> : null}
      <Kpi label={t('itg.kpi.queue')} value={countText(queue)} sub={queueSub} danger={down || failed > 0} testId="kpi-queue" />
      {summary ? (
        <Kpi label={t('itg.kpi.atElchi')} value={summary.atElchi.total} sub={summary.atElchi.total ? t('itg.kpi.atElchiSub', { road: summary.atElchi.inTransit, back: summary.atElchi.returning }) : '—'} testId="kpi-elchi" />
      ) : (
        <Kpi label={t('itg.kpi.created')} value={countText(createdTotal)} sub={t('itg.kpi.createdSub')} testId="kpi-elchi" />
      )}
      {summary ? (
        <Kpi label={t('itg.kpi.finished')} value={summary.finishedToday.total} sub={summary.finishedToday.total ? t('itg.kpi.finishedSub', { delivered: summary.finishedToday.delivered, refused: summary.finishedToday.refused }) : '—'} testId="kpi-finished" />
      ) : null}
    </div>
  );
}

function AttentionEntry({ item, now, phone, onRefresh, onWebhook }: { item: AttentionItem; now: number; phone: boolean; onRefresh: (id: string) => void; onWebhook: (eventId: string) => void }) {
  const { t } = useTranslation();
  const since = sinceParts(item.since, now);
  const sinceText = since ? (since.hours ? t('itg.att.sinceHours', { hours: since.hours, minutes: since.minutes }) : t('itg.att.sinceMinutes', { minutes: since.minutes })) : null;
  const meta = [sinceText, item.act ? t('itg.att.act', { code: item.act.code }) + (item.act.by ? ` · ${item.act.by}, ${clock(item.act.at)}` : '') : null].filter(Boolean).join(' · ');
  return (
    <div className={styles.attention} data-testid={`attention-${item.orderId}`}>
      <span className={styles.attentionIcon} aria-hidden><Repeat2 /></span>
      <div className={styles.attentionBody}>
        <div>
          <p className={styles.attentionTitle}><OrderLink orderId={item.orderId} />{item.productName ? ` · ${item.productName}` : ''} — {t(`itg.att.kind.${item.kind}`)}</p>
          {meta ? <p className={styles.attentionMeta}>{meta}</p> : null}
        </div>
        <div className={styles.compare}>
          <div className={styles.compareBox}>
            <p>{t('itg.col.ours')}</p>
            <div className={styles.compareLine}><OrderBadge status={item.ourStatus} />{item.kind === 'RETURN_NOT_RECEIVED' ? <span>{t('itg.att.notScanned')}</span> : null}</div>
          </div>
          <div className={styles.compareBox}>
            <p>{t('itg.col.elchi')}</p>
            <div className={styles.compareLine}>
              <ElchiChip status={item.elchiStatus} />
              {item.elchiStatusAt ? <span>{clock(item.elchiStatusAt)}{item.kind === 'RETURN_NOT_RECEIVED' ? ` · ${t('itg.att.elchiSaysReturned')}` : ''}</span> : null}
            </div>
          </div>
        </div>
        <div className={styles.actions}>
          {canRefresh({ shipmentId: 'elchi', orderStatus: item.ourStatus }) ? (
            <button type="button" className={`${styles.button} ${phone ? styles.large : ''}`} aria-haspopup="dialog" onClick={() => onRefresh(item.orderId)}>
              <RefreshCw aria-hidden />{t('itg.action.refresh')}
            </button>
          ) : null}
          {item.act ? (
            // Qaytarish akti — admin «Qaytarishlar» ro'yxatida shu buyurtma bo'yicha.
            <Link className={styles.link} to={`/admin/orders/returns?q=${encodeURIComponent(leadNumber(item.orderId))}`}>{t('itg.att.openAct', { code: item.act.code })}<FileText aria-hidden /></Link>
          ) : null}
          {item.eventId ? (
            <button type="button" className={styles.link} aria-haspopup="dialog" onClick={() => onWebhook(item.eventId ?? '')}>{t('itg.att.webhook')}<span aria-hidden>{' { }'}</span></button>
          ) : null}
          <Link className={styles.link} to={orderPath(item.orderId)}>{t('itg.action.order')}</Link>
        </div>
        <p className={styles.note}><Info aria-hidden /><span>{t('itg.att.note')}</span></p>
      </div>
    </div>
  );
}

function Tile({ icon, tone, label, value, extra }: { icon: typeof CircleCheck; tone: 'success' | 'danger' | 'neutral'; label: string; value: number; extra: string | null }) {
  const Icon = icon;
  return (
    <div className={styles.tile}>
      <span className={styles.tileIcon} data-tone={tone} aria-hidden><Icon /></span>
      <span className={styles.tileBody}>
        <span>{label}</span>
        <span>{value}{extra ? <span> · {extra}</span> : null}</span>
      </span>
    </div>
  );
}

/** «Diqqat talab qiladi» (nomuvofiq holatlar) va «Bugungi tekshiruvlar» — taklif §3. */
export function AttentionCard({ summary, now, phone, onRefresh, onWebhook }: { summary: IntegrationSummary; now: number; phone: boolean; onRefresh: (id: string) => void; onWebhook: (eventId: string) => void }) {
  const { t } = useTranslation();
  const checks = summary.checksToday;
  return (
    <section className={styles.card} aria-labelledby="itg-att-h" data-testid="attention-card">
      <CardHead id="itg-att-h" title={t('itg.att.title')} sub={summary.attention.length ? t('itg.att.sub', { count: summary.attention.length }) : t('itg.att.none')} />
      {summary.attention.map((item) => <AttentionEntry key={item.orderId} item={item} now={now} phone={phone} onRefresh={onRefresh} onWebhook={onWebhook} />)}
      <div className={styles.checks} style={summary.attention.length ? undefined : { borderTop: 0, paddingTop: 0 }}>
        <p className={styles.checksTitle}>{t('itg.checks.title')}</p>
        <div className={styles.tiles}>
          <Tile icon={checks.createFailed ? CircleAlert : CircleCheck} tone={checks.createFailed ? 'danger' : 'success'} label={t('itg.checks.createFailed')} value={checks.createFailed} extra={t('itg.checks.queue')} />
          <Tile icon={checks.unknownParcel ? CircleHelp : CircleCheck} tone={checks.unknownParcel ? 'danger' : 'success'} label={t('itg.checks.unknown')} value={checks.unknownParcel} extra={t('itg.checks.today')} />
          <Tile icon={checks.rejected ? Undo2 : CircleCheck} tone={checks.rejected ? 'danger' : 'success'} label={t('itg.checks.rejected')} value={checks.rejected} extra={checks.rejectedOrderId ? leadNumber(checks.rejectedOrderId) : null} />
          <Tile icon={Copy} tone="neutral" label={t('itg.checks.duplicate')} value={checks.duplicate} extra={checks.duplicateOrderId ? leadNumber(checks.duplicateOrderId) : null} />
        </div>
      </div>
    </section>
  );
}

/** «Yaratish navbati · oxirgi aktlar»: navbatdagi son (backend) va oxirgi topshirish aktlari (`/warehouse/handover-acts`). */
export function QueueCard({ queueTotal, acts, onQueue }: { queueTotal: number | undefined; acts: HandoverActRow[] | null | undefined; onQueue: () => void }) {
  const { t } = useTranslation();
  const recent = (acts ?? []).slice(0, 3);
  return (
    <section className={styles.card} aria-labelledby="itg-q-h" data-testid="queue-card">
      <CardHead id="itg-q-h" title={t('itg.queue.title')} sub={t('itg.queue.sub')} />
      <div className={styles.queueBig}>
        <span className={styles.kpiValue}>{countText(queueTotal)}<span className={styles.kpiUnit}>{' '}{t('itg.queue.inQueue')}</span></span>
      </div>
      <p className={styles.foot}>
        {t('itg.queue.text')}
        {queueTotal ? <> <button type="button" className={styles.link} onClick={onQueue}>{t('itg.queue.open')}</button></> : null}
      </p>
      {recent.length ? (
        <ul className={styles.acts} aria-label={t('itg.queue.acts')}>
          {recent.map((act) => (
            <li key={act.id} className={styles.act}>
              <span><strong>{actCode(act.id)}</strong><small>{tashkentDateTime(act.createdAt)}</small></span>
              <span className={styles.actCount}>
                <span>{act.created} / {act.parcelCount}</span>
                <Badge tone={act.created === act.parcelCount ? 'success' : 'warning'} icon={act.created === act.parcelCount ? CircleCheck : TriangleAlert}>
                  {act.created === act.parcelCount ? t('itg.queue.created') : t('itg.queue.partial')}
                </Badge>
              </span>
            </li>
          ))}
        </ul>
      ) : acts ? <p className={styles.foot}>{t('itg.queue.noActs')}</p> : null}
      <p className={styles.note}><Repeat2 aria-hidden /><span>{t('itg.queue.note')}</span></p>
    </section>
  );
}

