import { useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import { CircleX, TriangleAlert } from 'lucide-react';
import { useId, useRef, useState, type FormEvent } from 'react';
import { getApiErrorCode, getApiErrorMessage, getApiErrorStatus } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { getComplaint } from '../../../features/complaints/api/complaintsApi';
import { complaintKeys, useCloseComplaintMutation } from '../../../features/complaints/api/complaintsQueries';
import { closeComplaintBody, closeDraftErrors, setNoMeasure, toggleMeasure, type CloseError } from '../../../features/complaints/lib/complaintRules';
import { COMPLAINT_LIMITS, COMPLAINT_MEASURES, type CloseDraft, type Complaint } from '../../../features/complaints/model/complaintTypes';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import styles from '../AdminComplaintsPage.module.css';

const EMPTY: CloseDraft = { measures: [], noMeasure: false, comment: '' };

/**
 * Yopish (TC2, TC4): chora — bir yoki bir nechtasi YOKI ongli «Chorasiz yopish» (tanlanmasa yopilmaydi), izoh majburiy
 * (≤ 1000). Tekshiruv yuborishdan oldin — so'rov ketmaydi. «Kreativni o'chirish» faqat kreativ bog'langan shikoyatda.
 * 502: kreativ o'chmasa shikoyat ochiq qoladi; akkaunt bloklanmasa shikoyat yopilgan bo'ladi — holat qayta o'qiladi.
 */
export function CloseForm({ complaint, phone, onAct }: { complaint: Complaint; phone: boolean; onAct?: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const client = useQueryClient();
  const close = useCloseComplaintMutation();
  const [draft, setDraft] = useState<CloseDraft>(EMPTY);
  const [tried, setTried] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const ids = { choice: useId(), comment: useId(), commentError: useId(), counter: useId() };
  const commentRef = useRef<HTMLTextAreaElement>(null);
  const choiceRef = useRef<HTMLFieldSetElement>(null);
  const errors = closeDraftErrors(draft, complaint);
  const visible = (error: CloseError) => errors.includes(error) && (tried || error === 'commentTooLong' || error === 'creativeMissing');
  const choiceError = visible('choiceRequired') ? 'choiceRequired' : visible('creativeMissing') ? 'creativeMissing' : null;
  const commentError = visible('commentRequired') ? 'commentRequired' : visible('commentTooLong') ? 'commentTooLong' : null;
  const placement = phone ? 'top' : 'bottomRight';
  // BE-137: sotuvchiga bog'lanmagan (saytdan) shikoyatda chora qo'llanmaydi — backend 400 COMPLAINT_MEASURE_NOT_APPLICABLE.
  const noAffiliate = !complaint.affiliateId;
  const length = draft.comment.trim().length;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    setServerError(null);
    if (close.isPending) return;
    if (errors.length) {
      if (errors.includes('choiceRequired') || errors.includes('creativeMissing')) choiceRef.current?.querySelector<HTMLInputElement>('input:not(:disabled)')?.focus();
      else commentRef.current?.focus();
      return;
    }
    onAct?.();
    close.mutate({ id: complaint.id, body: closeComplaintBody(draft) }, {
      onSuccess: (closed) => {
        notification.success({
          key: `complaint-closed-${closed.id}`,
          title: t('cmp.toast.closed'),
          description: t(closed.measures.length ? 'cmp.toast.closedMeasures' : 'cmp.toast.closedText', { id: closed.id }),
          placement,
          duration: 5,
        });
      },
      onError: (error) => {
        const message = getApiErrorMessage(error);
        if (getApiErrorCode(error) === 'COMPLAINT_STATUS_CONFLICT') {
          notification.warning({ key: `complaint-conflict-${complaint.id}`, title: t('cmp.toast.conflict'), description: message, placement, duration: 6 });
          return;
        }
        if (getApiErrorStatus(error) === 502) {
          // Akkaunt bloklanmadi — shikoyat baribir yopilgan; kreativ o'chmadi — ochiq qoldi. Holatni serverdan bilamiz.
          void getComplaint(complaint.id).then((fresh) => {
            client.setQueryData(complaintKeys.detail(fresh.id), fresh);
            if (fresh.status === 'CLOSED') notification.warning({ key: `complaint-partial-${fresh.id}`, title: t('cmp.toast.partial'), description: message, placement, duration: 0 });
            else setServerError(message);
          }, () => setServerError(message));
          return;
        }
        setServerError(message);
      },
    });
  };

  return (
    <form className={styles.closeForm} onSubmit={submit} noValidate data-testid="complaint-close-form">
      <fieldset ref={choiceRef} className={styles.options} aria-describedby={choiceError ? ids.choice : undefined} aria-invalid={choiceError ? true : undefined}>
        <legend>{t('cmp.close.measures')} <span className={ui.required} aria-hidden>*</span></legend>
        {COMPLAINT_MEASURES.map((measure) => {
          const off = noAffiliate || (measure === 'REMOVE_CREATIVE' && !complaint.creativeId);
          const checked = draft.measures.includes(measure);
          return (
            <label key={measure} className={styles.option} data-selected={checked || undefined} data-disabled={off || undefined} data-danger={measure === 'BLOCK_AFFILIATE' || undefined}>
              <input type="checkbox" checked={checked} disabled={off || close.isPending} onChange={() => setDraft((current) => toggleMeasure(current, measure))} data-testid={`measure-${measure}`} />
              <span className={styles.optionText}>
                <span>{t(`cmp.m.${measure}`)}</span>
                <span>{noAffiliate ? t('cmp.m.noAffiliate') : off ? t('cmp.m.REMOVE_CREATIVE.off') : t(`cmp.m.${measure}.hint`)}</span>
              </span>
            </label>
          );
        })}
        <span className={styles.or} aria-hidden>{t('cmp.close.or')}</span>
        <label className={styles.option} data-selected={draft.noMeasure || undefined}>
          <input type="checkbox" checked={draft.noMeasure} disabled={close.isPending} onChange={(event) => setDraft((current) => setNoMeasure(current, event.target.checked))} data-testid="measure-none" />
          <span className={styles.optionText}>
            <span>{t('cmp.m.none')}</span>
            <span>{t('cmp.m.none.hint')}</span>
          </span>
        </label>
        {choiceError ? <p id={ids.choice} className={ui.fieldError} role="alert"><CircleX aria-hidden />{t(`cmp.close.err.${choiceError}`)}</p> : null}
      </fieldset>

      {draft.measures.includes('BLOCK_AFFILIATE') ? (
        <div className={ui.warnNote} role="note">
          <TriangleAlert aria-hidden />
          <p>{t('cmp.close.blockWarn')}</p>
        </div>
      ) : null}

      <div className={ui.field}>
        <div className={ui.labelRow}>
          <label htmlFor={ids.comment}>{t('cmp.close.comment')} <span className={ui.required} aria-hidden>*</span></label>
          <span id={ids.counter} className={styles.counter} data-over={length > COMPLAINT_LIMITS.comment || undefined}>{t('cmp.close.counter', { n: length, max: COMPLAINT_LIMITS.comment })}</span>
        </div>
        <textarea
          ref={commentRef}
          id={ids.comment}
          className={ui.textarea}
          value={draft.comment}
          placeholder={t('cmp.close.commentPlaceholder')}
          aria-required
          aria-invalid={commentError ? true : undefined}
          aria-describedby={[commentError ? ids.commentError : null, ids.counter].filter(Boolean).join(' ')}
          disabled={close.isPending}
          onChange={(event) => setDraft((current) => ({ ...current, comment: event.target.value }))}
          data-testid="complaint-comment"
        />
        {commentError ? (
          <p id={ids.commentError} className={ui.fieldError} role="alert"><CircleX aria-hidden />{t(`cmp.close.err.${commentError}`, { max: COMPLAINT_LIMITS.comment })}</p>
        ) : (
          <p className={styles.fieldHint}>{t('cmp.close.commentHint')}</p>
        )}
      </div>

      {serverError ? (
        <div className={ui.alert} role="alert" data-testid="complaint-close-error">
          <CircleX aria-hidden />
          <p><strong>{t('cmp.close.failed')}</strong> {serverError}</p>
        </div>
      ) : null}

      <button type="submit" className={`${ui.btn} ${ui.primary} ${styles.submit}`} disabled={close.isPending} aria-busy={close.isPending || undefined} data-testid="complaint-close">
        {close.isPending ? t('cmp.close.saving') : t('cmp.close.submit')}
      </button>
    </form>
  );
}
