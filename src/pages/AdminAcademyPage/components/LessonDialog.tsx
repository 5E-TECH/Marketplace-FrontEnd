import { App } from 'antd';
import { CircleCheck, CircleX, Film, Info, Pencil, RefreshCw, Trash2, Upload, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import {
  AcademyStorageError,
  requestAcademyVideoUpload,
  uploadAcademyVideoFile,
  useCreateLessonMutation,
  useUpdateLessonMutation,
} from '../../../features/adminAcademy/api/adminAcademyApi';
import {
  createLessonFields,
  formatDuration,
  formatSize,
  lessonFormErrors,
  lessonFormOf,
  updateLessonBody,
  videoFileProblem,
  type LessonForm,
} from '../../../features/adminAcademy/lib/adminAcademyRules';
import { readVideoDuration } from '../../../features/adminAcademy/lib/videoDuration';
import { ACADEMY_LIMITS, type AdminAcademyCourse, type AdminAcademyLesson } from '../../../features/adminAcademy/model/adminAcademyTypes';
import { getApiErrorMessage, getApiErrorStatus, isClientRejection, isSessionEnded } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Dialog, DialogCancel, DialogHint, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import styles from '../AdminAcademyPage.module.css';
import { DialogAlert, Field } from './Fields';
import { fieldErrorText } from './fieldText';

/** Video yuklash holati (BE-08): tanlanmagan → (mos emas) → yuklanmoqda → yuklandi | xato. */
type Upload =
  | { kind: 'idle'; cancelled?: boolean }
  | { kind: 'invalid'; file: File; reason: 'type' | 'size' | 'empty' }
  | { kind: 'uploading'; file: File; percent: number }
  | { kind: 'uploaded'; file: File; objectKey: string }
  | { kind: 'failed'; file: File; reason: 'service' | 'rejected' | 'storage'; detail: string | null };

const ACCEPT = 'video/mp4,video/webm,.mp4,.webm';

/** Server xatosi: 4xx — sababi (tur, hajm, kurs yo'q); 5xx, javobsiz yoki vaqt tugadi — fayl xizmati ishlamayapti. */
function failureOf(file: File, error: unknown): Extract<Upload, { kind: 'failed' }> {
  if (error instanceof AcademyStorageError) return { kind: 'failed', file, reason: 'storage', detail: error.status ? String(error.status) : null };
  if (isClientRejection(error)) return { kind: 'failed', file, reason: 'rejected', detail: getApiErrorMessage(error) };
  return { kind: 'failed', file, reason: 'service', detail: getApiErrorMessage(error) };
}

/**
 * «Dars qo'shish» / «Darsni tahrirlash» (admin-akademiya «dars» oynasi): video (BE-08 — imzolangan POST bilan
 * to'g'ridan-to'g'ri omborga, foiz va «To'xtatish»; mp4 yoki webm, 500 MB gacha), nomi, tavsifi, davomiyligi
 * (fayldan o'qiladi, o'zgartirsa bo'ladi) va tartib raqami. Yuklash xizmati ishlamasa — halol xato va «Qayta
 * urinish», dars qo'shilmaydi. Tahrirda video almashmaydi (backend: darsni o'chirib, yangisini qo'shish).
 */
export function LessonDialog({ course, lesson, onClose }: { course: AdminAcademyCourse; lesson?: AdminAcademyLesson; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const inputId = useId();
  const create = useCreateLessonMutation(course.id);
  const update = useUpdateLessonMutation(course.id);
  const [form, setForm] = useState<LessonForm>(() => lessonFormOf(lesson));
  const [upload, setUpload] = useState<Upload>({ kind: 'idle' });
  const [dragging, setDragging] = useState(false);
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const errors = lessonFormErrors(form, lesson);
  const saving = create.isPending || update.isPending;
  const set = (patch: Partial<LessonForm>) => setForm((current) => ({ ...current, ...patch }));

  useEffect(() => () => abort.current?.abort(), []);

  const start = async (file: File) => {
    setServerError(null);
    const problem = videoFileProblem(file);
    if (problem) {
      setUpload({ kind: 'invalid', file, reason: problem });
      return;
    }
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setUpload({ kind: 'uploading', file, percent: 0 });
    // Davomiylik fayldan (bo'sh bo'lsa) — yuklash bilan parallel.
    void readVideoDuration(file).then((seconds) => {
      if (seconds && !controller.signal.aborted) setForm((current) => (current.duration.trim() ? current : { ...current, duration: formatDuration(seconds) }));
    });
    try {
      const policy = await requestAcademyVideoUpload(course.id, { contentType: file.type.toLowerCase(), size: file.size }, controller.signal);
      await uploadAcademyVideoFile(policy, file, (percent) => {
        if (!controller.signal.aborted) setUpload({ kind: 'uploading', file, percent });
      }, controller.signal);
      if (!controller.signal.aborted) setUpload({ kind: 'uploaded', file, objectKey: policy.objectKey });
    } catch (error) {
      if (controller.signal.aborted) return;
      if (isSessionEnded(error)) {
        setUpload({ kind: 'idle' });
        return;
      }
      setUpload(failureOf(file, error));
    }
  };

  const stop = () => {
    abort.current?.abort();
    setUpload({ kind: 'idle', cancelled: true });
  };

  const clear = () => {
    abort.current?.abort();
    setUpload({ kind: 'idle' });
  };

  const submit = () => {
    setTouched(true);
    if (saving || Object.keys(errors).length) return;
    setServerError(null);
    if (lesson) {
      const body = updateLessonBody(lesson, form);
      if (!Object.keys(body).length) {
        onClose();
        return;
      }
      update.mutate({ lessonId: lesson.id, body }, {
        onSuccess: () => {
          notification.success({ title: t('aac.lesson.saved'), placement: 'bottomRight', duration: 4 });
          onClose();
        },
        onError: (error) => setServerError(getApiErrorMessage(error)),
      });
      return;
    }
    if (upload.kind !== 'uploaded') return;
    const { file, objectKey } = upload;
    create.mutate({ ...createLessonFields(form), objectKey }, {
      onSuccess: (created) => {
        notification.success({ title: t('aac.lesson.added'), description: created.title, placement: 'bottomRight', duration: 4 });
        onClose();
      },
      onError: (error) => {
        // 400 — server videoni rad etdi va o'chirdi: qayta yuklash kerak. 5xx / javobsiz — dars yozilgani noma'lum:
        // «Qo'shish» qayta bosilsa server o'sha darsni qaytaradi (takroriy tasdiq).
        if (getApiErrorStatus(error) === 400) setUpload({ kind: 'failed', file, reason: 'rejected', detail: getApiErrorMessage(error) });
        else if (isClientRejection(error)) setServerError(getApiErrorMessage(error));
        else setServerError(`${getApiErrorMessage(error)} ${t('aac.lesson.confirmRetry')}`);
      },
    });
  };

  const fileRow = upload.kind === 'idle' ? null : (
    <div className={styles.fileRow} data-state={upload.kind} data-testid="aac-upload-file" data-reason={upload.kind === 'failed' ? upload.reason : undefined}>
      <span className={styles.fileIcon} aria-hidden><Film /></span>
      <span className={styles.fileMain}>
        <span className={styles.fileName}>
          <span>{upload.file.name}</span>
          <span>{formatSize(upload.file.size)}</span>
        </span>
        {upload.kind === 'uploading' ? (
          <span className={styles.progressLine}>
            <span className={styles.progressTrack} role="progressbar" aria-label={t('aac.upload.progressAria', { name: upload.file.name })} aria-valuenow={upload.percent} aria-valuemin={0} aria-valuemax={100} data-testid="aac-upload-progress">
              <span style={{ width: `${upload.percent}%` }} />
            </span>
            <span>{t('aac.upload.percent', { percent: upload.percent })}</span>
          </span>
        ) : upload.kind === 'uploaded' ? (
          <span className={styles.fileStatus} role="status"><CircleCheck aria-hidden />{t('aac.upload.done')}</span>
        ) : upload.kind === 'invalid' ? (
          <span className={styles.fileStatus} role="alert"><CircleX aria-hidden />{t(`aac.upload.invalid.${upload.reason}`, { max: ACADEMY_LIMITS.videoMaxMb })}</span>
        ) : (
          <>
            <span className={styles.fileStatus} role="alert" data-testid="aac-upload-error"><CircleX aria-hidden />{t(`aac.upload.failed.${upload.reason}`)}</span>
            {upload.detail ? <span className={styles.fileDetail} data-testid="aac-upload-detail">{upload.reason === 'storage' ? t('aac.upload.storageStatus', { status: upload.detail }) : upload.detail}</span> : null}
            <span className={styles.fileDetail}>{t('aac.upload.notAdded')}</span>
            <span className={styles.fileActions}>
              <button type="button" className={styles.button} data-size="small" onClick={() => void start(upload.file)} data-testid="aac-upload-retry"><RefreshCw aria-hidden />{t('aac.upload.retry')}</button>
            </span>
          </>
        )}
      </span>
      {upload.kind === 'uploading' ? (
        <button type="button" className={styles.iconButton} onClick={stop} aria-label={t('aac.upload.stop', { name: upload.file.name })} title={t('aac.upload.stop', { name: upload.file.name })} data-testid="aac-upload-stop"><X aria-hidden /></button>
      ) : (
        <button type="button" className={styles.iconButton} onClick={clear} disabled={saving} aria-label={t('aac.upload.remove', { name: upload.file.name })} title={t('aac.upload.remove', { name: upload.file.name })} data-testid="aac-upload-remove"><Trash2 aria-hidden /></button>
      )}
    </div>
  );

  const videoBlock = lesson ? (
    <div className={styles.field}>
      <div className={styles.labelRow}><span>{t('aac.lesson.video')}</span></div>
      <div className={styles.fileRow} data-state="uploaded">
        <span className={styles.fileIcon} aria-hidden><Film /></span>
        <span className={styles.fileMain}>
          <span className={styles.fileName}><span>{lesson.mimeType.replace('video/', '').toUpperCase()}</span><span>{formatSize(lesson.size)}</span></span>
        </span>
      </div>
      <p className={styles.hint}>{t('aac.lesson.replaceHint')}</p>
    </div>
  ) : (
    <div className={styles.field}>
      <div className={styles.labelRow}><span>{t('aac.lesson.video')} <span className={styles.required} aria-hidden>*</span></span></div>
      {upload.kind === 'uploading' || upload.kind === 'uploaded' ? null : (
        <label
          htmlFor={inputId}
          className={styles.drop}
          data-dragging={dragging || undefined}
          onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            const file = event.dataTransfer.files[0];
            if (file) void start(file);
          }}
          data-testid="aac-upload-drop"
        >
          <span className={styles.dropIcon} aria-hidden><Upload /></span>
          <span>{t('aac.upload.drop')} <strong>{t('aac.upload.choose')}</strong></span>
          <span className={styles.limits}>{t('aac.upload.limits', { max: ACADEMY_LIMITS.videoMaxMb })}</span>
          <input
            id={inputId}
            type="file"
            accept={ACCEPT}
            className={styles.visuallyHidden}
            data-testid="aac-upload-input"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void start(file);
            }}
          />
        </label>
      )}
      {fileRow}
      {upload.kind === 'idle' && upload.cancelled ? <p className={styles.hint} role="status" data-testid="aac-upload-cancelled">{t('aac.upload.cancelled')}</p> : null}
      {touched && upload.kind !== 'uploaded' && upload.kind !== 'uploading' ? <p className={styles.error}>{t('aac.lesson.needVideo')}</p> : null}
    </div>
  );

  const canSubmit = lesson ? true : upload.kind === 'uploaded';
  return (
    <Dialog
      open
      title={t(lesson ? 'aac.lesson.editTitle' : 'aac.lesson.newTitle')}
      description={course.title}
      icon={lesson ? <Pencil /> : <Film />}
      width={600}
      locked={saving}
      onClose={onClose}
      testId="aac-lesson-dialog"
      footer={(
        <>
          {!lesson && upload.kind === 'uploading' ? <DialogHint>{t('aac.lesson.waitUpload')}</DialogHint> : null}
          <DialogCancel onClick={onClose} disabled={saving}>{t('aac.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} disabled={!canSubmit} saving={saving} savingLabel={t('aac.saving')} shortcut={false}>{t(lesson ? 'aac.save' : 'aac.lesson.add')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.form}>
        {videoBlock}
        <Field label={t('aac.lesson.name')} value={form.title} onChange={(title) => set({ title })} required max={ACADEMY_LIMITS.lessonTitle}
          error={touched ? fieldErrorText(errors.title, t, ACADEMY_LIMITS.lessonTitle) : null} placeholder={t('aac.lesson.namePlaceholder')} testId="aac-lesson-title" />
        <Field label={t('aac.lesson.description')} value={form.description} onChange={(description) => set({ description })} multiline max={ACADEMY_LIMITS.description}
          error={touched ? fieldErrorText(errors.description, t, ACADEMY_LIMITS.description) : null} testId="aac-lesson-description" />
        <div className={styles.fieldRow}>
          <Field label={t('aac.lesson.duration')} value={form.duration} onChange={(duration) => set({ duration })} placeholder="7:20"
            error={touched ? fieldErrorText(errors.duration, t, undefined, t('aac.lesson.durationInvalid')) : null}
            hint={t(lesson?.durationSec ? 'aac.lesson.durationKeep' : 'aac.lesson.durationHint')} testId="aac-lesson-duration" />
          <Field label={t('aac.position')} value={form.position} onChange={(position) => set({ position })} inputMode="numeric"
            error={touched ? fieldErrorText(errors.position, t, undefined, t('aac.position.invalid')) : null}
            hint={t(lesson ? 'aac.lesson.positionHint' : 'aac.lesson.positionNewHint')} testId="aac-lesson-position" />
        </div>
        {!lesson ? <p className={styles.note}><Info aria-hidden />{t('aac.lesson.uploadNote')}</p> : null}
        <DialogAlert message={serverError} testId="aac-lesson-error" />
      </div>
    </Dialog>
  );
}
