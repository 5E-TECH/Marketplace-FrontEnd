import { useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import { Award, BookOpen, ChevronRight, CircleCheck, CircleX, Clock, ListChecks, RotateCcw, Send } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { academyKeys, useSubmitTestMutation } from '../../../features/sellerAcademy/api/academyApi';
import { answersBody, canAttempt, percentText, unansweredCount, type AcademyStep, type ChosenAnswers } from '../../../features/sellerAcademy/lib/academyRules';
import { ACADEMY_ATTEMPTS_EXHAUSTED, type AcademyAttemptResult, type AcademyCourse, type AcademyProgress } from '../../../features/sellerAcademy/model/academyTypes';
import { getApiErrorCode, getApiErrorMessage, getApiErrorStatus } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import styles from '../AffiliateAcademyPage.module.css';

interface TestCardProps {
  course: AcademyCourse;
  onSelect: (step: AcademyStep) => void;
}

/** «Bugun yana N ta urinish» / «cheksiz» / «tugadi». */
function attemptsText(t: ReturnType<typeof useTranslation>['t'], progress: AcademyProgress): string {
  if (progress.attemptsLeftToday === null) return t('acad.test.attemptsUnlimited');
  return progress.attemptsLeftToday > 0 ? t('acad.test.attemptsLeft', { count: progress.attemptsLeftToday }) : t('acad.test.attemptsNone');
}

/**
 * Test (sotuvchi-dars «test», «o‘tdi», «o‘tmadi», «belgi»): savollar (to'g'ri javobsiz), javoblar serverda tekshiriladi.
 * Javobsiz savol noto'g'ri hisoblanadi — yuborishdan oldin so'raladi. Natijada faqat ball (qaysi savol xato —
 * aytilmaydi); o'tmasa — qayta topshirish (kunlik urinish tugasa 429 — server matni).
 */
export function TestCard({ course, onSelect }: TestCardProps) {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const client = useQueryClient();
  const submit = useSubmitTestMutation(course.id);
  const [chosen, setChosen] = useState<ChosenAnswers>({});
  const [result, setResult] = useState<AcademyAttemptResult | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [exhausted, setExhausted] = useState<string | null>(null);
  const { progress, questions } = course;
  const missingCount = unansweredCount(questions, chosen);
  const firstUnviewed = course.lessons.find((lesson) => !lesson.viewed) ?? null;
  const firstLesson = course.lessons[0] ?? null;

  const send = () => {
    if (submit.isPending) return;
    submit.mutate(answersBody(questions, chosen), {
      onSuccess: (attempt) => {
        setConfirming(false);
        setChosen({});
        setResult(attempt);
      },
      onError: (error) => {
        setConfirming(false);
        if (getApiErrorStatus(error) === 429 || getApiErrorCode(error) === ACADEMY_ATTEMPTS_EXHAUSTED) {
          // Bugungi urinishlar tugagan (boshqa oynada topshirilgan) — server matni va yangi `attemptsLeftToday`.
          setExhausted(getApiErrorMessage(error));
          void client.invalidateQueries({ queryKey: academyKeys.course(course.id) });
          return;
        }
        void message.error(getApiErrorMessage(error));
      },
    });
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (missingCount > 0) setConfirming(true);
    else send();
  };

  if (result) {
    return <ResultCard course={course} result={result} onRetake={() => setResult(null)} onSelect={onSelect} firstUnviewed={firstUnviewed?.id ?? null} firstLesson={firstLesson?.id ?? null} />;
  }

  const open = canAttempt(progress) && !exhausted;
  return (
    <section className={styles.card} aria-labelledby="acad-test" data-testid="acad-test">
      <div className={styles.cardHead}>
        <div className={styles.cardTitle}>
          <h2 id="acad-test">{t('acad.test.title')}</h2>
          <span>{t('acad.test.sub', { count: questions.length, pass: progress.passPercent })}</span>
        </div>
        <span className={styles.attempts} data-testid="acad-test-attempts"><Clock aria-hidden />{attemptsText(t, progress)}</span>
      </div>
      {progress.testPassed && progress.bestScorePercent !== null ? (
        <p className={styles.info} data-tone="success" data-testid="acad-test-passed-before"><CircleCheck aria-hidden />{t('acad.test.passedBefore', { score: percentText(progress.bestScorePercent) })}</p>
      ) : null}
      {open ? (
        <form onSubmit={onSubmit} noValidate data-testid="acad-test-form">
          <ol className={styles.questions}>
            {questions.map((question, index) => (
              <li key={question.id}>
                <fieldset className={styles.question} data-testid={`acad-question-${question.id}`}>
                  <legend><span>{index + 1}.</span><span>{question.text}</span></legend>
                  <div className={styles.options}>
                    {question.options.map((option, optionIndex) => (
                      <label key={optionIndex} className={styles.option}>
                        <input
                          type="radio"
                          name={`q-${question.id}`}
                          value={optionIndex}
                          checked={chosen[question.id] === optionIndex}
                          disabled={submit.isPending}
                          onChange={() => setChosen((current) => ({ ...current, [question.id]: optionIndex }))}
                        />
                        <span>{option}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              </li>
            ))}
          </ol>
          <div className={`${styles.actions} ${styles.formActions}`}>
            <p className={styles.info}><ListChecks aria-hidden />{t('acad.test.note')}</p>
            <button type="submit" className={`${styles.button} ${styles.primary} ${styles.end}`} disabled={submit.isPending} aria-busy={submit.isPending || undefined} data-testid="acad-test-submit">
              <Send aria-hidden />{submit.isPending ? t('acad.test.sending') : t('acad.test.submit')}
            </button>
          </div>
        </form>
      ) : (
        <div className={styles.alert} data-tone="warning" role="alert" data-testid="acad-test-exhausted">
          <span className={styles.alertIcon} aria-hidden><Clock /></span>
          <div className={styles.alertBody}>
            <p>{t('acad.test.exhaustedTitle')}</p>
            <p>{exhausted ?? t('acad.test.exhaustedText')}</p>
            {firstLesson ? (
              <div className={styles.alertActions}>
                <button type="button" className={styles.button} onClick={() => onSelect({ kind: 'lesson', lessonId: firstLesson.id })}><BookOpen aria-hidden />{t('acad.test.toLessons')}</button>
              </div>
            ) : null}
          </div>
        </div>
      )}
      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        locked={submit.isPending}
        title={t('acad.test.confirmTitle', { count: missingCount })}
        description={t('acad.test.confirmText')}
        icon={<ListChecks />}
        tone="warning"
        testId="acad-test-confirm"
        footer={
          <>
            <DialogCancel onClick={() => setConfirming(false)} disabled={submit.isPending}>{t('acad.test.confirmBack')}</DialogCancel>
            <DialogPrimary onClick={send} saving={submit.isPending} savingLabel={t('acad.test.sending')} shortcut={false}>{t('acad.test.confirmSend')}</DialogPrimary>
          </>
        }
      >
        <p className={styles.muted}>{attemptsText(t, progress)}</p>
      </Dialog>
    </section>
  );
}

interface ResultCardProps {
  course: AcademyCourse;
  result: AcademyAttemptResult;
  onRetake: () => void;
  onSelect: (step: AcademyStep) => void;
  firstUnviewed: string | null;
  firstLesson: string | null;
}

/** Natija: ball, to'g'ri javoblar soni va chegara; o'tdi — belgi (yoki qolgan darslar); o'tmadi — qayta topshirish. */
function ResultCard({ course, result, onRetake, onSelect, firstUnviewed, firstLesson }: ResultCardProps) {
  const { t } = useTranslation();
  // Keshdagi progress (keyingi «ko'rildi» bilan yangilanadi) — natija javobidagidan yangiroq.
  const progress = course.progress;
  const retry = canAttempt(progress);
  return (
    <section className={styles.card} aria-labelledby="acad-result" data-testid="acad-result" data-passed={result.passed}>
      <div className={styles.bannerHead}>
        <div className={styles.bannerMain}>
          <span className={styles.toneIcon} data-tone={result.passed ? 'success' : 'danger'} aria-hidden>{result.passed ? <CircleCheck /> : <CircleX />}</span>
          <div className={styles.bannerText}>
            <h2 id="acad-result">{result.passed ? t('acad.result.passedTitle') : t('acad.result.failedTitle')}</h2>
            <p>{result.passed ? t('acad.result.passedText') : t('acad.result.failedText')}</p>
          </div>
        </div>
      </div>
      <p className={styles.score} data-testid="acad-result-score">
        <strong>{percentText(result.scorePercent)}%</strong>
        <span>{t('acad.result.line', { correct: result.correct, total: result.total, pass: result.passPercent })}</span>
      </p>
      {result.passed ? (
        result.badgeAwarded ? (
          <div className={styles.award} role="status" data-testid="acad-result-badge">
            <Award aria-hidden />
            <div>
              <p>{t('acad.award.title')}</p>
              <p>{t('acad.award.text', { title: course.title })}</p>
              <Link className={styles.headLink} to="/profile">{t('acad.award.profile')}<ChevronRight aria-hidden /></Link>
            </div>
          </div>
        ) : progress.badge ? (
          <p className={styles.info} data-tone="success" data-testid="acad-result-had-badge"><Award aria-hidden />{t('acad.result.hadBadge')}</p>
        ) : (
          <div className={styles.need} data-testid="acad-result-need">
            <p>{t('acad.result.needTitle')}</p>
            <p>{t('acad.outline.needLessons', { count: Math.max(0, progress.lessonsTotal - progress.lessonsViewed) })}</p>
            {firstUnviewed ? (
              <button type="button" className={`${styles.button} ${styles.primary}`} onClick={() => onSelect({ kind: 'lesson', lessonId: firstUnviewed })} data-testid="acad-result-to-lesson">
                {t('acad.result.toLesson')}<ChevronRight aria-hidden />
              </button>
            ) : null}
          </div>
        )
      ) : (
        <>
          <p className={styles.muted} data-testid="acad-result-attempts">{retry ? attemptsText(t, progress) : t('acad.test.exhaustedText')}</p>
          <div className={styles.actions}>
            <button type="button" className={`${styles.button} ${styles.primary}`} disabled={!retry} onClick={onRetake} data-testid="acad-result-retake">
              <RotateCcw aria-hidden />{t('acad.result.retake')}
            </button>
            {firstLesson ? (
              <button type="button" className={styles.button} onClick={() => onSelect({ kind: 'lesson', lessonId: firstLesson })}>
                <BookOpen aria-hidden />{t('acad.test.toLessons')}
              </button>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}
