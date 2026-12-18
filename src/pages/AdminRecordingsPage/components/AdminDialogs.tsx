import { App } from 'antd';
import { isAxiosError } from 'axios';
import { CircleX, Download, FlagOff, ShieldCheck, TriangleAlert } from 'lucide-react';
import { useId, useState } from 'react';
import { useCloseDisputeMutation, useDownloadRecordingMutation } from '../../../features/adminRecordings/api/adminRecordingsQueries';
import { getApiErrorMessage, getApiRequestId } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import { tashkentClock, tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { useNow } from '../../../shared/lib/useNow';
import { formatAudioTime } from '../../../shared/ui/AudioPlayer/audioTime';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import type { CallRecord } from '../../../features/supervisor/model/supervisorTypes';
import { KEEP_DAYS, type CallView } from '../../SupervisorRecordingsPage/model/callView';
import dialog from '../../SupervisorRecordingsPage/components/DisputeDialog.module.css';
import styles from '../AdminRecordingsPage.module.css';

const TEXT_MAX = 500;
const DAY = 24 * 60 * 60 * 1000;

type Translate = ReturnType<typeof useTranslation>['t'];

/** «L-1276 · Rustam · 1-urinish». */
function recordText(t: Translate, view: CallView): string {
  return [view.title, view.call.attemptNumber ? t('nrec.p.attempt', { number: view.call.attemptNumber }) : null].filter(Boolean).join(' · ');
}

/** «14.04.2027 gacha (90 kun)» yoki nizoli — «10.01.2028 gacha (1 yil, nizoli)». */
function keptText(t: Translate, view: CallView): string {
  if (view.keptUntil === null) return '—';
  return t(view.disputed ? 'arec.dl.keptDisputed' : 'arec.dl.keptValue', { date: tashkentDay(view.keptUntil) });
}

/** Xato matni: 403 — ruxsat yo'q (urinish auditda), 404 — yozuv yo'q yoki taklif endpoint serverda hali yo'q. */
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
          text={status === 403 ? t('arec.dl.deniedText') : status === 404 ? t('arec.dl.notReadyText') : getApiErrorMessage(error)}
          code={status === 403 || status === 404 ? null : getApiRequestId(error)}
        />
      ) : null}
    </Dialog>
  );
}

/**
 * «Nizoni yopish» [taklif] (admin-yozuvlar.holatlar «Oynalar»): qanday hal bo'lgani majburiy; belgi olib tashlanadi,
 * saqlash muddati qo'ng'iroqdan 90 kunga qaytadi. Taklif `POST /calls/{id}/dispute/close` — 404/405 da «serverda hali yo'q».
 */
export function CloseDisputeDialog({ view, onClose, onClosed }: { view: CallView; onClose: () => void; onClosed?: (call: CallRecord) => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const mutation = useCloseDisputeMutation();
  const now = useNow();
  const [resolution, setResolution] = useState('');
  const [touched, setTouched] = useState(false);
  const fieldId = `${useId()}-resolution`;
  const { call } = view;
  const dispute = call.dispute ?? null;
  const invalid = touched && !resolution.trim();
  const date = tashkentDay(view.at + KEEP_DAYS * DAY);
  const error = mutation.error;
  const status = isAxiosError(error) ? error.response?.status : undefined;
  const disputeAt = dispute ? Date.parse(dispute.at) : Number.NaN;
  const by = dispute
    ? [shortPersonName(dispute.by) || dispute.by, Number.isNaN(disputeAt) ? null : `${tashkentDay(disputeAt).slice(0, 5)}, ${tashkentClock(disputeAt)}`].filter(Boolean).join(' · ')
    : '—';

  const submit = () => {
    setTouched(true);
    if (!resolution.trim() || mutation.isPending) return;
    mutation.mutate({ callId: call.id, resolution: resolution.trim() }, {
      onSuccess: (saved) => {
        onClosed?.(saved);
        notification.success({ title: t('arec.c.toast'), description: t('arec.c.toastText', { lead: view.lead, date }), placement: phone ? 'top' : 'bottomRight', duration: 5 });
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
        </dl>
      </div>

      <div>
        <div className={dialog.labelRow}><label htmlFor={fieldId}>{t('arec.c.resolution')} <span className={dialog.required} aria-hidden>*</span></label></div>
        <textarea
          id={fieldId}
          className={dialog.textarea}
          value={resolution}
          maxLength={TEXT_MAX}
          required
          placeholder={t('arec.c.placeholder')}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? `${fieldId}-error` : undefined}
          onChange={(event) => setResolution(event.target.value)}
          data-testid="close-dispute-resolution"
        />
        {invalid ? <p id={`${fieldId}-error`} className={dialog.error}><CircleX aria-hidden /><span>{t('arec.c.error')}</span></p> : null}
      </div>

      <div className={styles.warnBox} role="note">
        <TriangleAlert aria-hidden />
        <div>
          <p className={styles.warnTitle}>{t('arec.c.keptTitle')}</p>
          <p className={styles.warnText}>{t(view.at + KEEP_DAYS * DAY < now ? 'arec.c.keptPast' : 'arec.c.keptText', { date })}</p>
        </div>
      </div>

      {error ? (
        <ErrorBox
          title={t('arec.c.failed')}
          text={status === 404 || status === 405 ? t('arec.c.notReady') : getApiErrorMessage(error)}
          code={status === 404 || status === 405 ? null : getApiRequestId(error)}
        />
      ) : null}
    </Dialog>
  );
}
