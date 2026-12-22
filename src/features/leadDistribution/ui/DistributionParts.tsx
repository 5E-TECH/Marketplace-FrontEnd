import { Info, TriangleAlert, UserCheck } from 'lucide-react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { useDistributionOperatorsQuery, useStreamDistributionQuery } from '../api/distributionQueries';
import { summaryOf } from '../lib/distributionRules';
import { initials, MODE_ICONS, useSummaryText } from './distributionView';
import styles from './leadDistribution.module.css';

export function Avatar({ name, online = false }: { name: string; online?: boolean }) {
  return <span className={styles.avatar} data-online={online || undefined} aria-hidden>{initials(name)}</span>;
}

/** Tanlangan, lekin lid ololmaydigan operator (TC2): bloklangan yoki o'chirilgan — faol operatorlar ro'yxatida yo'q. */
export function InactiveBadge() {
  const { t } = useTranslation();
  return <Badge tone="danger" icon={TriangleAlert}>{t('ld.availability.INACTIVE')}</Badge>;
}

/** Sotuvchining o'z operatori (administrator biriktirgan). */
export function OwnBadge() {
  const { t } = useTranslation();
  return <Badge tone="info" icon={UserCheck}>{t('ld.ownBadge')}</Badge>;
}

/** Server hali bermaydigan qism: halol izoh, soxta ma'lumot yo'q (sahifaning qolgani ishlayveradi). */
export function MissingNote({ title, text, testId }: { title: string; text: string; testId?: string }) {
  return (
    <div className={styles.missing} role="status" data-testid={testId}>
      <Info aria-hidden />
      <div>
        <p>{title}</p>
        <p>{text}</p>
      </div>
    </div>
  );
}

/**
 * Sahifalar ro'yxatidagi qisqa qator (jadval, telefon kartasi): rejim belgisi, matn va lid ololmaydiganlar. Backend
 * ro'yxatda rejim bermaydi — sahifaning `GET …/distribution` i (kesh sahifa sozlamasi bilan bitta).
 */
export function DistributionSummaryLine({ streamId }: { streamId: string }) {
  const { t } = useTranslation();
  const distribution = useStreamDistributionQuery(streamId);
  const operators = useDistributionOperatorsQuery();
  const text = useSummaryText();
  if (distribution.data === undefined) {
    return <span className={styles.summary} data-testid="stream-distribution" aria-busy={distribution.isPending || undefined}>{distribution.isError ? '—' : '…'}</span>;
  }
  const summary = summaryOf(distribution.data, operators.data);
  const Icon = MODE_ICONS[summary.ownOff ? 'ALL' : summary.mode];
  return (
    <span className={styles.summary} data-mode={summary.ownOff ? 'ALL' : summary.mode} data-testid="stream-distribution">
      <Icon aria-hidden />
      <span>{text(summary).text}</span>
      {summary.inactive > 0 ? <span className={styles.summaryOff}>· {t('ld.summary.unavailable', { count: summary.inactive })}</span> : null}
    </span>
  );
}

/** Tanlangan sahifa sozlamalaridagi matn (mezon 1): «Tanlangan: …» va lid ololmaydiganlar soni. */
export function DistributionSummaryText({ streamId }: { streamId: string }) {
  const distribution = useStreamDistributionQuery(streamId);
  const operators = useDistributionOperatorsQuery();
  const text = useSummaryText();
  if (distribution.data === undefined) return <span data-testid="selected-distribution">{distribution.isError ? '—' : '…'}</span>;
  return <span data-testid="selected-distribution">{text(summaryOf(distribution.data, operators.data)).full}</span>;
}
