import { Circle, CircleCheck, Clock, Ellipsis, FilePen, Film, HardDrive, Info, ListChecks, Megaphone, Pencil, Play, Plus, SearchX, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAdminAcademyCourseQuery } from '../../features/adminAcademy/api/adminAcademyApi';
import { formatDuration, formatSize, publishReadiness } from '../../features/adminAcademy/lib/adminAcademyRules';
import { ACADEMY_LIMITS, type AdminAcademyCourse, type AdminAcademyLesson, type AdminAcademyQuestion } from '../../features/adminAcademy/model/adminAcademyTypes';
import { FraudErrorBlock } from '../../features/adminFraud/ui/FraudStates';
import { isRouteMissing } from '../../features/callEvaluation/api/evaluationApi';
import { useShellLayout } from '../../layouts/AppShell/useShellLayout';
import { getApiErrorStatus } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../shared/lib/tashkentTime';
import { Dialog } from '../../shared/ui/Dialog/Dialog';
import { usePageBack, usePageTitle } from '../../shared/ui/PageHeader/pageTitle';
import { CourseActionDialog, Readiness, type CourseAction } from './components/ActionDialogs';
import { CourseDialog } from './components/CourseDialog';
import { CourseStatusBadge } from './components/CourseStatusBadge';
import { LessonDialog } from './components/LessonDialog';
import { QuestionDialog } from './components/QuestionDialog';
import styles from './AdminAcademyPage.module.css';

type Editor =
  | { kind: 'course' }
  | { kind: 'lesson'; lesson?: AdminAcademyLesson }
  | { kind: 'question'; question?: AdminAcademyQuestion };

/**
 * Kurs (FE-61; admin-akademiya №187 — taxta chizilmagan, sotuvchi kartasi naqshidan): holat (qoralama / e’lon
 * qilingan), darslar (video — BE-08 yuklash), test savollari (to'g'ri javob bilan), e’lon va qoralamaga qaytarish,
 * tahrir va o'chirish. Sarlavha — kurs nomi, yuqorida «‹ Akademiya». Manba — BE-85 `GET /admin/academy/courses/{id}`.
 * Qoida serverda: e’lon uchun kamida bitta dars va savol (409), e’lon qilingan kursning oxirgi darsi yoki savoli
 * o'chirilmaydi (409) — ekran buni oldindan ko'rsatadi, server rad etsa — uning matni.
 */
export default function AdminAcademyCoursePage() {
  const { courseId = '' } = useParams();
  const { t } = useTranslation();
  const layout = useShellLayout();
  const phone = layout === 'phone';
  const wide = layout === 'desktop';
  const query = useAdminAcademyCourseQuery(courseId);
  const course = query.data;
  const [editor, setEditor] = useState<Editor | null>(null);
  const [action, setAction] = useState<CourseAction | null>(null);
  usePageTitle(course?.title ?? t('aac.course.titlePlain'));
  usePageBack({ path: '/admin/sellers/academy', label: t('sel.tab.academy') });

  if (!course) {
    let body: ReactNode;
    const status = getApiErrorStatus(query.error);
    if (query.isPending) body = <div className={styles.skeleton} role="status" aria-label={t('aac.loading')}><span /><span /><span /></div>;
    else if (isRouteMissing(query.error)) body = <div className={styles.missing} role="note" data-testid="aac-course-missing"><Info aria-hidden /><div><strong>{t('aac.missing.title')}</strong><p>{t('aac.missing.text')}</p></div></div>;
    else if (status === 404 || status === 400) {
      body = (
        <div className={styles.notFound} data-testid="aac-course-not-found">
          <SearchX aria-hidden />
          <h3>{t('aac.notFound.title')}</h3>
          <p>{t('aac.notFound.text')}</p>
          <Link className={styles.button} to="/admin/sellers/academy">{t('aac.notFound.back')}</Link>
        </div>
      );
    } else body = <FraudErrorBlock title={t('aac.error.courseTitle')} text={t('aac.error.text')} error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} size="large" testId="aac-course-error" />;
    return <div className={styles.page} data-layout={layout}><section className={styles.block}>{body}</section></div>;
  }

  const head = <CourseHead course={course} phone={phone} onEdit={() => setEditor({ kind: 'course' })} onAction={setAction} />;
  const lessons = <LessonsBlock course={course} onAdd={() => setEditor({ kind: 'lesson' })} onEdit={(lesson) => setEditor({ kind: 'lesson', lesson })} onAction={setAction} />;
  const questions = <QuestionsBlock course={course} onAdd={() => setEditor({ kind: 'question' })} onEdit={(question) => setEditor({ kind: 'question', question })} onAction={setAction} />;
  const about = <AboutBlock course={course} onEdit={() => setEditor({ kind: 'course' })} />;

  return (
    <div className={styles.page} data-layout={layout} data-testid="aac-course-page" data-course={course.id} data-status={course.status}>
      {head}
      {wide ? (
        <div className={styles.columns}>
          <div className={styles.main}>{lessons}{questions}</div>
          <div className={styles.side}>{about}</div>
        </div>
      ) : (
        <>{about}{lessons}{questions}</>
      )}
      {editor?.kind === 'course' ? <CourseDialog course={course} onClose={() => setEditor(null)} /> : null}
      {editor?.kind === 'lesson' ? <LessonDialog course={course} lesson={editor.lesson} onClose={() => setEditor(null)} /> : null}
      {editor?.kind === 'question' ? <QuestionDialog course={course} question={editor.question} onClose={() => setEditor(null)} /> : null}
      <CourseActionDialog key={action ? `${action.kind}` : 'none'} course={course} action={action} onClose={() => setAction(null)} />
    </div>
  );
}

/** Sarlavha bloki: holat, sonlar, e’lon / oxirgi o'zgarish vaqti, amallar va holat izohi (tayyorlik ro'yxati). */
function CourseHead({ course, phone, onEdit, onAction }: { course: AdminAcademyCourse; phone: boolean; onEdit: () => void; onAction: (action: CourseAction) => void }) {
  const { t } = useTranslation();
  const [sheet, setSheet] = useState(false);
  const published = course.status === 'PUBLISHED';
  const facts = [
    t('aac.head.lessons', { count: course.lessonCount }),
    t('aac.head.questions', { count: course.questionCount }),
    t('aac.head.badges', { count: course.badgeCount }),
    published && course.publishedAt ? t('aac.list.publishedAt', { at: tashkentDateTime(course.publishedAt) }) : t('aac.list.updatedAt', { at: tashkentDateTime(course.updatedAt) }),
  ].join(' · ');
  const statusButton = published
    ? <button type="button" className={styles.button} onClick={() => onAction({ kind: 'draft' })} data-testid="aac-to-draft"><FilePen aria-hidden />{t('aac.draft.action')}</button>
    : <button type="button" className={styles.button} data-tone="primary" onClick={() => onAction({ kind: 'publish' })} data-testid="aac-publish"><Megaphone aria-hidden />{t('aac.publish.action')}</button>;
  const run = (next: () => void) => { setSheet(false); window.setTimeout(next); };
  return (
    <section className={styles.head} aria-label={t('aac.head.aria')} data-testid="aac-course-head">
      <div className={styles.headTop}>
        <div className={styles.headText}>
          <div className={styles.headBadges}><CourseStatusBadge status={course.status} /></div>
          <p className={styles.headFacts} data-testid="aac-course-facts">{facts}</p>
        </div>
        <div className={styles.headActions}>
          {statusButton}
          {phone ? (
            <button type="button" className={styles.button} onClick={() => setSheet(true)} aria-label={t('aac.head.more')} title={t('aac.head.more')} data-testid="aac-course-more"><Ellipsis aria-hidden /></button>
          ) : (
            <>
              <button type="button" className={styles.button} onClick={onEdit} data-testid="aac-course-edit"><Pencil aria-hidden />{t('aac.course.edit')}</button>
              <button type="button" className={styles.button} data-tone="danger" onClick={() => onAction({ kind: 'deleteCourse' })} data-testid="aac-course-delete"><Trash2 aria-hidden />{t('aac.delete')}</button>
            </>
          )}
        </div>
      </div>
      {published ? (
        <div className={styles.banner} data-tone="success" role="note" data-testid="aac-banner-published">
          <CircleCheck aria-hidden />
          <div><p className={styles.bannerTitle}>{t('aac.banner.publishedTitle')}</p><p>{t('aac.banner.publishedText')}</p></div>
        </div>
      ) : (
        <div className={styles.banner} data-tone="warning" role="note" data-testid="aac-banner-draft">
          <FilePen aria-hidden />
          <div>
            <p className={styles.bannerTitle}>{t('aac.banner.draftTitle')}</p>
            <p>{t(publishReadiness(course).ready ? 'aac.banner.draftReady' : 'aac.banner.draftText')}</p>
            <Readiness course={course} />
          </div>
        </div>
      )}
      <Dialog open={sheet} onClose={() => setSheet(false)} title={t('aac.head.sheet')} description={course.title} icon={<Ellipsis />} tone="neutral" testId="aac-course-sheet">
        <div className={styles.sheetList}>
          <button type="button" className={styles.sheetItem} onClick={() => run(onEdit)}><Pencil aria-hidden />{t('aac.course.edit')}</button>
          <button type="button" className={styles.sheetItem} data-tone="danger" onClick={() => run(() => onAction({ kind: 'deleteCourse' }))}><Trash2 aria-hidden />{t('aac.deleteCourse.title')}</button>
        </div>
      </Dialog>
    </section>
  );
}

function AboutBlock({ course, onEdit }: { course: AdminAcademyCourse; onEdit: () => void }) {
  const { t } = useTranslation();
  return (
    <section className={styles.block} aria-labelledby="aac-about" data-testid="aac-about">
      <div className={styles.blockHead}>
        <div className={styles.blockTitle}><h2 id="aac-about">{t('aac.about.title')}</h2></div>
        <button type="button" className={styles.iconButton} onClick={onEdit} aria-label={t('aac.course.edit')} title={t('aac.course.edit')}><Pencil aria-hidden /></button>
      </div>
      {course.description ? <p className={styles.text} data-testid="aac-about-text">{course.description}</p> : <p className={styles.muted}>{t('aac.about.empty')}</p>}
      <dl className={styles.facts}>
        <dt>{t('aac.position')}</dt><dd>{course.position}</dd>
        <dt>{t('aac.about.badges')}</dt><dd>{course.badgeCount}</dd>
      </dl>
      <p className={styles.note}><Info aria-hidden />{t('aac.about.note')}</p>
    </section>
  );
}

function LessonsBlock({ course, onAdd, onEdit, onAction }: { course: AdminAcademyCourse; onAdd: () => void; onEdit: (lesson: AdminAcademyLesson) => void; onAction: (action: CourseAction) => void }) {
  const { t } = useTranslation();
  const full = course.lessons.length >= ACADEMY_LIMITS.maxLessons;
  return (
    <section className={styles.block} aria-labelledby="aac-lessons" data-testid="aac-lessons">
      <div className={styles.blockHead}>
        <div className={styles.blockTitle}>
          <h2 id="aac-lessons">{course.lessons.length ? t('aac.lessons.title', { count: course.lessons.length }) : t('aac.lessons.titlePlain')}</h2>
          <p>{t('aac.lessons.sub', { max: ACADEMY_LIMITS.maxLessons })}</p>
        </div>
        <button type="button" className={styles.button} data-size="small" onClick={onAdd} disabled={full} title={full ? t('aac.lessons.full', { max: ACADEMY_LIMITS.maxLessons }) : undefined} data-testid="aac-add-lesson"><Plus aria-hidden />{t('aac.lesson.add')}</button>
      </div>
      {course.lessons.length ? (
        <ol className={styles.items}>
          {course.lessons.map((lesson, index) => (
            <li key={lesson.id} data-testid={`aac-lesson-${lesson.id}`}>
              <div className={styles.item}>
                <span className={styles.itemNo} aria-hidden>{index + 1}</span>
                <div className={styles.itemMain}>
                  <p className={styles.itemTitle}>{lesson.title}</p>
                  {lesson.description ? <p className={styles.itemText}>{lesson.description}</p> : null}
                  <p className={styles.itemMeta}>
                    <span><Clock aria-hidden />{lesson.durationSec ? formatDuration(lesson.durationSec) : t('aac.lesson.noDuration')}</span>
                    <span><HardDrive aria-hidden />{formatSize(lesson.size)} · {lesson.mimeType.replace('video/', '').toUpperCase()}</span>
                    <span>{t('aac.positionShort', { n: lesson.position })}</span>
                  </p>
                </div>
                <div className={styles.itemActions}>
                  <button type="button" className={styles.iconButton} onClick={() => onAction({ kind: 'preview', lesson })} aria-label={t('aac.lesson.preview', { name: lesson.title })} title={t('aac.lesson.preview', { name: lesson.title })}><Play aria-hidden /></button>
                  <button type="button" className={styles.iconButton} onClick={() => onEdit(lesson)} aria-label={t('aac.lesson.edit', { name: lesson.title })} title={t('aac.lesson.edit', { name: lesson.title })}><Pencil aria-hidden /></button>
                  <button type="button" className={styles.iconButton} data-tone="danger" onClick={() => onAction({ kind: 'deleteLesson', lesson })} aria-label={t('aac.lesson.delete', { name: lesson.title })} title={t('aac.lesson.delete', { name: lesson.title })}><Trash2 aria-hidden /></button>
                </div>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <div className={styles.blockEmpty} data-testid="aac-lessons-empty">
          <Film aria-hidden />
          <div><strong>{t('aac.lessons.empty')}</strong><p>{t('aac.lessons.emptyText')}</p></div>
        </div>
      )}
    </section>
  );
}

function QuestionsBlock({ course, onAdd, onEdit, onAction }: { course: AdminAcademyCourse; onAdd: () => void; onEdit: (question: AdminAcademyQuestion) => void; onAction: (action: CourseAction) => void }) {
  const { t } = useTranslation();
  const full = course.questions.length >= ACADEMY_LIMITS.maxQuestions;
  return (
    <section className={styles.block} aria-labelledby="aac-questions" data-testid="aac-questions">
      <div className={styles.blockHead}>
        <div className={styles.blockTitle}>
          <h2 id="aac-questions">{course.questions.length ? t('aac.questions.title', { count: course.questions.length }) : t('aac.questions.titlePlain')}</h2>
          <p>{t('aac.questions.sub')}</p>
        </div>
        <button type="button" className={styles.button} data-size="small" onClick={onAdd} disabled={full} title={full ? t('aac.questions.full', { max: ACADEMY_LIMITS.maxQuestions }) : undefined} data-testid="aac-add-question"><Plus aria-hidden />{t('aac.question.add')}</button>
      </div>
      {course.questions.length ? (
        <ol className={styles.items}>
          {course.questions.map((question, index) => (
            <li key={question.id} data-testid={`aac-question-${question.id}`}>
              <div className={styles.item}>
                <span className={styles.itemNo} aria-hidden>{index + 1}</span>
                <div className={styles.itemMain}>
                  <p className={styles.itemTitle}>{question.text}</p>
                  <ul className={styles.options} aria-label={t('aac.question.options')}>
                    {question.options.map((option, position) => (
                      <li key={position} className={styles.option} data-correct={position === question.correctIndex || undefined}>
                        {position === question.correctIndex ? <CircleCheck aria-hidden /> : <Circle aria-hidden />}
                        <span>{option}{position === question.correctIndex ? <span className={styles.visuallyHidden}> — {t('aac.question.correct')}</span> : null}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className={styles.itemActions}>
                  <button type="button" className={styles.iconButton} onClick={() => onEdit(question)} aria-label={t('aac.question.edit', { n: index + 1 })} title={t('aac.question.edit', { n: index + 1 })}><Pencil aria-hidden /></button>
                  <button type="button" className={styles.iconButton} data-tone="danger" onClick={() => onAction({ kind: 'deleteQuestion', question })} aria-label={t('aac.question.delete', { n: index + 1 })} title={t('aac.question.delete', { n: index + 1 })}><Trash2 aria-hidden /></button>
                </div>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <div className={styles.blockEmpty} data-testid="aac-questions-empty">
          <ListChecks aria-hidden />
          <div><strong>{t('aac.questions.empty')}</strong><p>{t('aac.questions.emptyText')}</p></div>
        </div>
      )}
    </section>
  );
}
