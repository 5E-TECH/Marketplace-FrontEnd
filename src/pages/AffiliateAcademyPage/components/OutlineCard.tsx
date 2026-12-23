import { Check, ListChecks } from 'lucide-react';
import { badgeMissing, courseState, durationText, lessonsPercent, percentText, type AcademyStep } from '../../../features/sellerAcademy/lib/academyRules';
import type { AcademyCourse } from '../../../features/sellerAcademy/model/academyTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDay } from '../../../shared/lib/tashkentTime';
import styles from '../AffiliateAcademyPage.module.css';
import { CourseStateBadge } from './CourseStateBadge';

interface OutlineCardProps {
  course: AcademyCourse;
  step: AcademyStep | null;
  onSelect: (step: AcademyStep) => void;
}

/**
 * «Kurs tarkibi» (sotuvchi-dars): holat, ko'rilgan darslar, darslar ro'yxati (ko'rilgani — belgi bilan), test va belgi
 * uchun nima qolgani. Hammasi server `progress` idan.
 */
export function OutlineCard({ course, step, onSelect }: OutlineCardProps) {
  const { t } = useTranslation();
  const { progress } = course;
  const state = courseState(progress);
  const missing = badgeMissing(progress);
  let testLine: string;
  if (progress.bestScorePercent === null) testLine = t('acad.outline.testNone', { count: course.questions.length });
  else testLine = t(progress.testPassed ? 'acad.outline.testPassed' : 'acad.outline.testBest', { count: course.questions.length, score: percentText(progress.bestScorePercent) });

  return (
    <section className={styles.card} aria-labelledby="acad-outline" data-testid="acad-outline" data-state={state}>
      <div className={styles.cardHead}>
        <div className={styles.cardTitle}><h2 id="acad-outline">{t('acad.outline.title')}</h2></div>
        <CourseStateBadge state={state} />
      </div>
      <div className={styles.progress} data-done={state === 'done' || undefined} data-testid="acad-outline-progress">
        <span>{t('acad.lessonsViewed', { viewed: progress.lessonsViewed, total: progress.lessonsTotal })}</span>
        <progress max={100} value={lessonsPercent(progress)} aria-label={t('acad.progressAria', { title: course.title, viewed: progress.lessonsViewed, total: progress.lessonsTotal })} />
      </div>
      <ol className={styles.outline} aria-label={t('acad.outline.title')}>
        {course.lessons.map((lesson, index) => {
          const current = step?.kind === 'lesson' && step.lessonId === lesson.id;
          const duration = durationText(lesson.durationSec);
          const sub = [duration, lesson.viewed ? t('acad.lesson.viewedShort') : null].filter(Boolean).join(' · ');
          return (
            <li key={lesson.id}>
              <button
                type="button"
                className={styles.step}
                aria-current={current ? 'step' : undefined}
                data-done={lesson.viewed || undefined}
                data-testid={`acad-outline-lesson-${lesson.id}`}
                onClick={() => onSelect({ kind: 'lesson', lessonId: lesson.id })}
              >
                <span className={styles.stepMark} aria-hidden>{lesson.viewed ? <Check /> : index + 1}</span>
                <span className={styles.stepText}>
                  <b>{lesson.title}</b>
                  {sub ? <span>{sub}</span> : null}
                </span>
              </button>
            </li>
          );
        })}
        {course.questions.length ? (
          <li>
            <button
              type="button"
              className={styles.step}
              aria-current={step?.kind === 'test' ? 'step' : undefined}
              data-done={progress.testPassed || undefined}
              data-testid="acad-outline-test"
              onClick={() => onSelect({ kind: 'test' })}
            >
              <span className={styles.stepMark} aria-hidden>{progress.testPassed ? <Check /> : <ListChecks />}</span>
              <span className={styles.stepText}>
                <b>{t('acad.test.title')}</b>
                <span>{testLine}</span>
              </span>
            </button>
          </li>
        ) : null}
      </ol>
      {progress.badge ? (
        <div className={styles.need} data-tone="success" data-testid="acad-outline-badge">
          <p>{t('acad.outline.badgeDone')}</p>
          <p>{t('acad.badge.line', { score: percentText(progress.badge.scorePercent), date: tashkentDay(progress.badge.awardedAt) })}</p>
        </div>
      ) : (
        <div className={styles.need} data-testid="acad-outline-need">
          <p>{t('acad.outline.needTitle')}</p>
          {missing.lessonsLeft ? <p>{t('acad.outline.needLessons', { count: missing.lessonsLeft })}</p> : null}
          {missing.testNeeded ? <p>{t('acad.outline.needTest', { pass: progress.passPercent })}</p> : null}
          {/* Hammasi bajarilgan, belgi yo'q (darslar keyin o'zgargan) — belgi keyingi «ko'rildi» yoki o'tgan urinish bilan beriladi. */}
          {!missing.lessonsLeft && !missing.testNeeded ? <p>{t('acad.outline.needRetake')}</p> : null}
        </div>
      )}
    </section>
  );
}
