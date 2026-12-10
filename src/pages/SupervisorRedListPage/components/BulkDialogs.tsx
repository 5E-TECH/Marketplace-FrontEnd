import { ArrowRightLeft, CircleCheck, CircleX, TriangleAlert } from 'lucide-react';
import type { TransferErrorKind } from '../../../features/supervisor/lib/redList';
import type { QueueOperator } from '../../../features/supervisor/model/supervisorTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import type { BulkItem, BulkRun } from '../model/useBulkTransfer';
import styles from '../SupervisorRedListPage.module.css';

type Translate = ReturnType<typeof useTranslation>['t'];

/** Nega o'tkazilmadi: «Sanjar B.ning bronlari to‘ldi (5/5) — u shu orada navbatdan lid oldi» (telefonda qisqa). */
function failReason(t: Translate, kind: TransferErrorKind | null, operator: QueueOperator, size: 'long' | 'mid' | 'short'): string {
  const params = { name: operator.name, max: operator.maxBookings };
  if (kind === 'BOOKING_LIMIT_REACHED') return t(size === 'short' ? 'rl.why.BOOKING_LIMIT_REACHEDShort' : size === 'mid' ? 'rl.why.BOOKING_LIMIT_REACHEDMid' : 'rl.why.BOOKING_LIMIT_REACHED', params);
  return t(`rl.why.${kind ?? 'OTHER'}`, params);
}

function BulkRow({ item, operator, phone }: { item: BulkItem; operator: QueueOperator; phone: boolean }) {
  const { t } = useTranslation();
  const params = { name: operator.name, bookings: item.bookings ?? 0, max: operator.maxBookings };
  const sub = item.state === 'done' ? t(phone ? 'rl.bulk.doneShort' : 'rl.bulk.done', params)
    : item.state === 'failed' ? t(phone ? 'rl.res.failedShort' : 'rl.res.failed', { reason: failReason(t, item.kind, operator, phone ? 'short' : 'long') })
      : item.state === 'sending' ? t('rl.bulk.sending') : t('rl.bulk.pending');
  return (
    <li data-testid="bulk-item">
      <span className={styles.bulkIcon} data-state={item.state} aria-hidden>
        {item.state === 'done' ? <CircleCheck /> : item.state === 'failed' ? <CircleX /> : <span />}
      </span>
      <span className={styles.bulkText}>
        <span>{leadNumber(item.lead.id)} · {item.lead.customerName}</span>
        <span data-failed={item.state === 'failed' || undefined}>{sub}</span>
      </span>
    </li>
  );
}

interface BulkDialogsProps {
  run: BulkRun;
  onClose: () => void;
  /** «L-1282 ni boshqa operatorga» — o'tkazilmaganlar tanlovda, panel (telefonda varaq) ochiladi. */
  onRetryFailed: (ids: string[]) => void;
}

/** Birin-ketin o'tkazish oynasi («2 / 3») va natija («O‘tkazish tugadi»). */
export function BulkDialogs({ run, onClose, onRetryFailed }: BulkDialogsProps) {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  if (!run.open) return null;
  const { operator, items } = run;
  // «2 / 3» — yuborib bo'linganlar (dizaynda: ikkitasi o'tkazildi, uchinchisi yuborilmoqda).
  const sent = items.filter((item) => item.state === 'done' || item.state === 'failed').length;
  const failed = items.filter((item) => item.state === 'failed');
  const done = items.length - failed.length;
  const failedIds = failed.map((item) => leadNumber(item.lead.id)).join(', ');
  const list = <ul className={styles.bulkList}>{items.map((item) => <BulkRow key={item.lead.id} item={item} operator={operator} phone={phone} />)}</ul>;

  if (!run.finished) {
    return (
      <Dialog
        open
        title={t('rl.bulk.title', { count: items.length, name: operator.name })}
        description={t('rl.bulk.desc')}
        icon={<ArrowRightLeft />}
        onClose={onClose}
        testId="bulk-progress"
        footer={<DialogCancel onClick={onClose}>{t('rl.bulk.close')}</DialogCancel>}
      >
        <div className={styles.dialogStack}>
          <p className={styles.progress} role="status">{t('rl.bulk.progress')} <strong>{sent} / {items.length}</strong></p>
          {list}
          <p className={styles.dialogNote}>{t('rl.bulk.closeNote')}</p>
        </div>
      </Dialog>
    );
  }

  const first = failed[0];
  return (
    <Dialog
      open
      title={t('rl.res.title')}
      description={phone ? undefined : t('rl.res.desc', { time: tashkentClock(run.startedAt), name: operator.name, count: items.length })}
      icon={<TriangleAlert />}
      tone="warning"
      onClose={onClose}
      testId="bulk-result"
      footer={(
        <>
          <DialogCancel onClick={onClose}>{t('rl.bulk.close')}</DialogCancel>
          <DialogPrimary onClick={() => onRetryFailed(failed.map((item) => item.lead.id))} shortcut={false} icon={phone ? undefined : <ArrowRightLeft />}>
            {t(phone ? 'rl.res.againShort' : 'rl.res.again', { ids: failedIds })}
          </DialogPrimary>
        </>
      )}
    >
      <div className={styles.dialogStack}>
        <div className={styles.resultNote} role="note">
          <TriangleAlert aria-hidden />
          <div>
            <p>{t('rl.res.summary', { ok: done, failed: failed.length })}</p>
            <p>
              {phone && first
                ? t('rl.res.leftPhone', { id: leadNumber(first.lead.id), reason: failReason(t, first.kind, operator, 'mid') })
                : t('rl.res.left', { ids: failedIds })}
            </p>
          </div>
        </div>
        {list}
      </div>
    </Dialog>
  );
}
