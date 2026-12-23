import { Award, ChevronRight, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAcademyBadgesQuery } from '../../features/sellerAcademy/api/academyApi';
import { percentText } from '../../features/sellerAcademy/lib/academyRules';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { tashkentDay } from '../../shared/lib/tashkentTime';
import e from './profileE.module.css';
import styles from './sellerProfile.module.css';

/**
 * «Akademiya belgilari» (FE-60, SOT-11: belgi profilda): tugatilgan kurslar — nomi, ball va sana (`GET
 * /affiliate/academy/badges`). Server akademiyani bermasa (404 «Cannot GET») — blok chiqmaydi; xato — qayta urinish.
 */
export function AcademyBadges() {
  const { t } = useTranslation();
  const query = useAcademyBadgesQuery();
  if (query.data?.available === false) return null;
  const badges = query.data?.available ? query.data.data : [];

  let body;
  if (query.isError && !query.data) {
    body = (
      <div className={styles.docRow} role="alert" data-testid="profile-badges-error">
        <span className={e.sub}>{t('acad.profile.error')}</span>
        <button type="button" className={`${e.btn} ${e.btnSmall}`} onClick={() => void query.refetch()}><RefreshCw aria-hidden />{t('acad.error.retry')}</button>
      </div>
    );
  } else if (query.isPending) body = <p className={e.note}>{t('acad.loading')}</p>;
  else if (!badges.length) body = <p className={e.note} data-testid="profile-badges-empty">{t('acad.profile.empty')}</p>;
  else {
    body = badges.map((badge) => (
      <div key={badge.courseId} className={styles.docRow} data-testid={`profile-badge-${badge.courseId}`}>
        <span className={styles.docBox} data-tone="success" aria-hidden><Award /></span>
        <span className={styles.docText}>
          <span className={styles.docName}>{badge.courseTitle}</span>
          <span className={e.sub}>{t('acad.badge.line', { score: percentText(badge.scorePercent), date: tashkentDay(badge.awardedAt) })}</span>
        </span>
      </div>
    ));
  }

  return (
    <section className={e.card} data-gap="14" aria-labelledby="profile-badges" data-testid="profile-badges">
      <div className={e.sectionHead}>
        <div><h2 id="profile-badges" className={e.h2}>{t('acad.profile.title')}</h2></div>
        {badges.length ? <span className={e.chip} data-tone="success"><Award aria-hidden />{t('acad.profile.count', { count: badges.length })}</span> : null}
      </div>
      {body}
      <div className={styles.docFoot}>
        <Link to="/affiliate/academy" className={e.link}>
          {t('acad.profile.link')}
          <ChevronRight aria-hidden />
        </Link>
      </div>
    </section>
  );
}
