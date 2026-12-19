import { ArrowRight, CircleCheck, CircleX, Copy, Ban, CircleHelp, CircleMinus } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { elchiStatusText, webhookResult, webhookTransition, isRefreshEvent } from '../../../features/adminIntegrations/lib/integrationView';
import type { ElchiWebhook } from '../../../features/adminIntegrations/model/integrationTypes';
import type { OrderStatus } from '../../../features/orders/model/orderTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { shortTime } from '../../../shared/lib/dayTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import styles from '../AdminIntegrationsPage.module.css';
import { orderPath } from './labels';

export type T = ReturnType<typeof useTranslation>['t'];


export function OrderLink({ orderId }: { orderId: string }) {
  return <Link to={orderPath(orderId)} className={styles.orderLink}>{leadNumber(orderId)}</Link>;
}

/** Elchi holati — xom ko'rinishda («on the road», «returned_to_market»). */
export function ElchiChip({ status }: { status: string | null | undefined }) {
  return <span className={styles.code}>{elchiStatusText(status)}</span>;
}

export function OrderBadge({ status }: { status: string }) {
  return <StatusBadge family="order" code={status as OrderStatus} />;
}

const RESULT_TONE = { APPLIED: 'success', NOOP: 'neutral', REJECTED: 'danger', IGNORED: 'muted', DUPLICATE: 'muted', UNKNOWN_PARCEL: 'danger' } as const;
const RESULT_ICON = { APPLIED: CircleCheck, NOOP: CircleMinus, REJECTED: CircleX, IGNORED: Ban, DUPLICATE: Copy, UNKNOWN_PARCEL: CircleHelp } as const;

export function ResultBadge({ result }: { result: string }) {
  const { t } = useTranslation();
  const value = webhookResult(result);
  return <Badge tone={RESULT_TONE[value]} icon={RESULT_ICON[value]} testId="webhook-result">{t(`itg.result.${value}` as TranslationKey)}</Badge>;
}

const statusLabel = (t: T, status: string) => t(`status.order.${status}` as TranslationKey);

/**
 * «Bizda» ustuni: «Elchi’ga topshirildi → Yo‘lda» (qo'llandi), «Yetkazildi Yo‘lda / hodisa kechikib keldi» (orqaga rad),
 * «Qaytmoqda · o‘zgarmadi» (o'zgarishsiz), dublikat — «o‘zgarish yo‘q / 13:05 dagi event_id bilan bir xil».
 */
export function WebhookOutcome({ row, now, compact = false }: { row: ElchiWebhook; now: number; compact?: boolean }) {
  const { t } = useTranslation();
  const result = webhookResult(row.result);
  if (result === 'DUPLICATE') {
    return (
      <span className={styles.stack}>
        <span className={styles.cellMain}>{t('itg.hook.noChange')}</span>
        {row.duplicateOf ? <span className={styles.cellSub}>{t('itg.hook.sameEvent', { time: shortTime(row.duplicateOf, now) })}</span> : null}
      </span>
    );
  }
  if (result === 'UNKNOWN_PARCEL') {
    return (
      <span className={styles.stack}>
        <span className={styles.cellMain}>{t('itg.hook.noChange')}</span>
        <span className={styles.cellSub}>{t('itg.hook.unknownSub')}</span>
      </span>
    );
  }
  const transition = webhookTransition(row);
  const sub = isRefreshEvent(row.eventId) ? t('itg.hook.adminRefresh') : null;
  if (transition.kind === 'changed') {
    return (
      <span className={styles.stack}>
        <span className={styles.transition}>
          {/* Backend oldingi holatni yozmagan bo'lsa — «endi Yo‘lda» (bo'sh strelka emas). */}
          {transition.from ? <>{statusLabel(t, transition.from)}<ArrowRight aria-label={t('itg.hook.to')} /></> : <span>{t('itg.hook.now')}</span>}
          <strong>{statusLabel(t, transition.to)}</strong>
        </span>
        {sub ? <span className={styles.cellSub}>{sub}</span> : null}
        {!compact && transition.via.length ? <span className={styles.cellSub}>{t('itg.hook.via', { steps: transition.via.map((step) => statusLabel(t, step)).join(' → ') })}</span> : null}
      </span>
    );
  }
  if (transition.kind === 'rejected') {
    return (
      <span className={styles.stack}>
        <span className={styles.transition}><strong>{statusLabel(t, transition.from)}</strong>{statusLabel(t, transition.to)}</span>
        <span className={styles.cellSub}>{t('itg.hook.lateEvent')}</span>
      </span>
    );
  }
  return (
    <span className={styles.stack}>
      <span className={styles.transition}>
        {transition.at ? <strong>{statusLabel(t, transition.at)}</strong> : null}
        <span>{transition.at ? t('itg.hook.unchangedSuffix') : t('itg.hook.unchanged')}</span>
      </span>
      {sub ? <span className={styles.cellSub}>{sub}</span> : row.status === 'on_the_road' && row.rawStatus && row.rawStatus !== 'on the road' ? <span className={styles.cellSub}>{t('itg.hook.waitingSub')}</span> : null}
    </span>
  );
}

export function EmptyBlock({ icon, title, text, action, testId }: { icon: ReactNode; title: string; text?: string | null; action?: ReactNode; testId?: string }) {
  return (
    <div className={styles.empty} data-testid={testId}>
      <span className={styles.emptyIcon} aria-hidden>{icon}</span>
      <p className={styles.emptyTitle}>{title}</p>
      {text ? <p className={styles.emptyText}>{text}</p> : null}
      {action}
    </div>
  );
}

export function CardHead({ id, title, sub, tools }: { id: string; title: string; sub?: ReactNode; tools?: ReactNode }) {
  return (
    <div className={styles.cardHead}>
      <div className={styles.cardTitle}>
        <h2 id={id}>{title}</h2>
        {sub ? <span>{sub}</span> : null}
      </div>
      {tools ? <div className={styles.cardTools}>{tools}</div> : null}
    </div>
  );
}

export function RowsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className={styles.stack} style={{ alignItems: 'stretch', gap: 12, padding: '8px 0' }} aria-hidden>
      {Array.from({ length: rows }, (_, index) => <span key={index} className={styles.skeleton} style={{ width: `${90 - index * 8}%` }} />)}
    </div>
  );
}
