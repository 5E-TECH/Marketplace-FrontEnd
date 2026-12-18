import { ShieldAlert } from 'lucide-react';
import { leadNote, moneyView, orderNote } from '../../../features/affiliateLeads/lib/leadView';
import type { SellerLead } from '../../../features/affiliateLeads/model/sellerLeadsTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import { STATUS_FAMILIES, TONE_ICON, type StatusEntry } from '../../../shared/ui/StatusBadge/statusConfig';
import styles from '../AffiliateLeadsPage.module.css';
import { noteText, som } from './leadFormat';

/** Lid holati belgisi: noma'lum kod (backend yangi qiymat) — kulrang nom bilan, sahifa buzilmaydi. */
export function LeadBadge({ lead }: { lead: SellerLead }) {
  const { t } = useTranslation();
  if (lead.underReview) return <Badge tone="warning" icon={ShieldAlert}>{t('sl.review.badge')}</Badge>;
  return <StatusBadge family="lead" code={lead.status} />;
}

export function OrderBadge({ status, prefix = false }: { status: string; prefix?: boolean }) {
  const { t } = useTranslation();
  const known = status in STATUS_FAMILIES.order;
  if (!known) return <Badge tone="neutral">{prefix ? t('sl.orderPrefix', { status }) : status}</Badge>;
  const code = status as keyof typeof STATUS_FAMILIES.order;
  if (!prefix) return <StatusBadge family="order" code={code} />;
  const entry: StatusEntry = (STATUS_FAMILIES.order as Record<string, StatusEntry>)[code];
  return <Badge tone={entry.tone} icon={entry.icon ?? TONE_ICON[entry.tone]}>{t('sl.orderPrefix', { status: t(`status.order.${code}` as TranslationKey) })}</Badge>;
}

/** «Lid holati» katagi: belgi va izoh. */
export function LeadStatusCell({ lead, today, now }: { lead: SellerLead; today: string; now: number }) {
  const { t } = useTranslation();
  const note = noteText(t, leadNote(lead, today, now));
  return (
    <span className={styles.stack}>
      <LeadBadge lead={lead} />
      {note ? <span className={styles.note}>{note}</span> : null}
    </span>
  );
}

export function OrderCell({ lead, today }: { lead: SellerLead; today: string }) {
  const { t } = useTranslation();
  if (!lead.orderStatus) return <span className={styles.dash}>—</span>;
  const note = noteText(t, orderNote(lead, today));
  return (
    <span className={styles.stack}>
      <OrderBadge status={lead.orderStatus} />
      {note ? <span className={styles.note}>{note}</span> : null}
    </span>
  );
}

/**
 * «Haq» ustuni: summa va holati (Kutilmoqda · Ushlab turilgan · Mavjud · Teskari yozildi · Yozilmaydi). Telefon
 * kartasida (`compact`) summa yo'q bo'lsa «—» chizilmaydi — faqat holat yoki hech narsa (sotuvchi-lidlar.mobil).
 */
export function MoneyCell({ lead, compact = false }: { lead: SellerLead; compact?: boolean }) {
  const { t } = useTranslation();
  const view = moneyView(lead);
  if (!view.label) return compact ? null : <span className={styles.dash}>—</span>;
  return (
    <span className={styles.fee} data-state={view.label}>
      {view.amount === null && compact ? null : <span className={styles.feeAmount}>{view.amount === null ? <span className={styles.dash}>—</span> : `${view.sign}${som(t, view.amount)}`}</span>}
      <span className={styles.feeLabel}>{t(`sl.money.${view.label}` as TranslationKey)}</span>
    </span>
  );
}
