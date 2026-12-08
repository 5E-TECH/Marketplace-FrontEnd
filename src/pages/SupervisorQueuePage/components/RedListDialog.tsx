import { ClockAlert } from 'lucide-react';
import { useRedListQuery } from '../../../features/supervisor/api/supervisorQueries';
import type { QueueOperator } from '../../../features/supervisor/model/supervisorTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { Dialog, DialogCancel } from '../../../shared/ui/Dialog/Dialog';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import styles from '../SupervisorQueuePage.module.css';

interface RedListDialogProps {
  operators: ReadonlyMap<string, QueueOperator>;
  onOpenLead: (id: string) => void;
  onClose: () => void;
}

/**
 * «Qizil ro‘yxatni ochish» (nazoratchi-navbat): alohida qizil ro'yxat sahifasi — M2 (FE-21); M1 da shu oyna
 * `GET /supervisor/red-list` ro'yxatini ko'rsatadi — lid bosilsa tafsiloti ochiladi.
 */
export function RedListDialog({ operators, onOpenLead, onClose }: RedListDialogProps) {
  const { t } = useTranslation();
  const red = useRedListQuery();
  const items = red.data?.items ?? [];
  return (
    <Dialog
      open
      title={t('nq.rl.title', { count: items.length })}
      description={t('nq.rl.text')}
      icon={<ClockAlert />}
      tone="danger"
      width={560}
      onClose={onClose}
      footer={<DialogCancel onClick={onClose}>{t('nq.rl.close')}</DialogCancel>}
      testId="red-list-dialog"
    >
      {red.isError && !red.data ? (
        <LoadError variant="row" error={red.error} onRetry={() => void red.refetch()} title={t('nq.rl.failed')} />
      ) : !red.data ? (
        <div className={styles.redRows} aria-busy="true">{[0, 1, 2].map((key) => <span key={key} className={styles.bone} />)}</div>
      ) : !items.length ? (
        <div className={styles.redEmpty}>
          <strong>{t('nq.rl.empty')}</strong>
          <span>{t('nq.rl.emptyText')}</span>
        </div>
      ) : (
        <ul className={styles.redRows}>
          {items.map((item) => {
            const operator = item.operatorId ? operators.get(item.operatorId) : undefined;
            const owner = item.operatorId
              ? [operator?.name ?? item.operatorId, item.operatorState ? t(`staff.block.state.${item.operatorState}`) : null].filter(Boolean).join(' · ')
              : t('nq.rl.unassigned');
            const place = item.queuePosition
              ? t('nq.rl.position', { position: item.queuePosition })
              : item.returnsToQueueAt ? t('nq.rl.returns', { time: tashkentClock(Date.parse(String(item.returnsToQueueAt))) }) : null;
            return (
              <li key={item.leadId}>
                <button type="button" className={styles.redRow} aria-haspopup="dialog" onClick={() => onOpenLead(item.leadId)}>
                  <span className={styles.redRowTop}>
                    <span>{leadNumber(item.leadId)} · {item.customerName}</span>
                    <span className={styles.redRowReason}>{t(`nq.rl.${item.reason}`, { minutes: item.waitingMinutes })}</span>
                  </span>
                  <span className={styles.redRowSub}>{[item.productName, owner, place].filter(Boolean).join(' · ')}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Dialog>
  );
}
