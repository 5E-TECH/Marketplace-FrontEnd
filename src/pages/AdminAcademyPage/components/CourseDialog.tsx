import { App } from 'antd';
import { GraduationCap, Pencil } from 'lucide-react';
import { useState } from 'react';
import { useCreateCourseMutation, useUpdateCourseMutation } from '../../../features/adminAcademy/api/adminAcademyApi';
import { courseFormErrors, courseFormOf, createCourseBody, updateCourseBody, type CourseForm } from '../../../features/adminAcademy/lib/adminAcademyRules';
import { ACADEMY_LIMITS, type AdminAcademyCourse } from '../../../features/adminAcademy/model/adminAcademyTypes';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import styles from '../AdminAcademyPage.module.css';
import { DialogAlert, Field } from './Fields';
import { fieldErrorText } from './fieldText';

/**
 * «Yangi kurs» / «Kursni tahrirlash»: nomi (200 gacha), tavsifi (5000 gacha), tartib raqami (0–10000, kichigi oldin).
 * Yangi kurs qoralama bo'lib yaratiladi — sotuvchiga e’lon qilingandan keyin ko'rinadi.
 */
export function CourseDialog({ course, onClose, onCreated }: { course?: AdminAcademyCourse; onClose: () => void; onCreated?: (id: string) => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const create = useCreateCourseMutation();
  const update = useUpdateCourseMutation(course?.id ?? '');
  const [form, setForm] = useState<CourseForm>(() => courseFormOf(course));
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const errors = courseFormErrors(form);
  const saving = create.isPending || update.isPending;
  const set = (patch: Partial<CourseForm>) => setForm((current) => ({ ...current, ...patch }));

  const submit = () => {
    setTouched(true);
    if (Object.keys(errors).length || saving) return;
    setServerError(null);
    const onError = (error: unknown) => setServerError(getApiErrorMessage(error));
    if (!course) {
      create.mutate(createCourseBody(form), {
        onSuccess: (created) => {
          notification.success({ title: t('aac.course.created'), description: created.title, placement: 'bottomRight', duration: 4 });
          onClose();
          onCreated?.(created.id);
        },
        onError,
      });
      return;
    }
    const body = updateCourseBody(course, form);
    if (!Object.keys(body).length) {
      onClose();
      return;
    }
    update.mutate(body, {
      onSuccess: () => {
        notification.success({ title: t('aac.course.saved'), placement: 'bottomRight', duration: 4 });
        onClose();
      },
      onError,
    });
  };

  return (
    <Dialog
      open
      title={t(course ? 'aac.course.editTitle' : 'aac.course.newTitle')}
      description={course ? course.title : t('aac.course.newSub')}
      icon={course ? <Pencil /> : <GraduationCap />}
      width={560}
      locked={saving}
      onClose={onClose}
      testId="aac-course-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={saving}>{t('aac.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} saving={saving} savingLabel={t('aac.saving')} shortcut={false}>{t(course ? 'aac.save' : 'aac.course.create')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.form}>
        <Field label={t('aac.course.name')} value={form.title} onChange={(title) => set({ title })} required max={ACADEMY_LIMITS.courseTitle}
          error={touched ? fieldErrorText(errors.title, t, ACADEMY_LIMITS.courseTitle) : null} placeholder={t('aac.course.namePlaceholder')} testId="aac-course-title" />
        <Field label={t('aac.course.description')} value={form.description} onChange={(description) => set({ description })} multiline max={ACADEMY_LIMITS.description}
          error={touched ? fieldErrorText(errors.description, t, ACADEMY_LIMITS.description) : null} hint={t('aac.course.descriptionHint')} testId="aac-course-description" />
        <Field label={t('aac.position')} value={form.position} onChange={(position) => set({ position })} inputMode="numeric"
          error={touched ? fieldErrorText(errors.position, t, undefined, t('aac.position.invalid')) : null} hint={t(course ? 'aac.course.positionHint' : 'aac.course.positionNewHint')} placeholder="0" testId="aac-course-position" />
        <DialogAlert message={serverError} testId="aac-course-error" />
      </div>
    </Dialog>
  );
}
