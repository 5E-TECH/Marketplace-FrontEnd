import { App } from 'antd';
import { isAxiosError } from 'axios';
import { CircleAlert, Clock, Eye, FilePen, Info, LoaderCircle, MessageSquareOff, RotateCcw, Send, SlidersHorizontal } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { useUpsellCandidatesQuery } from '../../../features/adminProducts/api/adminProductsQueries';
import { usePreviewBroadcastMutation, useSendBroadcastMutation } from '../../../features/broadcasts/api/broadcastApi';
import {
  BROADCAST_LIMITS,
  EXTRA_CHANNELS,
  draftErrors,
  emptyDraft,
  hasDraftContent,
  removeBroadcastDraft,
  sameInput,
  saveBroadcastDraft,
  segmentFromForm,
  segmentErrors,
  toBroadcastInput,
} from '../../../features/broadcasts/lib/broadcastRules';
import { channelsText, segmentParts, segmentText } from '../../../features/broadcasts/lib/broadcastText';
import type { BroadcastChannel, BroadcastDraft, BroadcastInput, BroadcastPreview } from '../../../features/broadcasts/model/broadcastTypes';
import { AnnouncementPreview } from '../../../features/notifications/ui/NotificationPanel/AnnouncementPreview';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { SearchSelect } from '../../../shared/ui/SearchSelect/SearchSelect';
import styles from '../AdminBroadcastsPage.module.css';
import { SegmentDialog } from './SegmentDialog';
import { SendDialog } from './SendDialog';

const NO_OFFER = 'none';

interface ComposerProps {
  draft: BroadcastDraft;
  onDraft: (draft: BroadcastDraft) => void;
  categoryName: (id: string) => string | undefined;
}

/**
 * Yangi xabar (faqat SUPERADMIN; admin-ommaviy-xabarlar «qoralama»): kimga (segment oynasi), offer (ixtiyoriy — sotuvchida
 * «Sahifa yaratish»), kanallar, sarlavha va matn. «Ko‘rib chiqish» (`POST /admin/broadcast/preview`) segmentdagi sotuvchilar
 * sonini va tokenni beradi; o'ngda — sotuvchi ko'radigan e’lon. Forma o'zgarsa namuna eskiradi — yuborishdan oldin qayta
 * ko'rib chiqiladi (backend token bo'yicha 409 beradi). Yuborish — tasdiq oynasi orqali.
 */
export function BroadcastComposer({ draft, onDraft, categoryName }: ComposerProps) {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const ids = useId();
  const preview = usePreviewBroadcastMutation();
  const send = useSendBroadcastMutation();
  const offers = useUpsellCandidatesQuery(true);
  const [result, setResult] = useState<{ input: BroadcastInput; data: BroadcastPreview } | null>(null);
  const [conflict, setConflict] = useState(false);
  const [tried, setTried] = useState(false);
  const [segmentOpen, setSegmentOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => saveBroadcastDraft(draft), [draft]);

  const input = toBroadcastInput(draft);
  const errors = draftErrors(draft);
  const stale = result !== null && !sameInput(result.input, input);
  const current = result && !stale ? result.data : null;
  const update = (patch: Partial<BroadcastDraft>) => onDraft({ ...draft, ...patch });

  const offerOptions = useMemo(() => [
    { value: NO_OFFER, label: t('bc.field.offerNone') },
    ...(offers.data ?? []).map((item) => ({ value: String(item.id), label: item.name, description: `#${String(item.id)}` })),
  ], [offers.data, t]);
  const offerName = (id: string) => offers.data?.find((item) => String(item.id) === id)?.name ?? `#${id}`;
  const selectedOffer = draft.offerId ? { id: draft.offerId, name: current?.offer?.name ?? offerName(draft.offerId) } : null;
  const parts = segmentParts(segmentFromForm(draft.segment), categoryName, t);

  const runPreview = () => {
    setTried(true);
    setConflict(false);
    if (errors.length) return;
    preview.mutate(input, {
      onSuccess: (data) => setResult({ input, data }),
      onError: () => setResult(null),
    });
  };

  const confirmSend = () => {
    if (!result) return;
    send.mutate({ ...result.input, previewToken: result.data.previewToken }, {
      onSuccess: (broadcast) => {
        setConfirmOpen(false);
        void message.success(broadcast.idempotent ? t('bc.sentAgain') : t('bc.sent', { count: broadcast.recipientsCount }));
        removeBroadcastDraft();
        onDraft(emptyDraft());
        setResult(null);
        setTried(false);
        preview.reset();
        send.reset();
      },
      onError: (error) => {
        // 409 — segment yoki xabar ko'rib chiqilgandan keyin o'zgardi: forma qayta ko'rib chiqishni so'raydi.
        if (isAxiosError(error) && error.response?.status === 409) {
          setConfirmOpen(false);
          setResult(null);
          setConflict(true);
          send.reset();
        }
      },
    });
  };

  const clear = () => {
    onDraft(emptyDraft());
    setResult(null);
    setTried(false);
    setConflict(false);
    preview.reset();
  };

  const toggleChannel = (channel: BroadcastChannel) =>
    update({ channels: draft.channels.includes(channel) ? draft.channels.filter((item) => item !== channel) : [...draft.channels, channel] });

  const title = draft.title.trim();
  const body = draft.body.trim();
  const fieldError = (show: boolean, text: string) => (show ? <p className={styles.error} role="alert"><CircleAlert aria-hidden />{text}</p> : null);

  return (
    <section className={styles.composer} aria-label={t('bc.form.title')} data-testid="broadcast-composer">
      <div className={styles.card}>
        <div className={styles.cardHead}>
          <div className={styles.cardHeadText}>
            <div className={styles.titleRow}>
              <h2 className={styles.title}>{t('bc.form.title')}</h2>
              {hasDraftContent(draft) ? <span className={styles.draftTag} title={t('bc.form.draftHint')} data-testid="broadcast-draft"><FilePen aria-hidden />{t('bc.form.draft')}</span> : null}
            </div>
            <p className={styles.desc}>{t('bc.form.sub')}</p>
          </div>
        </div>

        <div className={styles.field}>
          <span id={`${ids}-segment`} className={styles.fieldLabel}>{t('bc.field.segment')}</span>
          <div className={styles.segmentBox} aria-labelledby={`${ids}-segment`} role="group" data-invalid={segmentErrors(draft.segment).length ? true : undefined} data-testid="broadcast-segment">
            {parts.length ? (
              <span className={styles.segmentChips}>{parts.map((part) => <span key={part} className={styles.segmentChip}>{part}</span>)}</span>
            ) : <span className={styles.segmentAll}>{t('bc.sum.all')}</span>}
            <button type="button" className={`${styles.button} ${styles.secondary}`} onClick={() => setSegmentOpen(true)} data-testid="broadcast-segment-edit">
              <SlidersHorizontal aria-hidden />{t('bc.field.segmentEdit')}
            </button>
          </div>
        </div>

        <div className={styles.field}>
          <label htmlFor={`${ids}-offer`} className={styles.fieldLabel}>{t('bc.field.offer')} <span>· {t('bc.field.optional')}</span></label>
          <SearchSelect
            id={`${ids}-offer`}
            value={draft.offerId || NO_OFFER}
            options={offerOptions}
            onChange={(next) => update({ offerId: next === NO_OFFER ? '' : next })}
            placeholder={t('bc.field.offerNone')}
            loading={offers.isLoading}
            label={t('bc.field.offer')}
            searchLabel={t('bc.field.offerSearch')}
            listLabel={t('bc.field.offerList')}
            emptyText={(query) => t('bc.field.offerEmpty', { query })}
            describedBy={`${ids}-offer-hint`}
            searchable
          />
          <p id={`${ids}-offer-hint`} className={styles.hint}>{offers.isError ? t('bc.field.offerError') : t('bc.field.offerHint')}</p>
        </div>

        <div className={styles.field}>
          <span id={`${ids}-channels`} className={styles.fieldLabel}>{t('bc.field.channels')}</span>
          <div className={styles.channels} role="group" aria-labelledby={`${ids}-channels`}>
            <label className={styles.channel} data-checked data-locked>
              <input type="checkbox" checked disabled aria-describedby={`${ids}-ch-cabinet`} />
              <span className={styles.channelText}>
                <span className={styles.channelName}>{t('bc.channel.cabinet')}</span>
                <span id={`${ids}-ch-cabinet`} className={styles.channelHint}>{t('bc.channel.cabinetHint')}</span>
              </span>
            </label>
            {EXTRA_CHANNELS.map((channel) => (
              <label key={channel} className={styles.channel} data-checked={draft.channels.includes(channel) || undefined}>
                <input type="checkbox" checked={draft.channels.includes(channel)} onChange={() => toggleChannel(channel)} aria-describedby={`${ids}-ch-${channel}`} data-testid={`broadcast-channel-${channel}`} />
                <span className={styles.channelText}>
                  <span className={styles.channelName}>{t(`bc.channel.${channel}`)}</span>
                  <span id={`${ids}-ch-${channel}`} className={styles.channelHint}>{t(`bc.channel.${channel}Hint`)}</span>
                </span>
              </label>
            ))}
          </div>
        </div>

        <div className={styles.field}>
          <div className={styles.fieldHead}>
            <label htmlFor={`${ids}-title`} className={styles.fieldLabel}>{t('bc.field.title')}</label>
            <span className={styles.counter} data-over={title.length > BROADCAST_LIMITS.title || undefined}>{t('bc.field.counter', { count: title.length, max: BROADCAST_LIMITS.title })}</span>
          </div>
          <input
            id={`${ids}-title`}
            className={styles.input}
            value={draft.title}
            placeholder={t('bc.field.titlePlaceholder')}
            onChange={(event) => update({ title: event.target.value })}
            aria-invalid={(tried && (errors.includes('titleEmpty') || errors.includes('titleLong'))) || undefined}
            data-testid="broadcast-title"
          />
          {fieldError(tried && errors.includes('titleEmpty'), t('bc.error.titleEmpty'))}
          {fieldError(errors.includes('titleLong'), t('bc.error.titleLong', { max: BROADCAST_LIMITS.title }))}
        </div>

        <div className={styles.field}>
          <div className={styles.fieldHead}>
            <label htmlFor={`${ids}-body`} className={styles.fieldLabel}>{t('bc.field.body')}</label>
            <span className={styles.counter} data-over={body.length > BROADCAST_LIMITS.body || undefined}>{t('bc.field.counter', { count: body.length, max: BROADCAST_LIMITS.body })}</span>
          </div>
          <textarea
            id={`${ids}-body`}
            className={styles.textarea}
            value={draft.body}
            placeholder={t('bc.field.bodyPlaceholder')}
            onChange={(event) => update({ body: event.target.value })}
            aria-invalid={(tried && (errors.includes('bodyEmpty') || errors.includes('bodyLong'))) || undefined}
            data-testid="broadcast-body"
          />
          {fieldError(tried && errors.includes('bodyEmpty'), t('bc.error.bodyEmpty'))}
          {fieldError(errors.includes('bodyLong'), t('bc.error.bodyLong', { max: BROADCAST_LIMITS.body }))}
        </div>

        <div className={styles.formFoot}>
          <span className={styles.hint}>{t('bc.form.draftHint')}</span>
          <div className={styles.formFootEnd}>
            <button type="button" className={`${styles.button} ${styles.secondary}`} onClick={clear} disabled={!hasDraftContent(draft) || preview.isPending}>
              <RotateCcw aria-hidden />{t('bc.form.clear')}
            </button>
            <button type="button" className={`${styles.button} ${styles.primary}`} onClick={runPreview} disabled={preview.isPending} aria-busy={preview.isPending || undefined} data-testid="broadcast-preview">
              {preview.isPending ? <LoaderCircle className={styles.spin} aria-hidden /> : <Eye aria-hidden />}
              {preview.isPending ? t('bc.preview.loading') : t('bc.preview.button')}
            </button>
          </div>
        </div>
      </div>

      <aside className={`${styles.card} ${styles.preview}`} aria-labelledby={`${ids}-preview`} aria-live="polite" data-testid="broadcast-preview-card">
        <h2 id={`${ids}-preview`} className={styles.title}>{t('bc.preview.title')}</h2>
        {conflict ? <p className={styles.alert} data-tone="warning" role="alert"><CircleAlert aria-hidden /><span>{t('bc.conflict')}</span></p> : null}
        {preview.isError ? (
          <p className={styles.alert} data-tone="danger" role="alert" data-testid="broadcast-preview-error">
            <CircleAlert aria-hidden /><span><strong>{t('bc.preview.error')}</strong> — {getApiErrorMessage(preview.error)}</span>
          </p>
        ) : null}
        {current ? (
          <div className={styles.count} data-zero={current.recipientsCount === 0 || undefined} data-testid="broadcast-count">
            <span className={styles.countValue}>{t('bc.preview.count', { count: current.recipientsCount })}</span>
            <span className={styles.countSub}>{current.recipientsCount === 0 ? t('bc.preview.zero') : t('bc.preview.countSub')}</span>
          </div>
        ) : stale ? (
          <p className={styles.alert} data-tone="info" role="status" data-testid="broadcast-stale"><Info aria-hidden /><span>{t('bc.preview.stale')}</span></p>
        ) : !preview.isError && !conflict ? <p className={styles.idle}>{t('bc.preview.idle')}</p> : null}
        <AnnouncementPreview title={title} body={body} offer={selectedOffer} />
        {current?.channels.includes('sms') && !current.smsAvailable ? (
          <p className={styles.alert} data-tone="warning" data-testid="broadcast-sms-off"><MessageSquareOff aria-hidden /><span>{t('bc.preview.smsOff')}</span></p>
        ) : current?.smsDeferredUntil ? (
          <p className={styles.alert} data-tone="info" data-testid="broadcast-sms-deferred"><Clock aria-hidden /><span>{t('bc.preview.smsDeferred', { time: tashkentDateTime(current.smsDeferredUntil) })}</span></p>
        ) : null}
        <div className={styles.sendRow}>
          <button
            type="button"
            className={`${styles.button} ${styles.primary}`}
            disabled={!current || current.recipientsCount === 0}
            onClick={() => setConfirmOpen(true)}
            data-testid="broadcast-send"
          >
            <Send aria-hidden />
            {current && current.recipientsCount > 0 ? t('bc.sendCount', { count: current.recipientsCount }) : t('bc.send')}
          </button>
          <p className={styles.hint}>{t('bc.sendHint')}</p>
        </div>
      </aside>

      {segmentOpen ? (
        <SegmentDialog
          value={draft.segment}
          onClose={() => setSegmentOpen(false)}
          onApply={(segment) => {
            update({ segment });
            setSegmentOpen(false);
          }}
        />
      ) : null}
      {confirmOpen && current ? (
        <SendDialog
          count={current.recipientsCount}
          title={current.title}
          segment={segmentText(current.segment, categoryName, t)}
          offer={current.offer?.name ?? null}
          channels={channelsText(current.channels, t)}
          sending={send.isPending}
          error={send.isError ? send.error : null}
          onConfirm={confirmSend}
          onClose={() => { setConfirmOpen(false); send.reset(); }}
        />
      ) : null}
    </section>
  );
}
