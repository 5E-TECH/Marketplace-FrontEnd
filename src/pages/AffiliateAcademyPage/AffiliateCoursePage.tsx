import { Award, ChevronLeft, ChevronRight, SearchX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { isRouteMissing } from '../../features/callEvaluation/api/evaluationApi';
import { useAcademyCourseQuery } from '../../features/sellerAcademy/api/academyApi';
import { stepOf, type AcademyStep } from '../../features/sellerAcademy/lib/academyRules';
import { useShellLayout } from '../../layouts/AppShell/useShellLayout';
import { getApiErrorStatus } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { usePageTitle } from '../../shared/ui/PageHeader/pageTitle';
import { CardError, CardMissing, CardSkeleton } from './components/CardStates';
import { LessonCard } from './components/LessonCard';
import { OutlineCard } from './components/OutlineCard';
import { TestCard } from './components/TestCard';
import styles from './AffiliateAcademyPage.module.css';

/**
 * Kurs: dars va test (FE-60, SOT-11; sotuvchi-dars №90) — video; test; o'tdi; o'tmadi; belgi. Sarlavha — kurs nomi,
 * yuqorida «‹ Akademiya». Qadam URL da: `?lesson=<id>` yoki `?step=test`; berilmasa — birinchi ko'rilmagan dars
 * (hammasi ko'rilgan — test) va URL ga yoziladi: dars ko'rilgach sahifa o'z-o'zidan keyingisiga sakramaydi.
 * Manba — BE-85 `GET /affiliate/academy/courses/{id}`; yopilgan yoki o'chirilgan kurs — 404 «Kurs topilmadi».
 */
export default function AffiliateCoursePage() {
  const { courseId = '' } = useParams();
  const { t } = useTranslation();
  const phone = useShellLayout() === 'phone';
  const query = useAcademyCourseQuery(courseId);
  const [params, setParams] = useSearchParams();
  const [awarded, setAwarded] = useState(false);
  const mainRef = useRef<HTMLDivElement | null>(null);
  const course = query.data;
  usePageTitle(course?.title);

  const step = course ? stepOf(course, params.get('lesson'), params.get('step')) : null;
  const pinned = Boolean(params.get('lesson') || params.get('step'));
  // Birinchi ochilishda qadam URL ga yoziladi (orqaga tugmasi tarixini ko'paytirmasdan).
  useEffect(() => {
    if (!step || pinned) return;
    const next = new URLSearchParams(params);
    if (step.kind === 'lesson') next.set('lesson', step.lessonId);
    else next.set('step', 'test');
    setParams(next, { replace: true });
  }, [step, pinned, params, setParams]);

  const select = (next: AcademyStep) => {
    const search = new URLSearchParams(params);
    if (next.kind === 'lesson') {
      search.set('lesson', next.lessonId);
      search.delete('step');
    } else {
      search.set('step', 'test');
      search.delete('lesson');
    }
    setParams(search);
    // Telefonda tarkib pastda — tanlangan dars ko'rinsin.
    if (phone) mainRef.current?.scrollIntoView({ block: 'start' });
  };

  if (!course) {
    let body;
    if (query.isPending) body = <CardSkeleton widths={[60, 100, 100, 72, 40]} />;
    else if (isRouteMissing(query.error)) body = <CardMissing testId="acad-course-route-missing" />;
    else if (getApiErrorStatus(query.error) === 404 || getApiErrorStatus(query.error) === 400) body = <NotFound />;
    else body = <CardError onRetry={() => void query.refetch()} testId="acad-course-error" />;
    return (
      <div className={styles.page} data-layout={phone ? 'phone' : undefined} data-testid="acad-course-page">
        <section className={styles.card} aria-label={t('acad.title')} data-testid="acad-course-state-card">{body}</section>
      </div>
    );
  }

  const lesson = step?.kind === 'lesson' ? course.lessons.find((item) => item.id === step.lessonId) ?? null : null;
  return (
    <div className={`${styles.page} ${styles.coursePage}`} data-layout={phone ? 'phone' : undefined} data-testid="acad-course-page" data-course={course.id}>
      <div className={styles.body}>
        <div className={styles.main} ref={mainRef}>
          {awarded ? (
            <div className={styles.award} role="status" data-testid="acad-awarded">
              <Award aria-hidden />
              <div>
                <p>{t('acad.award.title')}</p>
                <p>{t('acad.award.text', { title: course.title })}</p>
                <Link className={styles.headLink} to="/profile">{t('acad.award.profile')}<ChevronRight aria-hidden /></Link>
              </div>
            </div>
          ) : null}
          {lesson ? <LessonCard key={lesson.id} course={course} lesson={lesson} onSelect={select} onAwarded={() => setAwarded(true)} /> : null}
          {step?.kind === 'test' ? <TestCard key={course.id} course={course} onSelect={select} /> : null}
          {!step ? <section className={styles.card}><p className={styles.muted} data-testid="acad-course-blank">{t('acad.course.blank')}</p></section> : null}
        </div>
        <div className={styles.aside}>
          <OutlineCard course={course} step={step} onSelect={select} />
          {course.description ? (
            <section className={styles.card} aria-labelledby="acad-about" data-testid="acad-about">
              <div className={styles.cardHead}><div className={styles.cardTitle}><h2 id="acad-about">{t('acad.course.about')}</h2></div></div>
              <p className={styles.text}>{course.description}</p>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** Kurs yo'q: yopilgan (qoralama) yoki o'chirilgan — server 404. */
function NotFound() {
  const { t } = useTranslation();
  return (
    <div className={styles.empty} data-testid="acad-course-not-found">
      <span className={styles.emptyIcon} aria-hidden><SearchX /></span>
      <h3>{t('acad.notFound.title')}</h3>
      <p>{t('acad.notFound.text')}</p>
      <Link className={styles.button} to="/affiliate/academy"><ChevronLeft aria-hidden />{t('acad.notFound.back')}</Link>
    </div>
  );
}
