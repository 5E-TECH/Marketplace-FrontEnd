import { ArrowRightLeft } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../../shared/lib/leadNumber';
import { useNow } from '../../../../shared/lib/useNow';
import { Dialog, DialogCancel, DialogPrimary } from '../../../../shared/ui/Dialog/Dialog';
import { useQueueOperatorsQuery } from '../../api/supervisorQueries';
import { transferTargets } from '../../lib/redList';
import type { TransferLeadView } from '../../model/transferView';
import { LeadBadge, OperatorChoice, TransferAlert, UnavailableNote } from './TransferParts';
import styles from './TransferParts.module.css';
import { fits, previewRows, waitText } from './transferText';
import { useFailureText, useLeadTransfer } from './useLeadTransfer';

interface QueueTransferDialogProps {
  lead: TransferLeadView;
  queueSize: number | null;
  onClose: () => void;
}

/**
 * Navbatdagi lidni operatorga o'tkazish (nazoratchi-navbat «L-1277 ni operatorga o‘tkazish», 520; telefonda pastdan
 * varaq): lid, onlayn operatorlar (bronlari kam tepada), tanaffus/oflayn izohi va «O‘tkazilgandan keyin».
 */
export function QueueTransferDialog({ lead, queueSize, onClose }: QueueTransferDialogProps) {
  const { t } = useTranslation();
  const now = useNow();
  const operatorsQuery = useQueueOperatorsQuery();
  const operators = operatorsQuery.data ?? [];
  const targets = transferTargets(operators, [lead]);
  const bookings = lead.takesBooking ? 1 : 0;
  const [chosen, setChosen] = useState<string | null>(null);
  const transfer = useLeadTransfer({ context: 'queue', queueSize, onDone: onClose });
  const failureText = useFailureText(transfer.failure);
  // Tanlanmagan bo'lsa — birinchi mos operator (bronlari kam); tanlangani ketib qolsa — qayta tanlash kerak.
  const selected = chosen === null
    ? targets.online.find((item) => fits(item, bookings)) ?? null
    : targets.online.find((item) => item.operatorId === chosen && fits(item, bookings)) ?? null;
  const preview = selected ? previewRows(t, [lead], selected, operators, queueSize) : [];

  return (
    <Dialog
      open
      title={t('rl.q.title', { id: leadNumber(lead.id) })}
      description={t('rl.q.desc')}
      icon={<ArrowRightLeft />}
      width={520}
      locked={transfer.pending}
      onClose={onClose}
      testId="queue-transfer-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={transfer.pending}>{t('rl.p.cancel')}</DialogCancel>
          <DialogPrimary
            onClick={() => selected && transfer.submit(lead, selected, '')}
            disabled={!selected}
            saving={transfer.pending}
            savingLabel={t('rl.p.saving')}
            shortcut={false}
            icon={<ArrowRightLeft />}
          >
            {selected ? t('rl.p.submit', { name: selected.name }) : t('rl.p.submitEmpty')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={styles.stack}>
        <div className={styles.leadBox}>
          <dl className={styles.rows}>
            <div><dt>{t('rl.p.lead')}</dt><dd>{leadNumber(lead.id)} · {lead.customerName}<LeadBadge lead={lead} /></dd></div>
            <div><dt>{t('rl.p.product')}</dt><dd>{lead.productName || '—'}</dd></div>
            <div><dt>{t('rl.p.waiting')}</dt><dd>{waitText(t, lead)}</dd></div>
            <div><dt>{t('rl.p.attempts')}</dt><dd>{lead.attempts}</dd></div>
          </dl>
        </div>
        <OperatorChoice
          name="queue-transfer-operator"
          operators={targets.online}
          value={selected?.operatorId ?? chosen}
          onChange={(id) => { setChosen(id); transfer.clearFailure(); }}
          count={1}
          bookings={bookings}
          now={now}
          variant="queue"
          limit={5}
          loading={operatorsQuery.isPending}
        />
        <UnavailableNote onBreak={targets.onBreak} offline={targets.offline} />
        {preview.length && selected ? (
          <div className={styles.leadBox}>
            <p className={styles.afterTitle}>{t('rl.p.after')}</p>
            <dl className={styles.rows} data-wide>
              {preview.map((row) => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
            </dl>
            {lead.takesBooking ? <p className={styles.afterNote}>{t('rl.p.note')}</p> : null}
          </div>
        ) : null}
        {failureText ? <TransferAlert title={failureText.title} text={failureText.text} /> : null}
      </div>
    </Dialog>
  );
}
