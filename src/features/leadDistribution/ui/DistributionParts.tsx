import { Info, TriangleAlert } from 'lucide-react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Badge } from '../../../shared/ui/Badge/Badge';
import type { OperatorAvailability } from '../model/distributionTypes';
import { availabilityKey, initials, MODE_ICONS, useDistributionText } from './distributionView';
import styles from './leadDistribution.module.css';

export function Avatar({ name, online = false }: { name: string; online?: boolean }) {
  return <span className={styles.avatar} data-online={online || undefined} aria-hidden>{initials(name)}</span>;
}

/** Lid ololmaydigan operator holati (TC2). Faol bo'lsa — hech narsa. */
export function AvailabilityBadge({ availability }: { availability: OperatorAvailability }) {
  const { t } = useTranslation();
  if (availability === 'ACTIVE') return null;
  return <Badge tone={availability === 'NOT_APPROVED' ? 'warning' : 'danger'} icon={TriangleAlert}>{t(availabilityKey(availability))}</Badge>;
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

/** Sahifalar ro'yxatidagi qisqa qator (jadval, telefon kartasi): rejim belgisi, matn va lid ololmaydiganlar. */
export function DistributionSummaryLine({ stream }: { stream: object }) {
  const { t } = useTranslation();
  const { summary, text } = useDistributionText()(stream);
  const Icon = MODE_ICONS[summary.mode];
  return (
    <span className={styles.summary} data-mode={summary.mode} data-testid="stream-distribution">
      <Icon aria-hidden />
      <span>{text}</span>
      {summary.unavailable > 0 ? <span className={styles.summaryOff}>· {t('ld.summary.unavailable', { count: summary.unavailable })}</span> : null}
    </span>
  );
}
