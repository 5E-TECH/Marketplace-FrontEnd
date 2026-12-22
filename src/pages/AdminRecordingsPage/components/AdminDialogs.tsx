import { App } from 'antd';
import { isAxiosError } from 'axios';
import { CircleX, Download, FlagOff, ShieldCheck, TriangleAlert } from 'lucide-react';
import { useId, useState } from 'react';
import {
  useClearDisputeMutation,
  useDisputeSetterName,
  useDownloadRecordingMutation,
  useRecordingRetentionQuery,
} from '../../../features/adminRecordings/api/adminRecordingsQueries';
import { getApiErrorCode, getApiErrorMessage, getApiRequestId } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { formatAudioTime } from '../../../shared/ui/AudioPlayer/audioTime';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import type { CallRecord } from '../../../features/supervisor/model/supervisorTypes';
import { KEEP_DAYS, type CallView } from '../../SupervisorRecordingsPage/model/callView';
import dialog from '../../SupervisorRecordingsPage/components/DisputeDialog.module.css';
import styles from '../AdminRecordingsPage.module.css';
import { callAfterClear } from '../model/callAfterClear';

const TEXT_MAX = 500;

type Translate = ReturnType<typeof useTranslation>['t'];

/** «L-1276 · Rustam · 1-urinish». */
function recordText(t: Translate, view: CallView): string {
  return [view.title, view.call.attemptNumber ? t('nrec.p.attempt', { number: view.call.attemptNumber }) : null].filter(Boolean).join(' · ');
}

/** «14.04.2027 gacha (90 kun)» yoki nizoli — «10.01.2028 gacha (1 yil, nizoli)» (BE-52 `retention.keepUntil`). */
function keptText(t: Translate, view: CallView): string {
  if (view.keptUntil === null) return '—';
  const date = tashkentDay(view.keptUntil);
  if (view.keptByDispute) return t('arec.dl.keptDisputed', { date });
  return view.keepDays === null ? t('arec.dl.keptPlain', { date }) : t('arec.dl.keptValue', { date, days: view.keepDays });
}

/** Xato matni: 403 — ruxsat yo'q (urinish auditda), 404 — yozuv yo'q, muddati tugagan yoki qo'ng'iroq topilmadi. */
function ErrorBox({ title, text, code }: { title: string; text: string; code: string | null }) {
  const { t } = useTranslation();
  return (
    <div className={styles.errorBox} role="alert" data-testid="admin-dialog-error">
      <CircleX aria-hidden />
      <div>
        <p className={styles.errorTitle}>{title}</p>
        <p className={styles.errorText}>{text}{code ? <> {t('nrec.p.failedCode', { code })}</> : null}</p>
      </div>
    </div>
  );
}

/**
 * «Yozuvni yuklab olish» (admin-yozuvlar.holatlar «Oynalar»): faqat admin, sabab majburiy va audit jurnaliga yoziladi
 * (taklif `reason`); fayl shifrlanmagan — ogohlantirish. Muvaffaqiyat — toast «Yozuv yuklab olindi».
 */
export function DownloadDialog({ view, onClose }: { view: CallView; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const mutation = useDownloadRecordingMutation();
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const reasonId = `${useId()}-reason`;
  const { call } = view;
  const invalid = touched && !reason.trim();
  const error = mutation.error;
  const status = isAxiosError(error) ? error.response?.status : undefined;
  // BE-52: muddati tugagan yozuv — 404 `RECORDING_EXPIRED` («Yozuvning saqlash muddati tugagan»).
  const expired = getApiErrorCode(error) === 'RECORDING_EXPIRED';

  const submit = () => {
    setTouched(true);
    if (!reason.trim() || mutation.isPending) return;
    mutation.mutate({ callId: call.id, reason: reason.trim() }, {
      onSuccess: ({ reasonSaved }) => {
        // Sabab maydonini server hali bilmasa (400 → sababsiz qayta yuborildi) — fayl yuklandi, lekin sabab auditda yo'q.
        const record = [view.lead, view.call.attemptNumber ? t('nrec.p.attempt', { number: view.call.attemptNumber }) : null].filter(Boolean).join(' · ');
        notification.success({ title: t('arec.dl.toast'), description: t(reasonSaved ? 'arec.dl.toastText' : 'arec.dl.toastNoReason', { record }), placement: phone ? 'top' : 'bottomRight', duration: reasonSaved ? 5 : 8 });
        onClose();
      },
    });
  };

  return (
    <Dialog
      open
      title={t('arec.dl.title')}
      description={t('arec.dl.sub')}
      icon={<Download />}
      width={480}
      locked={mutation.isPending}
      onClose={onClose}
      testId="download-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={mutation.isPending}>{t('nrec.d.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} saving={mutation.isPending} savingLabel={t('arec.dl.saving')} icon={<Download aria-hidden />} shortcut={false}>
            {t('arec.p.download')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={dialog.box}>
        <dl className={dialog.facts}>
          <div><dt>{t('nrec.d.record')}</dt><dd>{recordText(t, view)}</dd></div>
          <div><dt>{t('arec.dl.operator')}</dt><dd>{[call.operatorName, tashkentDateTime(view.at)].filter(Boolean).join(' · ')}</dd></div>
          <div><dt>{t('arec.dl.duration')}</dt><dd>{view.seconds === null ? '—' : t('arec.dl.durationValue', { time: formatAudioTime(view.seconds) })}</dd></div>
          <div><dt>{t('nrec.d.kept')}</dt><dd>{keptText(t, view)}</dd></div>
        </dl>
      </div>

      <div>
        <div className={dialog.labelRow}><label htmlFor={reasonId}>{t('arec.dl.reason')} <span className={dialog.required} aria-hidden>*</span></label></div>
        <textarea
          id={reasonId}
          className={dialog.textarea}
          value={reason}
          maxLength={TEXT_MAX}
          required
          placeholder={t('arec.dl.reasonPlaceholder')}
          aria-invalid={invalid || undefined}
          aria-describedby={`${reasonId}-hint`}
          onChange={(event) => setReason(event.target.value)}
          data-testid="download-reason"
        />
        {invalid
          ? <p id={`${reasonId}-hint`} className={dialog.error}><CircleX aria-hidden /><span>{t('arec.dl.reasonError')}</span></p>
          : <p id={`${reasonId}-hint`} className={styles.hint}>{t('arec.dl.reasonHint')}</p>}
      </div>

      <p className={styles.warnNote}><ShieldCheck aria-hidden /><span>{t('arec.dl.warning')}</span></p>

      {error ? (
        <ErrorBox
          title={status === 403 ? t('arec.dl.denied') : status === 404 ? t('arec.dl.notReady') : t('arec.dl.failed')}
          text={status === 403
            ? t('arec.dl.deniedText')
            : expired ? getApiErrorMessage(error) : status === 404 ? t('arec.dl.notReadyText') : getApiErrorMessage(error)}
          code={status === 403 || status === 404 ? null : getApiRequestId(error)}
        />
      ) : null}
    </Dialog>
  );
}

/**
 * «Nizoni yopish» (admin-yozuvlar.holatlar «Oynalar»; BE-52 `DELETE /calls/{id}/dispute`, faqat ADMIN, SUPERADMIN):
 * belgi olib tashlanadi, yozuv odatdagi muddat bilan saqlanadi (yozuv kelgan paytdan; aniq sana server javobidan —
 * toastda). Qanday hal bo'lganini backend qabul qilmaydi — maydon yo'q; nizo tarixi audit jurnalida qoladi.
 */
export function CloseDisputeDialog({ view, onClose, onClosed }: { view: CallView; onClose: () => void; onClosed?: (call: CallRecord) => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const mutation = useClearDisputeMutation();
  const setting = useRecordingRetentionQuery();
  const { call } = view;
  const dispute = call.retention?.dispute ?? null;
  const setter = useDisputeSetterName(dispute?.reason === 'ADMIN' ? call.id : null);
  const days = setting.data?.retentionDays ?? KEEP_DAYS;
  const error = mutation.error;
  const disputeAt = dispute ? Date.parse(dispute.at) : Number.NaN;
  const who = dispute?.reason === 'ADMIN' ? setter ?? t('nrec.p.d.admin') : t('nrec.p.d.system');
  const by = dispute
    ? [who, Number.isNaN(disputeAt) ? null : `${tashkentDay(disputeAt).slice(0, 5)}, ${tashkentClock(disputeAt)}`].filter(Boolean).join(' · ')
    : '—';

  const submit = () => {
    if (mutation.isPending) return;
    mutation.mutate(call.id, {
      onSuccess: (retention) => {
        const saved = callAfterClear(call, retention);
        onClosed?.(saved);
        const keep = retention.keepUntil ? Date.parse(retention.keepUntil) : Number.NaN;
        let description: string;
        if (Number.isNaN(keep)) description = t('arec.c.toastNone', { lead: view.lead });
        else if (saved.recording === 'EXPIRED') description = t('arec.c.toastPast', { lead: view.lead });
        else description = t('arec.c.toastText', { lead: view.lead, date: tashkentDay(keep) });
        notification.success({ title: t('arec.c.toast'), description, placement: phone ? 'top' : 'bottomRight', duration: 5 });
        onClose();
      },
    });
  };

  return (
    <Dialog
      open
      title={t('arec.c.title')}
      description={t('arec.c.sub')}
      icon={<FlagOff />}
      width={480}
      locked={mutation.isPending}
      onClose={onClose}
      testId="close-dispute-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={mutation.isPending}>{t('nrec.d.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} saving={mutation.isPending} savingLabel={t('arec.c.saving')} shortcut={false}>
            {t('arec.p.closeDispute')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={dialog.box}>
        <dl className={dialog.facts}>
          <div><dt>{t('nrec.d.record')}</dt><dd>{[view.title, call.operatorName].filter(Boolean).join(' · ')}</dd></div>
          <div><dt>{t('nrec.p.disputed')}</dt><dd>{by}</dd></div>
          {dispute?.note ? <div><dt>{t('nrec.p.d.reason')}</dt><dd>{dispute.note}</dd></div> : null}
        </dl>
      </div>

      <div className={styles.warnBox} role="note">
        <TriangleAlert aria-hidden />
        <div>
          <p className={styles.warnTitle}>{t('arec.c.keptTitle')}</p>
          <p className={styles.warnText} data-testid="close-dispute-kept">{t(dispute && dispute.reason !== 'ADMIN' ? 'arec.c.keptAuto' : 'arec.c.keptText', { days })}</p>
        </div>
      </div>

      {error ? (
        <ErrorBox title={t('arec.c.failed')} text={getApiErrorMessage(error)} code={getApiErrorCode(error) ? null : getApiRequestId(error)} />
      ) : null}
    </Dialog>
  );
}
