import { ChevronRight, CloudOff, GraduationCap, Plus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAdminAcademyCoursesQuery } from '../../features/adminAcademy/api/adminAcademyApi';
import { courseCounts, type StatusFilter } from '../../features/adminAcademy/lib/adminAcademyRules';
import { ACADEMY_COURSE_STATUSES, type AcademyCourseStatus, type AdminAcademyCourseSummary } from '../../features/adminAcademy/model/adminAcademyTypes';
import { FraudErrorBlock } from '../../features/adminFraud/ui/FraudStates';
import { SellersSectionTabs } from '../../features/adminSellers/ui/SellersSectionTabs';
import { useShellLayout } from '../../layouts/AppShell/useShellLayout';
import type { TranslationKey } from '../../shared/i18n/translations';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../shared/lib/tashkentTime';
import list from '../AdminSellersPage/AdminSellersPage.module.css';
import { CourseStatusBadge } from './components/CourseStatusBadge';
import { CourseDialog } from './components/CourseDialog';
import styles from './AdminAcademyPage.module.css';

const FILTER_VIEW: Record<StatusFilter, { label: TranslationKey; sub: TranslationKey; dot?: 'success' | 'warning' }> = {
  ALL: { label: 'aac.count.ALL', sub: 'aac.count.ALLSub' },
  PUBLISHED: { label: 'aac.status.PUBLISHED', sub: 'aac.count.PUBLISHEDSub', dot: 'success' },
  DRAFT: { label: 'aac.status.DRAFT', sub: 'aac.count.DRAFTSub', dot: 'warning' },
};

/**
 * Admin «Akademiya» (FE-61, SOT-11; admin-akademiya №187 — taxta chizilmagan, karkas-E: «Sotuvchilar» bo'limidagi
 * tab): kurslar — qoralama va e’lon qilingan, darslar, test savollari va tugatganlar (belgi olgan sotuvchilar) soni.
 * Manba — BE-85 `GET /admin/academy/courses` (sahifasiz, tartib bo'yicha); holat kartalari ro'yxatni filtrlaydi.
 * Ko'rinish «Sahifalar» tabidan (holat kartalari, panel, jadval; telefonda kartalar). Server yo'lni bermasa (404
 * «Cannot GET») — ochiq izoh, soxta kurs yo'q.
 */
export default function AdminAcademyPage() {
  const { t } = useTranslation();
  const layout = useShellLayout();
  const phone = layout === 'phone';
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useState(false);
  const query = useAdminAcademyCoursesQuery();
  const courses = query.data?.available ? query.data.data : null;
  const missing = query.data?.available === false;
  const raw = params.get('holat');
  const filter: StatusFilter = (ACADEMY_COURSE_STATUSES as readonly string[]).includes(raw ?? '') ? raw as AcademyCourseStatus : 'ALL';
  const counts = courses ? courseCounts(courses) : null;
  const visible = courses ? courses.filter((course) => filter === 'ALL' || course.status === filter) : [];

  const setFilter = (next: StatusFilter) => {
    const search = new URLSearchParams(params);
    if (next === 'ALL' || next === filter) search.delete('holat');
    else search.set('holat', next);
    setParams(search, { replace: true });
  };

  const countCards = (
    <div className={`${list.counts} ${styles.counts}`} role="group" aria-label={t('aac.count.aria')} data-testid="aac-counts">
      {(['ALL', ...ACADEMY_COURSE_STATUSES] as const).map((value) => {
        const view = FILTER_VIEW[value];
        return (
          <button key={value} type="button" className={list.countCard} aria-pressed={filter === value} onClick={() => setFilter(value)} data-testid={`aac-count-${value}`}>
            <span className={list.countLabel}>{view.dot ? <span className={list.dot} data-tone={view.dot} aria-hidden /> : null}{t(view.label)}</span>
            <span className={list.countValue}>{counts ? counts[value] : '—'}</span>
            <span className={list.countSub}>{t(view.sub)}</span>
          </button>
        );
      })}
      <div className={`${list.countCard} ${styles.countInfo}`} data-testid="aac-count-badges">
        <span className={list.countLabel}>{t('aac.count.badges')}</span>
        <span className={list.countValue}>{counts ? counts.badges : '—'}</span>
        <span className={list.countSub}>{t('aac.count.badgesSub')}</span>
      </div>
    </div>
  );

  const body = (): ReactNode => {
    if (query.isError && !query.data) return <FraudErrorBlock title={t('aac.error.title')} text={t('aac.error.text')} error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} testId="aac-error" />;
    if (!query.data) return <div className={list.loading} role="status" aria-label={t('aac.loading')}><span /><span /><span /></div>;
    if (missing || !courses) {
      return (
        <div className={styles.missing} role="note" data-testid="aac-missing">
          <CloudOff aria-hidden />
          <div><strong>{t('aac.missing.title')}</strong><p>{t('aac.missing.text')}</p></div>
        </div>
      );
    }
    if (!courses.length) {
      return (
        <div className={list.emptyState} data-testid="aac-empty">
          <span className={list.emptyStateIcon} aria-hidden><GraduationCap /></span>
          <h3>{t('aac.empty.title')}</h3>
          <p>{t('aac.empty.text')}</p>
          <button type="button" className={styles.button} data-tone="primary" onClick={() => setCreating(true)}><Plus aria-hidden />{t('aac.course.add')}</button>
        </div>
      );
    }
    if (!visible.length) {
      return (
        <div className={list.emptyRow} data-testid="aac-filter-empty">
          <span className={list.emptyIcon} aria-hidden><GraduationCap /></span>
          <span className={list.emptyText}>
            <span className={list.emptyTitle}>{t(filter === 'PUBLISHED' ? 'aac.empty.PUBLISHED' : 'aac.empty.DRAFT')}</span>
            <span className={list.emptyHint}>{t('aac.empty.filterHint')}</span>
          </span>
          <button type="button" className={list.ghostButton} onClick={() => setFilter('ALL')}>{t('aac.empty.showAll')}</button>
        </div>
      );
    }
    return phone ? <CourseCards courses={visible} /> : <CourseTable courses={visible} compact={layout !== 'desktop'} onOpen={(id) => void navigate(`/admin/sellers/academy/${id}`)} />;
  };

  const title = courses ? t(filter === 'ALL' ? 'aac.list.title' : 'aac.list.titleStatus', { count: visible.length, status: filter === 'ALL' ? '' : t(FILTER_VIEW[filter].label) }) : t('aac.list.titlePlain');

  return (
    <div className={list.page} data-layout={layout === 'desktop' ? 'desktop' : layout === 'phone' ? 'phone' : 'tablet'} data-testid="aac-page">
      <div className={list.top}><SellersSectionTabs current="academy" /></div>
      {countCards}
      <section className={list.panel} aria-labelledby="aac-list-title" data-testid="aac-panel">
        <div className={list.panelHead}>
          <div className={list.panelTitle}>
            <h2 id="aac-list-title">{title}</h2>
            <p>{t('aac.list.sub')}</p>
          </div>
          {courses?.length ? (
            <button type="button" className={styles.button} data-tone="primary" data-size="small" onClick={() => setCreating(true)} data-testid="aac-add-course">
              <Plus aria-hidden />{t('aac.course.add')}
            </button>
          ) : null}
        </div>
        {body()}
        <p className={`${list.footnote} ${styles.footnote}`}>{t('aac.list.foot')}</p>
      </section>
      {creating ? <CourseDialog onClose={() => setCreating(false)} onCreated={(id) => void navigate(`/admin/sellers/academy/${id}`)} /> : null}
    </div>
  );
}

function updatedText(course: AdminAcademyCourseSummary, t: ReturnType<typeof useTranslation>['t']): string {
  return course.status === 'PUBLISHED' && course.publishedAt
    ? t('aac.list.publishedAt', { at: tashkentDateTime(course.publishedAt) })
    : t('aac.list.updatedAt', { at: tashkentDateTime(course.updatedAt) });
}

/** Desktop va planshet: kurs, holat, darslar, savollar, tugatganlar, oxirgi o'zgarish. Qator bosilsa — kurs sahifasi. */
function CourseTable({ courses, compact, onOpen }: { courses: AdminAcademyCourseSummary[]; compact: boolean; onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  return (
    <div className={list.tableWrap}>
      <table className={list.table} data-testid="aac-table">
        <thead>
          <tr>
            <th scope="col">{t('aac.col.course')}</th>
            <th scope="col">{t('aac.col.status')}</th>
            <th scope="col" data-num>{t('aac.col.lessons')}</th>
            <th scope="col" data-num>{t('aac.col.questions')}</th>
            <th scope="col" data-num>{t('aac.col.badges')}</th>
            {compact ? null : <th scope="col">{t('aac.col.updated')}</th>}
            <th scope="col" className={list.actionsCol}><span className={styles.visuallyHidden}>{t('aac.col.open')}</span></th>
          </tr>
        </thead>
        <tbody>
          {courses.map((course) => (
            <tr key={course.id} className={list.row} onClick={() => onOpen(course.id)} data-testid={`aac-row-${course.id}`} data-status={course.status}>
              <td className={styles.courseCell}>
                <Link to={`/admin/sellers/academy/${course.id}`} className={styles.courseLink} onClick={(event) => event.stopPropagation()}>{course.title}</Link>
                {course.description ? <span className={styles.courseDesc}>{course.description}</span> : null}
                {compact ? <span className={list.since}>{updatedText(course, t)}</span> : null}
              </td>
              <td><CourseStatusBadge status={course.status} /></td>
              <td data-num>{course.lessonCount}</td>
              <td data-num>{course.questionCount}</td>
              <td data-num>{course.badgeCount}</td>
              {compact ? null : <td><span className={list.since}>{updatedText(course, t)}</span></td>}
              <td className={list.actionsCol}><ChevronRight className={styles.chevron} aria-hidden /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Telefon: kurs kartalari (nom, holat, sonlar, oxirgi o'zgarish). */
function CourseCards({ courses }: { courses: AdminAcademyCourseSummary[] }) {
  const { t } = useTranslation();
  return (
    <ul className={list.cards} data-testid="aac-cards">
      {courses.map((course) => (
        <li key={course.id} data-testid={`aac-card-${course.id}`} data-status={course.status}>
          <Link to={`/admin/sellers/academy/${course.id}`} className={list.cardLink}>
            <span className={list.cardTop}>
              <span className={list.cardName}>{course.title}</span>
              <CourseStatusBadge status={course.status} />
            </span>
            <span className={styles.cardFacts}>{t('aac.card.facts', { lessons: course.lessonCount, questions: course.questionCount, badges: course.badgeCount })}</span>
            <span className={list.cardBottom}><span>{updatedText(course, t)}</span></span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
