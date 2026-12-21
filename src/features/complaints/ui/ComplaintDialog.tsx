import axios from 'axios';
import { ChevronDown, CircleX, Info, MessageSquareWarning, Send, TriangleAlert } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { getApiErrorMessage, isTimeoutError } from '../../../shared/api/apiError';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { useCreativesQuery } from '../../adminProducts/api/adminProductsQueries';
import { useCreateComplaintMutation } from '../api/complaintsQueries';
import { complaintDraftErrors, createComplaintBody, WORDS_MAX, type ComplaintTarget } from '../lib/complaintRules';
import { AD_CHANNELS, ADMIN_SOURCES, COMPLAINT_REASONS, type Complaint, type ComplaintDraft } from '../model/complaintTypes';
import styles from './ComplaintDialog.module.css';

export interface ComplaintSummaryRow {
  label: string;
  value: ReactNode;
  note?: string;
}

interface ComplaintDialogProps {
  target: ComplaintTarget;
  /** «Aziza · lid L-1284 · Simsiz quloqchinlar». */
  subtitle: string;
  /** «Shikoyatga o'zi qo'shiladi» bloki: lid, manba, qo'ng'iroq, yubordi. */
  summary: readonly ComplaintSummaryRow[];
  /** Admin yozadi: manba (nazoratchi/admin yoki sayt formasi) va lid mahsulotining kreativi tanlanadi. */
  admin?: boolean;
  productId?: string | null;
  /** Shikoyat yozib bo'lmaydi (sayt lidi — sotuvchisiz): sabab ko'rsatiladi, yuborish yopiq. */
  blocked?: string | null;
  onClose: () => void;
  onSent: (complaint: Complaint) => void;
  testId?: string;
}

const EMPTY: ComplaintDraft = { reason: null, channel: '', words: '' };

/**
 * «Mijoz shikoyati» oynasi (operator-shikoyat, 520 px; telefonda pastdan varaq): sabab (majburiy), reklama joyi va
 * mijoz so'zlari (ixtiyoriy; «Boshqa» — so'zlar majburiy), «Shikoyatga o'zi qo'shiladi» bloki. Yuborilmasa — matn
 * saqlanib qoladi, «Qayta yuborish». Lid natijasiga tegmaydi.
 */
export function ComplaintDialog({ target, subtitle, summary, admin = false, productId = null, blocked = null, onClose, onSent, testId = 'complaint-dialog' }: ComplaintDialogProps) {
  const { t } = useTranslation();
  const create = useCreateComplaintMutation();
  const creatives = useCreativesQuery(admin && productId ? productId : undefined);
  const [draft, setDraft] = useState<ComplaintDraft>(() => (admin ? { ...EMPTY, source: 'SUPERVISOR', creativeId: '' } : EMPTY));
  const ids = { channel: useId(), words: useId(), wordsError: useId(), source: useId(), creative: useId() };
  const errors = complaintDraftErrors(draft);
  // «Boshqa» tanlanib so'zlar yozilmasa — maydon xatosi darhol, yuborish o'chiq (holatlar 2-kadr).
  const wordsError = errors.words;
  const canSend = !errors.reason && !errors.words && !blocked;
  const failed = create.isError ? create.error : null;
  const networkFailed = failed !== null && ((axios.isAxiosError(failed) && !failed.response) || isTimeoutError(failed));
  const update = (patch: Partial<ComplaintDraft>) => setDraft((current) => ({ ...current, ...patch }));

  const send = () => {
    if (!canSend || create.isPending) return;
    create.mutate(createComplaintBody(target, draft, admin), { onSuccess: onSent });
  };

  return (
    <Dialog
      open
      title={t('cmp.dlg.title')}
      description={subtitle}
      icon={<MessageSquareWarning />}
      tone="warning"
      width={520}
      locked={create.isPending}
      onClose={onClose}
      testId={testId}
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={create.isPending}>{t('cmp.dlg.cancel')}</DialogCancel>
          <DialogPrimary onClick={send} disabled={!canSend} saving={create.isPending} savingLabel={t('cmp.dlg.sending')} icon={<Send aria-hidden />} shortcut={false}>
            {failed ? t('cmp.dlg.resend') : t('cmp.dlg.send')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={styles.body}>
        {failed ? (
          <div className={styles.error} role="alert" data-testid="complaint-error">
            <CircleX aria-hidden />
            <div>
              <p className={styles.errorTitle}>{t('cmp.dlg.errorTitle')}</p>
              <p>{networkFailed ? t('cmp.dlg.errorNetwork') : `${getApiErrorMessage(failed)} ${t('cmp.dlg.errorKept')}`}</p>
            </div>
          </div>
        ) : null}
        {blocked ? (
          <div className={styles.warn} role="note" data-testid="complaint-blocked">
            <TriangleAlert aria-hidden />
            <p>{blocked}</p>
          </div>
        ) : null}
        <p className={styles.info}><Info aria-hidden /><span>{admin ? t('cmp.dlg.infoAdmin') : t('cmp.dlg.info')}</span></p>

        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>{t('cmp.dlg.reason')} <span className={styles.required} aria-hidden>*</span></legend>
          <div className={styles.reasons}>
            {COMPLAINT_REASONS.map((reason) => (
              <label key={reason} className={styles.reason} data-checked={draft.reason === reason || undefined}>
                <input type="radio" name="complaint-reason" value={reason} checked={draft.reason === reason} onChange={() => update({ reason })} />
                <span className={styles.reasonText}>
                  <span className={styles.reasonTitle}>{t(`cmp.reason.${reason}` as TranslationKey)}</span>
                  <span className={styles.reasonHint}>{t(`cmp.reason.${reason}.hint` as TranslationKey)}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {admin ? (
          <div className={styles.row2}>
            <div className={styles.field}>
              <div className={styles.labelRow}><label htmlFor={ids.source}>{t('cmp.dlg.source')}</label></div>
              <span className={styles.selectWrap}>
                <select id={ids.source} value={draft.source} onChange={(event) => update({ source: event.target.value as ComplaintDraft['source'] })}>
                  {ADMIN_SOURCES.map((source) => <option key={source} value={source}>{t(`cmp.source.${source}`)}</option>)}
                </select>
                <ChevronDown aria-hidden />
              </span>
            </div>
            <div className={styles.field}>
              <div className={styles.labelRow}><label htmlFor={ids.creative}>{t('cmp.dlg.creative')}</label><span className={styles.optional}>{t('cmp.dlg.optional')}</span></div>
              <span className={styles.selectWrap}>
                <select id={ids.creative} value={draft.creativeId} onChange={(event) => update({ creativeId: event.target.value })} disabled={!creatives.data?.length}>
                  <option value="">{t('cmp.dlg.creativeNone')}</option>
                  {(creatives.data ?? []).map((creative, index) => (
                    <option key={creative.id} value={creative.id}>{t(creative.type === 'VIDEO' ? 'cmp.dlg.creativeVideo' : 'cmp.dlg.creativeImage', { n: index + 1, id: creative.id })}</option>
                  ))}
                </select>
                <ChevronDown aria-hidden />
              </span>
            </div>
          </div>
        ) : null}

        <div className={styles.field}>
          <div className={styles.labelRow}><label htmlFor={ids.channel}>{t('cmp.dlg.channel')}</label><span className={styles.optional}>{t('cmp.dlg.optional')}</span></div>
          <span className={styles.selectWrap}>
            <select id={ids.channel} value={draft.channel} onChange={(event) => update({ channel: event.target.value as ComplaintDraft['channel'] })}>
              <option value="">{t('cmp.dlg.channelPick')}</option>
              {AD_CHANNELS.map((channel) => <option key={channel} value={channel}>{t(`cmp.channel.${channel}`)}</option>)}
            </select>
                <ChevronDown aria-hidden />
          </span>
        </div>

        <div className={styles.field}>
          <div className={styles.labelRow}>
            <label htmlFor={ids.words}>
              {t('cmp.dlg.words')}
              {draft.reason === 'OTHER' ? <> <span className={styles.required} aria-hidden>*</span></> : null}
            </label>
            {draft.reason === 'OTHER' ? null : <span className={styles.optional}>{t('cmp.dlg.optional')}</span>}
          </div>
          <textarea
            id={ids.words}
            className={styles.textarea}
            value={draft.words}
            placeholder={t('cmp.dlg.wordsPlaceholder')}
            aria-invalid={wordsError ? true : undefined}
            aria-required={draft.reason === 'OTHER' || undefined}
            aria-describedby={wordsError ? ids.wordsError : undefined}
            onChange={(event) => update({ words: event.target.value })}
          />
          {wordsError ? (
            <p id={ids.wordsError} className={styles.fieldError}><CircleX aria-hidden />{wordsError === 'wordsRequired' ? t('cmp.dlg.wordsRequired') : t('cmp.dlg.wordsTooLong', { max: WORDS_MAX })}</p>
          ) : (
            <p className={styles.hint}>{t('cmp.dlg.wordsHint')}</p>
          )}
        </div>

        <div className={styles.summary} data-testid="complaint-summary">
          <p className={styles.summaryTitle}>{t('cmp.dlg.auto')}</p>
          <dl>
            {summary.map((row) => (
              <div key={row.label}>
                <dt>{row.label}</dt>
                <dd>{row.value}{row.note ? <span className={styles.summaryNote}>{row.note}</span> : null}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </Dialog>
  );
}
