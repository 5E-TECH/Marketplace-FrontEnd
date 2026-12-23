import { Award, ChevronRight, GraduationCap, Info } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAcademyBadgesQuery, useAcademyCoursesQuery } from '../../features/sellerAcademy/api/academyApi';
import { academySummary, courseState, lessonsPercent, percentText } from '../../features/sellerAcademy/lib/academyRules';
import type { AcademyBadge, AcademyCourseSummary } from '../../features/sellerAcademy/model/academyTypes';
import { useShellLayout } from '../../layouts/AppShell/useShellLayout';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { tashkentDay } from '../../shared/lib/tashkentTime';
import { CardError, CardMissing, CardSkeleton } from './components/CardStates';
import { CourseStateBadge } from './components/CourseStateBadge';
import styles from './AffiliateAcademyPage.module.css';

/**
 * Sotuvchi «Akademiya» (FE-60, SOT-11; sotuvchi-akademiya №89): kurslar va progress — boshlanmagan, jarayonda,
 * tugatilgan (belgi), bo'sh. Manba — BE-85 `GET /affiliate/academy/courses` (faqat e’lon qilingan kurslar) va
 * `GET /affiliate/academy/badges`. Server akademiyani bermasa (404 «Cannot GET») — ochiq matn, soxta kurs yo'q.
 * Dizayn taxtasi chizilmagan: E uslubi «Sifat va choralar» sahifasidan.
 */
export default function AffiliateAcademyPage() {
  const phone = useShellLayout() === 'phone';
  const courses = useAcademyCoursesQuery();
  const badges = useAcademyBadgesQuery();
  const list = courses.data?.available ? courses.data.data : null;
  const missing = courses.data?.available === false;
  const error = courses.isError && !courses.data;
  const passPercent = list?.[0]?.progress.passPercent ?? null;

  return (
    <div className={styles.page} data-layout={phone ? 'phone' : undefined} data-testid="acad-page">
      <Banner courses={list} loading={courses.isPending} passPercent={passPercent} />
      <div className={styles.body}>
        <div className={styles.main}>
          <CoursesCard
            loading={courses.isPending}
            error={error}
            missing={missing}
            courses={list}
            onRetry={() => void courses.refetch()}
          />
        </div>
        <div className={styles.aside}>
          <BadgesCard
            loading={badges.isPending}
            error={badges.isError && !badges.data}
            missing={badges.data?.available === false}
            badges={badges.data?.available ? badges.data.data : []}
            onRetry={() => void badges.refetch()}
          />
          <HowCard passPercent={passPercent} />
        </div>
      </div>
    </div>
  );
}

/** Yuqori karta: akademiya nima beradi va kurslar soni holat bo'yicha (kurslar kelmagan bo'lsa — sonlarsiz). */
function Banner({ courses, loading, passPercent }: { courses: AcademyCourseSummary[] | null; loading: boolean; passPercent: number | null }) {
  const { t } = useTranslation();
  const summary = courses ? academySummary(courses) : null;
  const value = (count: number | undefined) => (count === undefined ? (loading ? '…' : '—') : count);
  return (
    <section className={styles.card} aria-labelledby="acad-banner" data-testid="acad-banner">
      <div className={styles.bannerHead}>
        <div className={styles.bannerMain}>
          <span className={styles.toneIcon} data-tone={summary && summary.total > 0 && summary.done === summary.total ? 'success' : 'action'} aria-hidden><GraduationCap /></span>
          <div className={styles.bannerText}>
            <h2 id="acad-banner">{t('acad.banner.title')}</h2>
            <p>{passPercent === null ? t('acad.banner.textPlain') : t('acad.banner.text', { pass: passPercent })}</p>
          </div>
        </div>
      </div>
      <dl className={styles.stats} data-testid="acad-stats">
        <div data-stat="total"><dt>{t('acad.stats.total')}</dt><dd>{value(summary?.total)}</dd></div>
        <div data-stat="done"><dt>{t('acad.stats.done')}</dt><dd>{value(summary?.done)}</dd></div>
        <div data-stat="inProgress"><dt>{t('acad.stats.inProgress')}</dt><dd>{value(summary?.inProgress)}</dd></div>
        <div data-stat="notStarted"><dt>{t('acad.stats.notStarted')}</dt><dd>{value(summary?.notStarted)}</dd></div>
      </dl>
    </section>
  );
}

interface CoursesCardProps {
  loading: boolean;
  error: boolean;
  missing: boolean;
  courses: AcademyCourseSummary[] | null;
  onRetry: () => void;
}

/** «Kurslar — N ta»: har kurs — holat, ko'rilgan darslar, test natijasi va «Boshlash / Davom etish / Ochish». */
function CoursesCard({ loading, error, missing, courses, onRetry }: CoursesCardProps) {
  const { t } = useTranslation();
  let body;
  if (error) body = <CardError onRetry={onRetry} testId="acad-courses-error" />;
  else if (loading) body = <CardSkeleton widths={[70, 92, 40, 64, 88]} />;
  else if (missing || !courses) body = <CardMissing testId="acad-courses-missing" />;
  else if (!courses.length) {
    body = (
      <div className={styles.empty} data-testid="acad-empty">
        <span className={styles.emptyIcon} aria-hidden><GraduationCap /></span>
        <h3>{t('acad.empty.title')}</h3>
        <p>{t('acad.empty.text')}</p>
      </div>
    );
  } else {
    body = <ul className={styles.courses} aria-label={t('acad.courses.titlePlain')}>{courses.map((course) => <CourseItem key={course.id} course={course} />)}</ul>;
  }
  return (
    <section className={styles.card} aria-labelledby="acad-courses" data-testid="acad-courses">
      <div className={styles.cardHead}>
        <div className={styles.cardTitle}>
          <h2 id="acad-courses">{courses && courses.length ? t('acad.courses.title', { count: courses.length }) : t('acad.courses.titlePlain')}</h2>
          <span>{t('acad.courses.sub')}</span>
        </div>
      </div>
      {body}
    </section>
  );
}

function CourseItem({ course }: { course: AcademyCourseSummary }) {
  const { t } = useTranslation();
  const { progress } = course;
  const state = courseState(progress);
  const percent = lessonsPercent(progress);
  const lessons = t('acad.lessonsViewed', { viewed: progress.lessonsViewed, total: progress.lessonsTotal });
  let test: string;
  if (progress.badge) test = t('acad.test.passedOn', { score: percentText(progress.badge.scorePercent), date: tashkentDay(progress.badge.awardedAt) });
  else if (progress.bestScorePercent === null) test = t('acad.test.notTaken', { count: course.questionCount, pass: progress.passPercent });
  else test = t(progress.testPassed ? 'acad.test.bestPassed' : 'acad.test.best', { score: percentText(progress.bestScorePercent), pass: progress.passPercent });
  const action = t(state === 'notStarted' ? 'acad.action.start' : state === 'inProgress' ? 'acad.action.continue' : 'acad.action.open');
  return (
    <li className={styles.course} data-testid={`acad-course-${course.id}`} data-state={state}>
      <div className={styles.courseMain}>
        <div className={styles.courseHead}>
          <h3 className={styles.courseTitle}>{course.title}</h3>
          <CourseStateBadge state={state} />
        </div>
        {course.description ? <p className={styles.courseText}>{course.description}</p> : null}
        <p className={styles.courseFacts}>
          <span data-testid="acad-course-test">{test}</span>
        </p>
      </div>
      <div className={styles.courseSide}>
        <div className={styles.progress} data-done={state === 'done' || undefined} data-testid="acad-course-progress">
          <span>{lessons}</span>
          <progress max={100} value={percent} aria-label={t('acad.progressAria', { title: course.title, viewed: progress.lessonsViewed, total: progress.lessonsTotal })} />
        </div>
        <Link
          to={`/affiliate/academy/${course.id}`}
          className={`${styles.button} ${state === 'done' ? '' : styles.primary}`}
          aria-label={`${action}: ${course.title}`}
          data-testid="acad-course-open"
        >
          {action}
          <ChevronRight aria-hidden />
        </Link>
      </div>
    </li>
  );
}

interface BadgesCardProps {
  loading: boolean;
  error: boolean;
  missing: boolean;
  badges: AcademyBadge[];
  onRetry: () => void;
}

/** «Belgilarim» — kurs yopilgan bo'lsa ham saqlanadi; profilda ham shu ro'yxat. */
function BadgesCard({ loading, error, missing, badges, onRetry }: BadgesCardProps) {
  const { t } = useTranslation();
  let body;
  if (error) body = <CardError onRetry={onRetry} testId="acad-badges-error" />;
  else if (loading) body = <CardSkeleton widths={[80, 56]} />;
  else if (missing) body = <CardMissing testId="acad-badges-missing" />;
  else if (!badges.length) body = <p className={styles.muted} data-testid="acad-badges-empty">{t('acad.badges.empty')}</p>;
  else {
    body = (
      <ul className={styles.badges} aria-label={t('acad.badges.titlePlain')}>
        {badges.map((badge) => (
          <li key={badge.courseId} data-testid={`acad-badge-${badge.courseId}`}>
            <span className={styles.badgeIcon} aria-hidden><Award /></span>
            <span className={styles.badgeText}>
              <b>{badge.courseTitle}</b>
              <span>{t('acad.badge.line', { score: percentText(badge.scorePercent), date: tashkentDay(badge.awardedAt) })}</span>
            </span>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <section className={styles.card} aria-labelledby="acad-badges" data-testid="acad-badges">
      <div className={styles.cardHead}>
        <div className={styles.cardTitle}>
          <h2 id="acad-badges">{badges.length ? t('acad.badges.title', { count: badges.length }) : t('acad.badges.titlePlain')}</h2>
        </div>
        <Link className={styles.headLink} to="/profile">{t('acad.badges.profile')}<ChevronRight aria-hidden /></Link>
      </div>
      {body}
    </section>
  );
}

/** «Qanday ishlaydi»: dars, test (chegara serverdan), qayta topshirish va belgi. */
function HowCard({ passPercent }: { passPercent: number | null }) {
  const { t } = useTranslation();
  return (
    <section className={styles.card} aria-labelledby="acad-how" data-testid="acad-how">
      <div className={styles.cardHead}><div className={styles.cardTitle}><h2 id="acad-how">{t('acad.how.title')}</h2></div></div>
      <ul className={styles.rules}>
        <li><b>{t('acad.how.lessons.title')}</b><span>{t('acad.how.lessons.text')}</span></li>
        <li><b>{t('acad.how.test.title')}</b><span>{passPercent === null ? t('acad.how.test.textPlain') : t('acad.how.test.text', { pass: passPercent })}</span></li>
        <li><b>{t('acad.how.retry.title')}</b><span>{t('acad.how.retry.text')}</span></li>
        <li><b>{t('acad.how.badge.title')}</b><span>{t('acad.how.badge.text')}</span></li>
      </ul>
      <p className={styles.info}><Info aria-hidden />{t('acad.how.note')}</p>
    </section>
  );
}
