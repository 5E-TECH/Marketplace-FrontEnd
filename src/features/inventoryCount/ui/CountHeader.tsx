import { ServerOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { isoToDots } from '../../../shared/ui/DateInput/dateInput';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import { displayStatus } from '../lib/countDifference';
import type { InventoryCount } from '../model/inventoryCountTypes';
import styles from './InventoryCount.module.css';

/** Vazifa sarlavhasi: turi, holat, reja kuni, tovarlar, kim ochgan va boshlagan (ombor va admin bir xil). */
export function CountHeader({ count, actions, children }: { count: InventoryCount; actions?: ReactNode; children?: ReactNode }) {
  const { t } = useTranslation();
  const facts: [string, string][] = [
    [t('ivc.count.facts.planned'), isoToDots(count.plannedFor)],
    [t('ivc.count.facts.skus'), t('ivc.skus', { count: count.summary.lines })],
    [t('ivc.count.facts.opened'), count.source === 'SCHEDULE' ? t('ivc.source.SCHEDULE') : t('ivc.count.personAt', { name: count.createdBy?.name ?? '—', date: count.createdAt ? tashkentDateTime(count.createdAt) : '—' })],
    ...(count.startedAt ? [[t('ivc.count.facts.started'), t('ivc.count.personAt', { name: count.startedBy?.name ?? '—', date: tashkentDateTime(count.startedAt) })] as [string, string]] : []),
    ...(count.note ? [[t('ivc.count.facts.note'), count.note] as [string, string]] : []),
  ];
  return (
    <section className={styles.card} data-testid="count-header" data-status={count.status}>
      <div className={styles.cardHead}>
        <div className={styles.cardTitle}>
          <h2>{t(`ivc.typeLong.${count.type}`)}</h2>
          <span>{count.number}</span>
        </div>
        <div className={styles.headActions}>
          <StatusBadge family="inventoryCount" code={displayStatus(count.status, count.summary.overThreshold)} />
          {actions}
        </div>
      </div>
      <dl className={styles.facts}>
        {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      {children}
    </section>
  );
}

/** Server yo‘li yo‘q (404 «Cannot GET»): halol izoh, soxta ma'lumot yo‘q. */
export function CountMissing({ title, text }: { title: string; text: string }) {
  return (
    <section className={styles.card} data-testid="count-missing">
      <div className={styles.emptyBlock}>
        <span aria-hidden><ServerOff /></span>
        <strong>{title}</strong>
        <p>{text}</p>
      </div>
    </section>
  );
}
