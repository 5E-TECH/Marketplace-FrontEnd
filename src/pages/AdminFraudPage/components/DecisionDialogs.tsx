import { Ban, CircleMinus, CirclePause, CircleX, LockOpen } from 'lucide-react';
import { useId, useState } from 'react';
import { streamCodeOf } from '../../../features/adminFraud/lib/fraudLogic';
import type { FraudIncidentDetail } from '../../../features/adminFraud/model/fraudTypes';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import styles from './IncidentPanel.module.css';

interface ConfirmProps {
  detail: FraudIncidentDetail;
  affiliate: string;
  reason: string;
  phone: boolean;
  saving: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

function Bullets({ items }: { items: readonly string[] }) {
  return (
    <ul className={styles.bullets}>
      {items.map((item) => <li key={item}><span aria-hidden />{item}</li>)}
    </ul>
  );
}

function ReasonBox({ reason }: { reason: string }) {
  const { t } = useTranslation();
  return (
    <div className={styles.box}>
      <p className={styles.boxTitle}>{t('fr.dec.reason')}</p>
      <p className={styles.boxText}>{reason}</p>
    </div>
  );
}

/** «Sahifa m5t8kd to‘xtatilsinmi?» — xavfli amal tasdig'i (BT 2.3 14-qoida). */
export function StopDialog({ detail, affiliate, reason, phone, saving, onCancel, onConfirm }: ConfirmProps) {
  const { t } = useTranslation();
  const code = streamCodeOf(detail) ?? '—';
  const bracket = <span className={styles.bracket}>{phone ? t('fr.dlg.stop.qPhone') : t('fr.dlg.stop.q')}</span>;
  const [before, after] = (phone ? t('fr.dlg.stop.descPhone') : t('fr.dlg.stop.desc')).split('{q}');
  const bullets = phone
    ? [t('fr.dlg.stop.b1Phone'), t('fr.dlg.stop.b2Phone'), t('fr.dlg.stop.b3Phone')]
    : [t('fr.dlg.stop.b1'), t('fr.dlg.stop.b2'), t('fr.dlg.stop.b3'), t('fr.dlg.stop.b4', { name: affiliate })];
  return (
    <Dialog
      open
      title={t('fr.dlg.stop.title', { code })}
      description={<>{before}{bracket}{after}</>}
      icon={<CirclePause />}
      tone="danger"
      locked={saving}
      onClose={onCancel}
      testId="fraud-stop-dialog"
      footer={(
        <>
          <DialogCancel onClick={onCancel} disabled={saving}>{t('fr.dlg.cancel')}</DialogCancel>
          <DialogPrimary onClick={onConfirm} saving={saving} savingLabel={t('fr.dec.saving')} shortcut={false} danger icon={<CirclePause />}>
            {t('fr.dec.submit.STOP_STREAM')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={styles.dialogBody} role="alertdialog" aria-label={t('fr.dlg.stop.title', { code })}>
        <Bullets items={bullets} />
        <ReasonBox reason={reason} />
      </div>
    </Dialog>
  );
}

/** «Diyor S. bloklansinmi?» — jazoning 3-qadami. */
export function BlockDialog({ detail, affiliate, reason, saving, onCancel, onConfirm }: ConfirmProps) {
  const { t } = useTranslation();
  const streams = detail.affiliateStreams ?? null;
  const amount = detail.affiliateHeldAmount;
  return (
    <Dialog
      open
      title={t('fr.dlg.block.title', { name: affiliate })}
      description={t('fr.dlg.block.desc')}
      icon={<Ban />}
      tone="danger"
      locked={saving}
      onClose={onCancel}
      testId="fraud-block-dialog"
      footer={(
        <>
          <DialogCancel onClick={onCancel} disabled={saving}>{t('fr.dlg.cancel')}</DialogCancel>
          <DialogPrimary onClick={onConfirm} saving={saving} savingLabel={t('fr.dec.saving')} shortcut={false} danger icon={<Ban />}>
            {t('fr.dec.submit.BLOCK_AFFILIATE')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={styles.dialogBody} role="alertdialog" aria-label={t('fr.dlg.block.title', { name: affiliate })}>
        <Bullets
          items={[
            streams && streams.length ? t('fr.dlg.block.b1', { count: streams.length, codes: streams.join(', ') }) : t('fr.dlg.block.b1Plain'),
            t('fr.dlg.block.b2', { name: affiliate }),
            typeof amount === 'number' ? t('fr.dlg.block.b3', { name: affiliate, amount: formatMoney(amount) }) : t('fr.dlg.block.b3Plain'),
          ]}
        />
        <ReasonBox reason={reason} />
      </div>
    </Dialog>
  );
}

interface DismissProps {
  detail: FraudIncidentDetail;
  affiliate: string;
  held: boolean;
  phone: boolean;
  ruleLabel: string;
  saving: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}

/** «Hodisani asossiz deb yopish»: sabab majburiy; ushlangan haq bo'lsa — ushlov olinishi haqida. */
export function DismissDialog({ detail, affiliate, held, phone, ruleLabel, saving, onCancel, onConfirm }: DismissProps) {
  const { t } = useTranslation();
  const reasonId = useId();
  const errorId = useId();
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const invalid = touched && !reason.trim();
  const lead = detail.leadId ? leadNumber(detail.leadId) : null;
  const description = phone ? ruleLabel : [ruleLabel, detail.affiliateId ? affiliate : null, lead].filter(Boolean).join(' · ');
  const submit = () => {
    setTouched(true);
    if (!reason.trim() || saving) return;
    onConfirm(reason.trim());
  };
  return (
    <Dialog
      open
      title={t('fr.dlg.dismiss.title')}
      description={description}
      icon={<CircleMinus />}
      tone="action"
      locked={saving}
      onClose={onCancel}
      testId="fraud-dismiss-dialog"
      footer={(
        <>
          <DialogCancel onClick={onCancel} disabled={saving}>{t('fr.dlg.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} saving={saving} savingLabel={t('fr.dec.saving')} shortcut={false}>
            {t('fr.dec.submit.DISMISS')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={styles.dialogBody}>
        {held && lead ? (
          <div className={styles.releaseNote} role="status">
            <LockOpen aria-hidden />
            <div>
              <p><strong>{phone ? t('fr.dlg.dismiss.heldPhone') : t('fr.dlg.dismiss.held', { lead })}</strong></p>
              <p>{phone ? [lead, affiliate].join(' · ') : t('fr.dlg.dismiss.heldText')}</p>
            </div>
          </div>
        ) : null}
        <div className={ui.field}>
          <div className={ui.labelRow}>
            <label htmlFor={reasonId}>{t('fr.dec.reason')} <span className={ui.required} aria-hidden>*</span></label>
          </div>
          <textarea
            id={reasonId}
            className={ui.textarea}
            data-tall
            value={reason}
            maxLength={500}
            placeholder={t('fr.dlg.dismiss.placeholder')}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? errorId : undefined}
            autoFocus
            onChange={(event) => setReason(event.target.value)}
          />
          {invalid ? <p id={errorId} className={ui.fieldError}><CircleX aria-hidden /><span>{t('fr.dec.reasonRequired')}</span></p> : null}
        </div>
      </div>
    </Dialog>
  );
}
