import { App } from 'antd';
import { CircleAlert, ImagePlus, LoaderCircle, Pencil, RefreshCw } from 'lucide-react';
import { useEffect, useId, useRef, useState, type DragEvent } from 'react';
import { uploadBannerImage, useBannerMutations } from '../../../features/siteContent/api/siteContentApi';
import {
  bannerFormErrors,
  bannerFormOf,
  bannerFormStatus,
  createBannerBody,
  nowInput,
  updateBannerBody,
  type BannerForm,
} from '../../../features/siteContent/lib/siteContentRules';
import { BANNER_IMAGE_TYPES, SITE_CONTENT_LIMITS, type SiteBanner } from '../../../features/siteContent/model/siteContentTypes';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { useNow } from '../../../shared/lib/useNow';
import { CheckBox } from '../../../shared/ui/CheckBox/CheckBox';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import ac from '../../AdminAcademyPage/AdminAcademyPage.module.css';
import { DialogAlert, Field } from '../../AdminAcademyPage/components/Fields';
import own from '../AdminSiteContentPage.module.css';
import { BannerStatusBadge } from './ContentParts';
import { fieldErrorText } from './fieldErrorText';

/**
 * «Banner qo‘shish» / «Bannerni tahrirlash» (admin-sayt-kontenti oynasi «banner qo‘shish»): rasm (yuklash), matn,
 * havola, faol davr (Toshkent vaqti) va «Saytda ko‘rsatish». Matnda TZ 7–8 taqiqlari tekshiriladi; saqlashdan oldin
 * holat ko‘rinadi. Yangi banner ro‘yxat oxiriga qo‘shiladi.
 */
export function BannerDialog({ banner, nextOrder, onClose }: { banner?: SiteBanner; nextOrder: number; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const { create, update } = useBannerMutations();
  const now = useNow();
  const [form, setForm] = useState<BannerForm>(() => bannerFormOf(banner));
  const [touched, setTouched] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const errors = bannerFormErrors(form);
  const preview = bannerFormStatus(form, now);
  const saving = create.isPending || update.isPending;
  const set = (patch: Partial<BannerForm>) => setForm((current) => ({ ...current, ...patch }));

  const submit = () => {
    setTouched(true);
    if (Object.keys(errors).length || saving || uploading) return;
    setServerError(null);
    const onError = (error: unknown) => setServerError(getApiErrorMessage(error));
    if (!banner) {
      create.mutate(createBannerBody(form, nextOrder), {
        onSuccess: (created) => {
          notification.success({ title: t('stc.banner.created'), description: created.title, placement: 'bottomRight', duration: 4 });
          onClose();
        },
        onError,
      });
      return;
    }
    const body = updateBannerBody(banner, form);
    if (!Object.keys(body).length) {
      onClose();
      return;
    }
    update.mutate({ id: banner.id, body }, {
      onSuccess: () => {
        notification.success({ title: t('stc.banner.saved'), description: form.title.trim(), placement: 'bottomRight', duration: 4 });
        onClose();
      },
      onError,
    });
  };

  return (
    <Dialog
      open
      title={t(banner ? 'stc.banner.editTitle' : 'stc.banner.newTitle')}
      description={banner ? banner.title : t('stc.banner.newSub')}
      icon={banner ? <Pencil /> : <ImagePlus />}
      width={640}
      locked={saving}
      onClose={onClose}
      testId="stc-banner-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={saving}>{t('stc.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} saving={saving} savingLabel={t('stc.saving')} disabled={uploading} shortcut={false}>
            {t(banner ? 'stc.save' : 'stc.banner.create')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={ac.form}>
        <ImageField value={form.imageUrl} onChange={(imageUrl) => set({ imageUrl })} onBusy={setUploading}
          error={touched && errors.imageUrl ? t('stc.image.required') : null} />
        <Field label={t('stc.banner.text')} value={form.title} onChange={(title) => set({ title })} required max={SITE_CONTENT_LIMITS.bannerTitle}
          error={fieldErrorText(touched || errors.title?.code === 'forbidden' ? errors.title : undefined, t, SITE_CONTENT_LIMITS.bannerTitle)}
          hint={t('stc.banner.textHint')} placeholder={t('stc.banner.textPlaceholder')} testId="stc-banner-title" />
        <Field label={t('stc.banner.link')} value={form.linkUrl} onChange={(linkUrl) => set({ linkUrl })} max={SITE_CONTENT_LIMITS.bannerLink}
          error={touched ? fieldErrorText(errors.linkUrl, t, SITE_CONTENT_LIMITS.bannerLink, 'stc.banner.linkInvalid') : null}
          hint={t('stc.banner.linkHint')} placeholder="/katalog/telefon" testId="stc-banner-link" />
        <fieldset className={ac.fieldset}>
          <legend className={`${ac.legend} ${ac.labelRow}`}><span>{t('stc.banner.period')}</span><span className={ac.counter}>{t('stc.banner.periodZone')}</span></legend>
          <div className={own.periodRow}>
            <DateTimeField label={t('stc.banner.startsAt')} value={form.startsAt} onChange={(startsAt) => set({ startsAt })}
              error={touched ? fieldErrorText(errors.startsAt, t, undefined, 'stc.form.dateInvalid') : null} hint={t('stc.banner.startsHint')}
              action={form.startsAt ? null : { label: t('stc.banner.startNow'), onClick: () => set({ startsAt: nowInput(now) }) }} testId="stc-banner-starts" />
            <DateTimeField label={t('stc.banner.endsAt')} value={form.endsAt} onChange={(endsAt) => set({ endsAt })}
              error={fieldErrorText(touched || errors.endsAt?.code === 'beforeStart' ? errors.endsAt : undefined, t, undefined, 'stc.form.dateInvalid')}
              hint={t('stc.banner.endsHint')} testId="stc-banner-ends" />
          </div>
        </fieldset>
        <label className={own.switchRow}>
          <CheckBox checked={form.isActive} onChange={(event) => set({ isActive: event.target.checked })} data-testid="stc-banner-active" />
          <span><strong>{t('stc.banner.active')}</strong><small>{t('stc.banner.activeHint')}</small></span>
        </label>
        {preview ? (
          <p className={own.preview} data-testid="stc-banner-preview">
            {t('stc.banner.previewLabel')} <BannerStatusBadge status={preview} />
            <span>{t(`stc.banner.preview.${preview}`)}</span>
          </p>
        ) : null}
        <DialogAlert message={serverError} title={t('stc.serverError')} testId="stc-banner-error" />
      </div>
    </Dialog>
  );
}

function DateTimeField({ label, value, onChange, error, hint, action, testId }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error: string | null;
  hint: string;
  action?: { label: string; onClick: () => void } | null;
  testId: string;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  return (
    <div className={ac.field}>
      <div className={ac.labelRow}><label htmlFor={id}>{label}</label></div>
      <input id={id} type="datetime-local" className={ac.input} value={value} onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined} aria-describedby={hintId} data-testid={testId} />
      {error ? <p id={hintId} className={ac.error}>{error}</p> : <p id={hintId} className={ac.hint}>{hint}</p>}
      {action ? <button type="button" className={own.inlineAction} onClick={action.onClick}>{action.label}</button> : null}
    </div>
  );
}

type UploadState = { kind: 'idle' } | { kind: 'uploading'; name: string; percent: number } | { kind: 'failed'; message: string };

const MB = 1024 * 1024;

/**
 * Banner rasmi: JPEG, PNG, WEBP, 5 MB gacha (backend `fileFilter` va `limits` bilan bir xil — noto‘g‘ri fayl serverga
 * yuborilmaydi). Yuklangan rasm — `POST /admin/content/banners/image` qaytargan manzil. Fayl xizmati javob bermasa
 * (504) yoki rad etsa — server matni va «Boshqa rasm tanlash»; oldingi rasm saqlanadi.
 */
function ImageField({ value, onChange, onBusy, error }: { value: string; onChange: (url: string) => void; onBusy: (busy: boolean) => void; error: string | null }) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const [state, setState] = useState<UploadState>({ kind: 'idle' });
  const [dragging, setDragging] = useState(false);
  const errorId = useId();

  useEffect(() => () => abort.current?.abort(), []);

  const start = (file: File | undefined) => {
    if (!file) return;
    if (!(BANNER_IMAGE_TYPES as readonly string[]).includes(file.type)) {
      setState({ kind: 'failed', message: t('stc.image.type') });
      return;
    }
    if (file.size > SITE_CONTENT_LIMITS.imageMb * MB) {
      setState({ kind: 'failed', message: t('stc.image.size', { mb: SITE_CONTENT_LIMITS.imageMb }) });
      return;
    }
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setState({ kind: 'uploading', name: file.name, percent: 0 });
    onBusy(true);
    uploadBannerImage(file, (percent) => setState({ kind: 'uploading', name: file.name, percent }), controller.signal)
      .then((image) => {
        onChange(image.url);
        setState({ kind: 'idle' });
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setState({ kind: 'failed', message: getApiErrorMessage(reason) });
      })
      .finally(() => {
        if (abort.current === controller) onBusy(false);
      });
  };

  const onDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setDragging(false);
    start(event.dataTransfer.files[0]);
  };

  const pick = () => input.current?.click();
  const fileInput = (
    <input ref={input} type="file" accept={BANNER_IMAGE_TYPES.join(',')} className={own.fileInput} tabIndex={-1} aria-hidden
      onChange={(event) => { start(event.target.files?.[0]); event.target.value = ''; }} data-testid="stc-banner-file" />
  );

  return (
    <div className={ac.field} data-testid="stc-banner-image">
      <div className={ac.labelRow}>
        <span>{t('stc.image.label')} <span className={ac.required} aria-hidden>*</span></span>
        <span className={ac.counter}>{t('stc.image.limits', { mb: SITE_CONTENT_LIMITS.imageMb })}</span>
      </div>
      <div className={own.imageBox}>
        {value && state.kind !== 'uploading' ? (
          <>
            <img src={value} alt={t('stc.image.alt')} className={own.imagePreview} data-testid="stc-banner-preview-image" />
            <div className={own.imageActions}>
              <button type="button" className={ac.button} data-size="small" onClick={pick} data-testid="stc-banner-replace"><RefreshCw aria-hidden />{t('stc.image.replace')}</button>
            </div>
          </>
        ) : state.kind === 'uploading' ? (
          <div className={ac.fileRow} data-state="uploading" role="status" data-testid="stc-banner-uploading">
            <span className={ac.fileIcon} aria-hidden><LoaderCircle /></span>
            <span className={ac.fileMain}>
              <span className={ac.fileName}><span>{state.name}</span></span>
              <span className={ac.progressLine}><span className={ac.progressTrack}><span style={{ width: `${state.percent}%` }} /></span>{t('stc.image.uploading', { percent: state.percent })}</span>
            </span>
          </div>
        ) : (
          <button type="button" className={`${ac.drop} ${own.dropButton}`} data-dragging={dragging || undefined} onClick={pick}
            onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}
            aria-describedby={error ? errorId : undefined} data-testid="stc-banner-drop">
            <span className={ac.dropIcon} aria-hidden><ImagePlus /></span>
            <span>{t('stc.image.dropText')} <strong>{t('stc.image.choose')}</strong></span>
            <span className={ac.limits}>{t('stc.image.dropLimits', { mb: SITE_CONTENT_LIMITS.imageMb })}</span>
          </button>
        )}
        {fileInput}
        {state.kind === 'failed' ? (
          <div className={ac.fileRow} data-state="failed" role="alert" data-testid="stc-banner-upload-error">
            <span className={ac.fileIcon} aria-hidden><CircleAlert /></span>
            <span className={ac.fileMain}>
              <span className={ac.fileStatus}>{t('stc.image.failed')}</span>
              <p className={ac.fileDetail}>{state.message}</p>
            </span>
          </div>
        ) : null}
        {error && !value ? <p id={errorId} className={ac.error}>{error}</p> : null}
        <p className={ac.hint}>{t('stc.image.rule')}</p>
      </div>
    </div>
  );
}
