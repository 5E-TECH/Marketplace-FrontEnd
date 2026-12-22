import { App } from 'antd';
import { ChevronDown, CircleX, Flag } from 'lucide-react';
import { useId, useState } from 'react';
import type { AdminLeadCard } from '../../../features/adminLeads/model/adminLeadTypes';
import { useSetDisputeMutation } from '../../../features/adminRecordings/api/adminRecordingsQueries';
import { disputeNoteOf, disputeTextMax } from '../../../features/adminRecordings/lib/disputeNote';
import { DISPUTE_KINDS, type CallRecord, type DisputeKind } from '../../../features/supervisor/model/supervisorTypes';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { useNow } from '../../../shared/lib/useNow';
import { formatAudioTime } from '../../../shared/ui/AudioPlayer/audioTime';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { statusKey } from '../../../shared/ui/StatusBadge/statusConfig';
import { disputedKeptUntil, type CallView } from '../model/callView';
import styles from './DisputeDialog.module.css';

interface DisputeDialogProps {
  view: CallView;
  card: AdminLeadCard | null;
  onClose: () => void;
  /** Belgilangan yozuv (server javobidagi `retention` bilan) — ro'yxat yangilanguncha pleyerda shu ko'rsatiladi. */
  onSaved?: (call: CallRecord) => void;
}

/**
 * «Nizoli deb belgilash» (admin-yozuvlar.holatlar «Oynalar»; faqat ADMIN, SUPERADMIN — nazoratchiga backend 403):
 * yozuv, qo'ng'iroq va buyurtma; nizo turi va izoh majburiy — backendga bitta izoh bo'lib boradi
 * (BE-52 `PUT /calls/{id}/dispute {note}`, audit `call.recording.dispute.set`). Belgilangandan keyin yozuv shu paytdan
 * 1 yil saqlanadi (oddiy muddat kechroq bo'lsa — u); aniq sana server javobidan.
 */
export function DisputeDialog({ view, card, onClose, onSaved }: DisputeDialogProps) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const now = useNow();
  const mutation = useSetDisputeMutation();
  const [kind, setKind] = useState<DisputeKind | ''>('');
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const baseId = useId();
  const kindId = `${baseId}-kind`;
  const reasonId = `${baseId}-reason`;
  const { call } = view;
  const invalidKind = touched && !kind;
  const invalidReason = touched && !reason.trim();
  const oldKept = view.keptUntil === null ? null : tashkentDay(view.keptUntil);
  const newKept = tashkentDay(disputedKeptUntil(view, now));
  const kindLabel = (value: DisputeKind) => t(`nrec.d.kind.${value}`);
  const textMax = disputeTextMax(DISPUTE_KINDS.map(kindLabel));
  const order = card?.order ?? null;
  const leadStatus = view.result ? t(statusKey('lead', view.result)) : null;
  let orderText: string | null = null;
  if (order) {
    orderText = order.status === 'CONFIRMED'
      ? `${t(statusKey('order', 'CONFIRMED'))} · ${tashkentDay(order.createdAt)}`
      : [leadStatus, t(statusKey('order', order.status))].filter(Boolean).join(' → ');
  }

  const submit = () => {
    setTouched(true);
    if (!kind || !reason.trim() || mutation.isPending) return;
    mutation.mutate({ callId: call.id, note: disputeNoteOf(kindLabel(kind), reason) }, {
      onSuccess: (retention) => {
        onSaved?.({ ...call, retention });
        const kept = retention.keepUntil ? tashkentDay(retention.keepUntil) : newKept;
        notification.success({ title: t('nrec.d.toast'), description: t('arec.d.toastText', { lead: view.lead, date: kept }), placement: phone ? 'top' : 'bottomRight', duration: 5 });
        onClose();
      },
      onError: (error) => {
        notification.error({ title: t('nrec.d.failed'), description: getApiErrorMessage(error), placement: phone ? 'top' : 'bottomRight' });
      },
    });
  };

  return (
    <Dialog
      open
      title={t('nrec.d.title')}
      description={t('nrec.d.sub')}
      icon={<Flag />}
      tone="danger"
      width={480}
      locked={mutation.isPending}
      onClose={onClose}
      testId="dispute-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={mutation.isPending}>{t('nrec.d.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} saving={mutation.isPending} savingLabel={t('nrec.d.saving')} icon={<Flag aria-hidden />} shortcut={false}>
            {t('nrec.p.dispute')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={styles.box}>
        <dl className={styles.facts}>
          <div><dt>{t('nrec.d.record')}</dt><dd>{[view.title, call.operatorName].filter(Boolean).join(' · ')}</dd></div>
          <div><dt>{t('nrec.d.call')}</dt><dd>{[tashkentDateTime(view.at), view.seconds === null ? null : formatAudioTime(view.seconds)].filter(Boolean).join(' · ')}</dd></div>
          {orderText ? <div><dt>{t('nrec.d.order')}</dt><dd>{orderText}</dd></div> : null}
        </dl>
      </div>

      <div>
        <div className={styles.labelRow}><label htmlFor={kindId}>{t('nrec.d.kind')} <span className={styles.required} aria-hidden>*</span></label></div>
        <div className={styles.select} data-invalid={invalidKind || undefined} data-empty={!kind || undefined}>
          <select
            id={kindId}
            value={kind}
            required
            aria-invalid={invalidKind || undefined}
            aria-describedby={invalidKind ? `${kindId}-error` : undefined}
            onChange={(event) => setKind(event.target.value as DisputeKind | '')}
            data-testid="dispute-kind"
          >
            <option value="" disabled>{t('nrec.d.kindPlaceholder')}</option>
            {DISPUTE_KINDS.map((value) => <option key={value} value={value}>{kindLabel(value)}</option>)}
          </select>
          <ChevronDown aria-hidden />
        </div>
        {invalidKind ? <p id={`${kindId}-error`} className={styles.error}><CircleX aria-hidden /><span>{t('nrec.d.kindError')}</span></p> : null}
      </div>

      <div>
        <div className={styles.labelRow}><label htmlFor={reasonId}>{t('nrec.d.reason')} <span className={styles.required} aria-hidden>*</span></label></div>
        <textarea
          id={reasonId}
          className={styles.textarea}
          value={reason}
          maxLength={textMax}
          required
          placeholder={t('nrec.d.reasonPlaceholder')}
          aria-invalid={invalidReason || undefined}
          aria-describedby={invalidReason ? `${reasonId}-error` : undefined}
          onChange={(event) => setReason(event.target.value)}
          data-testid="dispute-reason"
        />
        {invalidReason ? <p id={`${reasonId}-error`} className={styles.error}><CircleX aria-hidden /><span>{t('nrec.d.reasonError')}</span></p> : null}
      </div>

      <div className={styles.box}>
        <p className={styles.boxTitle}>{t('nrec.d.after')}</p>
        <dl className={styles.facts} data-wide>
          <div>
            <dt>{t('nrec.d.kept')}</dt>
            <dd>
              {oldKept ? `${oldKept} → ` : null}{newKept}
              <span className={styles.sub}>{t('nrec.d.keptSub')}</span>
            </dd>
          </div>
          <div><dt>{t('nrec.d.sees')}</dt><dd>{t('nrec.d.seesValue')}</dd></div>
        </dl>
      </div>
    </Dialog>
  );
}
