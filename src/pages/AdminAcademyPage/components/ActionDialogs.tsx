import { App } from 'antd';
import { Check, CircleCheck, FilePen, Megaphone, Play, Trash2, TriangleAlert, X } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useDeleteCourseMutation,
  useDeleteLessonMutation,
  useDeleteQuestionMutation,
  useSetCourseStatusMutation,
} from '../../../features/adminAcademy/api/adminAcademyApi';
import { isLastProtected, publishReadiness } from '../../../features/adminAcademy/lib/adminAcademyRules';
import type { AdminAcademyCourse, AdminAcademyLesson, AdminAcademyQuestion } from '../../../features/adminAcademy/model/adminAcademyTypes';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { VideoPlayer } from '../../../shared/ui/VideoPlayer/VideoPlayer';
import styles from '../AdminAcademyPage.module.css';
import { DialogAlert } from './Fields';

export type CourseAction =
  | { kind: 'publish' }
  | { kind: 'draft' }
  | { kind: 'deleteCourse' }
  | { kind: 'deleteLesson'; lesson: AdminAcademyLesson }
  | { kind: 'deleteQuestion'; question: AdminAcademyQuestion }
  | { kind: 'preview'; lesson: AdminAcademyLesson };

/** E’lon tayyorligi: kamida bitta dars va bitta savol (bajarilgani — yashil belgi). */
export function Readiness({ course }: { course: AdminAcademyCourse }) {
  const { t } = useTranslation();
  const ready = publishReadiness(course);
  return (
    <ul className={styles.checklist} data-testid="aac-readiness">
      <li data-ok={ready.lessons || undefined}>{ready.lessons ? <Check aria-hidden /> : <X aria-hidden />}{t('aac.ready.lessons', { count: course.lessonCount })}</li>
      <li data-ok={ready.questions || undefined}>{ready.questions ? <Check aria-hidden /> : <X aria-hidden />}{t('aac.ready.questions', { count: course.questionCount })}</li>
    </ul>
  );
}

/**
 * Kurs amallari tasdig'i: e’lon qilish, qoralamaga qaytarish, kursni / darsni / savolni o'chirish; dars videosini
 * ko'rish. Server rad etsa (masalan, 409 — boshqa oynada dars o'chirilgan) — uning matni oyna ichida.
 */
export function CourseActionDialog({ course, action, onClose }: { course: AdminAcademyCourse; action: CourseAction | null; onClose: () => void }) {
  if (!action) return null;
  if (action.kind === 'preview') return <PreviewDialog lesson={action.lesson} onClose={onClose} />;
  if (action.kind === 'publish' || action.kind === 'draft') return <StatusDialog course={course} publish={action.kind === 'publish'} onClose={onClose} />;
  if (action.kind === 'deleteCourse') return <DeleteCourseDialog course={course} onClose={onClose} />;
  if (action.kind === 'deleteLesson') return <DeleteItemDialog course={course} kind="lesson" id={action.lesson.id} name={action.lesson.title} onClose={onClose} />;
  return <DeleteItemDialog course={course} kind="question" id={action.question.id} name={action.question.text} onClose={onClose} />;
}

function StatusDialog({ course, publish, onClose }: { course: AdminAcademyCourse; publish: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const mutation = useSetCourseStatusMutation(course.id);
  const [error, setError] = useState<string | null>(null);
  const ready = publishReadiness(course).ready;
  const submit = () => {
    setError(null);
    mutation.mutate({ status: publish ? 'PUBLISHED' : 'DRAFT' }, {
      onSuccess: () => {
        notification.success({ title: t(publish ? 'aac.publish.done' : 'aac.draft.done'), description: course.title, placement: 'bottomRight', duration: 4 });
        onClose();
      },
      onError: (failure) => setError(getApiErrorMessage(failure)),
    });
  };
  return (
    <Dialog
      open
      title={t(publish ? 'aac.publish.title' : 'aac.draft.title')}
      description={course.title}
      icon={publish ? <Megaphone /> : <FilePen />}
      tone={publish ? 'success' : 'warning'}
      locked={mutation.isPending}
      onClose={onClose}
      testId="aac-status-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={mutation.isPending}>{t('aac.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} disabled={publish && !ready} saving={mutation.isPending} savingLabel={t('aac.saving')} shortcut={false} icon={publish ? <CircleCheck aria-hidden /> : <FilePen aria-hidden />}>
            {t(publish ? 'aac.publish.confirm' : 'aac.draft.confirm')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={styles.form}>
        {publish ? (
          <>
            <p className={styles.text}>{t('aac.publish.text', { lessons: course.lessonCount, questions: course.questionCount })}</p>
            <Readiness course={course} />
            {!ready ? <p className={styles.error} data-testid="aac-publish-blocked">{t('aac.publish.blocked')}</p> : null}
          </>
        ) : (
          <p className={styles.text}>{t('aac.draft.text', { badges: course.badgeCount })}</p>
        )}
        <DialogAlert message={error} testId="aac-status-error" />
      </div>
    </Dialog>
  );
}

function DeleteCourseDialog({ course, onClose }: { course: AdminAcademyCourse; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const navigate = useNavigate();
  const mutation = useDeleteCourseMutation(course.id);
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    setError(null);
    mutation.mutate(undefined, {
      onSuccess: () => {
        notification.success({ title: t('aac.deleteCourse.done'), description: course.title, placement: 'bottomRight', duration: 4 });
        onClose();
        void navigate('/admin/sellers/academy', { replace: true });
      },
      onError: (failure) => setError(getApiErrorMessage(failure)),
    });
  };
  return (
    <Dialog
      open
      title={t('aac.deleteCourse.title')}
      description={course.title}
      icon={<Trash2 />}
      tone="danger"
      locked={mutation.isPending}
      onClose={onClose}
      testId="aac-delete-course-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={mutation.isPending}>{t('aac.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} danger icon={<Trash2 aria-hidden />} saving={mutation.isPending} savingLabel={t('aac.deleting')} shortcut={false}>{t('aac.deleteCourse.confirm')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.form}>
        <p className={styles.text}>{t('aac.deleteCourse.text', { lessons: course.lessonCount, questions: course.questionCount })}</p>
        <p className={styles.note}><TriangleAlert aria-hidden />{t(course.status === 'PUBLISHED' ? 'aac.deleteCourse.published' : 'aac.deleteCourse.keep', { badges: course.badgeCount })}</p>
        <DialogAlert message={error} testId="aac-delete-error" />
      </div>
    </Dialog>
  );
}

function DeleteItemDialog({ course, kind, id, name, onClose }: { course: AdminAcademyCourse; kind: 'lesson' | 'question'; id: string; name: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const lessonMutation = useDeleteLessonMutation(course.id);
  const questionMutation = useDeleteQuestionMutation(course.id);
  const mutation = kind === 'lesson' ? lessonMutation : questionMutation;
  const [error, setError] = useState<string | null>(null);
  const last = isLastProtected(course, kind === 'lesson' ? course.lessonCount : course.questionCount);
  const submit = () => {
    setError(null);
    mutation.mutate(id, {
      onSuccess: () => {
        notification.success({ title: t(kind === 'lesson' ? 'aac.deleteLesson.done' : 'aac.deleteQuestion.done'), placement: 'bottomRight', duration: 4 });
        onClose();
      },
      onError: (failure) => setError(getApiErrorMessage(failure)),
    });
  };
  return (
    <Dialog
      open
      title={t(kind === 'lesson' ? 'aac.deleteLesson.title' : 'aac.deleteQuestion.title')}
      description={name}
      icon={<Trash2 />}
      tone="danger"
      locked={mutation.isPending}
      onClose={onClose}
      testId="aac-delete-item-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={mutation.isPending}>{t('aac.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} disabled={last} danger icon={<Trash2 aria-hidden />} saving={mutation.isPending} savingLabel={t('aac.deleting')} shortcut={false}>{t('aac.delete')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.form}>
        <p className={styles.text}>{t(kind === 'lesson' ? 'aac.deleteLesson.text' : 'aac.deleteQuestion.text')}</p>
        {last ? <p className={styles.error} data-testid="aac-delete-last">{t(kind === 'lesson' ? 'aac.deleteLesson.last' : 'aac.deleteQuestion.last')}</p> : null}
        <DialogAlert message={error} testId="aac-delete-error" />
      </div>
    </Dialog>
  );
}

function PreviewDialog({ lesson, onClose }: { lesson: AdminAcademyLesson; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Dialog open title={lesson.title} description={t('aac.lesson.previewSub')} icon={<Play />} tone="neutral" width={720} onClose={onClose} testId="aac-preview-dialog">
      <div className={styles.preview}>
        <VideoPlayer src={lesson.videoUrl} label={lesson.title} failedText={t('aac.lesson.videoFailed')} testId="aac-preview-player" />
      </div>
    </Dialog>
  );
}
