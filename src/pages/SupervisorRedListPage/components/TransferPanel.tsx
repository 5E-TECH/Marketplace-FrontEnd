import { ArrowRightLeft, LoaderCircle } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { transferTargets } from '../../../features/supervisor/lib/redList';
import type { QueueOperator } from '../../../features/supervisor/model/supervisorTypes';
import type { TransferLeadView } from '../../../features/supervisor/model/transferView';
import { LeadBadge, OperatorChoice, ReasonField, TransferAlert, UnavailableNote } from '../../../features/supervisor/ui/transfer/TransferParts';
import parts from '../../../features/supervisor/ui/transfer/TransferParts.module.css';
import { fits, previewRows, waitText } from '../../../features/supervisor/ui/transfer/transferText';
import { useFailureText, useLeadTransfer } from '../../../features/supervisor/ui/transfer/useLeadTransfer';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatMinutes } from '../../../shared/lib/duration';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import styles from '../SupervisorRedListPage.module.css';

interface TransferPanelProps {
  leads: readonly TransferLeadView[];
  operators: readonly QueueOperator[];
  operatorsLoading: boolean;
  queueSize: number | null;
  now: number;
  /** Panel (desktop/planshet) yoki telefondagi pastki varaq. */
  variant: 'panel' | 'sheet';
  /** Planshet: operatorlar ikki ustunda. */
  grid?: boolean;
  bulkBusy: boolean;
  /** O'tkazildi — qayta so'rovdan oldin (o'zgarish qatori uchun). */
  onMoved: (leadId: string) => void;
  onDone: (leadId: string) => void;
  onBulk: (leads: readonly TransferLeadView[], operator: QueueOperator, reason: string) => void;
  /** Yuborilganda avtomatik tanlov qotiriladi — xato bo'lib lid ro'yxatdan chiqsa ham panel o'sha lidda qoladi. */
  onPin?: (ids: string[]) => void;
  onClose?: () => void;
}

/**
 * «Boshqa operatorga o‘tkazish» (nazoratchi-qizil): tanlangan lid(lar), onlayn operatorlar (bronlari kam tepada),
 * tanaffus/oflayn izohi, o'tkazishdan keyingi sonlar, sabab va «Umida S.ga o‘tkazish». Bir nechta lid — birin-ketin.
 * Xato bo'lsa lid joyida qoladi, tanlov saqlanadi, ro'yxat darhol qayta so'raladi.
 */
export function TransferPanel({ leads, operators, operatorsLoading, queueSize, now, variant, grid = false, bulkBusy, onMoved, onDone, onBulk, onPin, onClose }: TransferPanelProps) {
  const { t } = useTranslation();
  const reasonId = useId();
  const [chosen, setChosen] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [held, setHeld] = useState<readonly TransferLeadView[]>([]);
  const transfer = useLeadTransfer({ context: 'page', queueSize, onMoved, onDone });
  const failureText = useFailureText(transfer.failure);
  // Xato paytida lid ro'yxatdan chiqib ketgan bo'lsa ham panelda qoladi.
  const shown = transfer.failure && held.length ? held : leads;
  const sheet = variant === 'sheet';
  const many = shown.length > 1;
  const targets = transferTargets(operators, shown);
  const bookings = shown.filter((lead) => lead.takesBooking).length;
  const selected = chosen === null
    ? targets.online.find((item) => fits(item, bookings)) ?? null
    : targets.online.find((item) => item.operatorId === chosen && fits(item, bookings)) ?? null;
  const pending = transfer.pending || bulkBusy;
  const preview = selected ? previewRows(t, shown, selected, operators, queueSize) : [];

  const submit = () => {
    if (!selected || pending || !shown.length) return;
    if (many) {
      onBulk(shown, selected, reason);
      return;
    }
    setHeld(shown);
    onPin?.([shown[0].id]);
    transfer.submit(shown[0], selected, reason);
  };

  const label = !selected ? t('rl.p.submitEmpty') : many ? t('rl.p.submitMany', { count: shown.length, name: selected.name }) : t('rl.p.submit', { name: selected.name });
  const single = shown[0];

  const leadBox: ReactNode = !single ? null : many ? (
    <div className={parts.leadBox}>
      <ul className={parts.leadList}>
        {shown.map((lead) => (
          <li key={lead.id}><strong>{leadNumber(lead.id)} · {lead.customerName}</strong><span>{t('rl.minutes', { duration: formatMinutes(t, lead.waitingMinutes) })}</span></li>
        ))}
      </ul>
    </div>
  ) : (
    <div className={parts.leadBox}>
      <div className={parts.leadHead} data-sheet={sheet || undefined}>
        <span className={parts.leadTitle}>{leadNumber(single.id)} · {single.customerName}</span>
        <LeadBadge lead={single} />
      </div>
      {/* Varaqda (telefon) — qatorlar ustma-ust, chiziq bilan (nazoratchi-qizil.holatlar 7). */}
      <dl className={sheet ? parts.rows : parts.facts}>
        <div><dt>{t('rl.p.product')}</dt><dd>{single.productName || '—'}</dd></div>
        {!sheet && single.createdAt ? (
          <div><dt>{t('rl.p.applied')}</dt><dd>{[tashkentClock(Date.parse(single.createdAt)), single.regionName].filter(Boolean).join(' · ')}</dd></div>
        ) : null}
        <div><dt>{t('rl.p.waiting')}</dt><dd><span className={parts.danger}>{waitText(t, single, sheet)}</span></dd></div>
        {!sheet ? <div><dt>{t('rl.p.attempts')}</dt><dd>{single.attempts}</dd></div> : null}
      </dl>
    </div>
  );

  const body = (
    <>
      {leadBox}
      <OperatorChoice
        name={`rl-operator-${variant}`}
        operators={targets.online}
        value={selected?.operatorId ?? chosen}
        onChange={(id) => { setChosen(id); transfer.clearFailure(); }}
        count={shown.length}
        bookings={bookings}
        now={now}
        limit={sheet ? 5 : undefined}
        grid={grid}
        loading={operatorsLoading}
      />
      <UnavailableNote onBreak={targets.onBreak} offline={targets.offline} />
      {preview.length ? (
        <>
          <div className={parts.divider} />
          <dl className={parts.facts}>
            {preview.map((row) => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
          </dl>
        </>
      ) : null}
      <p className={parts.note}>{t(many ? 'rl.p.noteMany' : 'rl.p.note')}</p>
      <ReasonField id={reasonId} value={reason} onChange={setReason} touch={grid || sheet} />
      {failureText ? <TransferAlert title={failureText.title} text={failureText.text} /> : null}
    </>
  );

  if (sheet) {
    return (
      <Dialog
        open
        title={many ? t('rl.p.titleMany', { count: shown.length }) : t('rl.s.title', { id: leadNumber(single?.id ?? '') })}
        description={many ? t('rl.p.selectedMany', { count: shown.length }) : t('rl.s.desc')}
        icon={<ArrowRightLeft />}
        width={480}
        locked={transfer.pending}
        onClose={() => onClose?.()}
        testId="red-transfer-sheet"
        footer={(
          <>
            <DialogCancel onClick={() => onClose?.()} disabled={transfer.pending}>{t('rl.p.cancel')}</DialogCancel>
            <DialogPrimary onClick={submit} disabled={!selected || bulkBusy} saving={transfer.pending} savingLabel={t('rl.p.saving')} shortcut={false}>{label}</DialogPrimary>
          </>
        )}
      >
        <div className={parts.stack}>{single ? body : <p className={styles.panelHint}>{t('rl.p.pick')}</p>}</div>
      </Dialog>
    );
  }

  return (
    <section className={`${styles.card} ${styles.panel}`} aria-labelledby="rl-panel" data-testid="red-transfer-panel">
      <div className={styles.panelHead}>
        <h2 id="rl-panel">{many ? t('rl.p.titleMany', { count: shown.length }) : t('rl.p.title')}</h2>
        {single ? <span>{many ? t('rl.p.selectedMany', { count: shown.length }) : t('rl.p.selected', { count: 1 })}</span> : null}
      </div>
      {single ? (
        <>
          {body}
          <button type="button" className={styles.primary} onClick={submit} disabled={!selected || pending} aria-busy={transfer.pending || undefined}>
            {transfer.pending ? <LoaderCircle className={styles.spin} aria-hidden /> : <ArrowRightLeft aria-hidden />}
            {transfer.pending ? t('rl.p.saving') : label}
          </button>
        </>
      ) : <p className={styles.panelHint}>{t('rl.p.pick')}</p>}
    </section>
  );
}
