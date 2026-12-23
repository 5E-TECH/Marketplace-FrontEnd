import { ChevronLeft, ChevronRight, CircleCheck, Info, RefreshCw, VideoOff } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useLessonViewedMutation } from '../../../features/sellerAcademy/api/academyApi';
import { durationText, nextStep, type AcademyStep } from '../../../features/sellerAcademy/lib/academyRules';
import type { AcademyCourse, AcademyLesson } from '../../../features/sellerAcademy/model/academyTypes';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { VideoPlayer } from '../../../shared/ui/VideoPlayer/VideoPlayer';
import styles from '../AffiliateAcademyPage.module.css';

interface LessonCardProps {
  course: AcademyCourse;
  lesson: AcademyLesson;
  onSelect: (step: AcademyStep) => void;
  /** «Ko'rildi» bilan belgi berildi (test avval o'tilgan). */
  onAwarded: () => void;
}

/**
 * Video dars (sotuvchi-dars «video»): pleyer (FE-03), dars holati va keyingi qadam. «Dars ko'rildi» serverga video
 * oxirigacha ko'rilganda yuboriladi (BE-85: ilova yuboradi, server vaqtni tekshirmaydi); ko'rilgan darsda qayta
 * yuborilmaydi. Video ochilmasa — ochiq matn va «Qayta yuklash»: ko'rilmagan dars belgilanmaydi.
 */
export function LessonCard({ course, lesson, onSelect, onAwarded }: LessonCardProps) {
  const { t } = useTranslation();
  const viewed = useLessonViewedMutation(course.id);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const index = course.lessons.findIndex((item) => item.id === lesson.id);
  const previous = index > 0 ? course.lessons[index - 1] : null;
  const next = nextStep(course, lesson.id);
  const duration = durationText(lesson.durationSec);

  const mark = () => {
    if (lesson.viewed || viewed.isPending) return;
    viewed.mutate(lesson.id, { onSuccess: (result) => { if (result.badgeAwarded) onAwarded(); } });
  };

  // Video ochilmasa — izoh ogohlantirishda (ikki marta yozilmaydi).
  let status: ReactNode = null;
  if (viewed.isPending) status = <p className={styles.status} role="status"><span className={styles.spinner} aria-hidden />{t('acad.lesson.marking')}</p>;
  else if (lesson.viewed) status = <p className={styles.info} data-tone="success" data-testid="acad-lesson-status" data-viewed><CircleCheck aria-hidden />{t('acad.lesson.viewed')}</p>;
  else if (viewed.isError) {
    status = (
      <div className={styles.alert} role="alert" data-testid="acad-lesson-mark-error">
        <span className={styles.alertIcon} aria-hidden><Info /></span>
        <div className={styles.alertBody}>
          <p>{t('acad.lesson.markFailed')}</p>
          <p>{getApiErrorMessage(viewed.error)}</p>
          <div className={styles.alertActions}>
            <button type="button" className={styles.button} onClick={() => viewed.mutate(lesson.id, { onSuccess: (result) => { if (result.badgeAwarded) onAwarded(); } })}>
              <RefreshCw aria-hidden />{t('acad.error.retry')}
            </button>
          </div>
        </div>
      </div>
    );
  } else if (!failed) status = <p className={styles.info} data-testid="acad-lesson-status"><Info aria-hidden />{t('acad.lesson.hint')}</p>;

  return (
    <section className={styles.card} aria-labelledby="acad-lesson" data-testid="acad-lesson" data-lesson={lesson.id}>
      <div className={styles.cardHead}>
        <div className={styles.cardTitle}>
          <h2 id="acad-lesson">{lesson.title}</h2>
          <span>{[t('acad.lesson.count', { index: index + 1, total: course.lessons.length }), duration].filter(Boolean).join(' · ')}</span>
        </div>
        {lesson.viewed ? <Badge tone="success" icon={CircleCheck}>{t('acad.lesson.viewedShort')}</Badge> : null}
      </div>
      <VideoPlayer
        key={`${lesson.id}:${reload}`}
        src={lesson.videoUrl}
        label={lesson.title}
        failedText={t('acad.video.failedShort')}
        onEnded={mark}
        onFailed={() => setFailed(true)}
        testId="acad-player"
      />
      {failed ? (
        <div className={styles.alert} data-tone="warning" role="alert" data-testid="acad-video-failed">
          <span className={styles.alertIcon} aria-hidden><VideoOff /></span>
          <div className={styles.alertBody}>
            <p>{t('acad.video.failedTitle')}</p>
            <p>{t('acad.video.failedText')}</p>
            <div className={styles.alertActions}>
              <button type="button" className={styles.button} onClick={() => { setFailed(false); setReload((value) => value + 1); }}>
                <RefreshCw aria-hidden />{t('acad.video.reload')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {status}
      {lesson.description ? <p className={styles.lessonDescription}>{lesson.description}</p> : null}
      <div className={styles.actions}>
        {previous ? (
          <button type="button" className={styles.button} onClick={() => onSelect({ kind: 'lesson', lessonId: previous.id })} data-testid="acad-lesson-prev">
            <ChevronLeft aria-hidden />{t('acad.lesson.prev')}
          </button>
        ) : null}
        {next ? (
          <button
            type="button"
            className={`${styles.button} ${styles.end} ${lesson.viewed ? styles.primary : ''}`}
            onClick={() => onSelect(next)}
            data-testid="acad-lesson-next"
          >
            {next.kind === 'test' ? t('acad.lesson.toTest') : t('acad.lesson.next')}<ChevronRight aria-hidden />
          </button>
        ) : null}
      </div>
    </section>
  );
}
