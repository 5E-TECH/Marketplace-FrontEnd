import { useTranslation } from '../../../shared/i18n/useTranslation';
import { percentOf, scoreTone } from '../lib/evaluationRules';
import { whenText } from '../lib/whenText';
import type { CallEvaluation } from '../model/evaluationTypes';
import styles from './ScoreParts.module.css';

/** «86 / 100» — rangi foizga qarab (85+ yaxshi, 60–84 o'rtacha, past). */
export function ScoreBadge({ total, max, testId }: { total: number; max: number; testId?: string }) {
  const tone = scoreTone(percentOf(total, max));
  return <span className={styles.badge} data-tone={tone} data-testid={testId}>{total} / {max}</span>;
}

/** Mezonlar bo'yicha ballar (har qatorda chiziq), nazoratchi izohi, kim va qachon baholagan. */
export function ScoreBreakdown({ evaluation, now }: { evaluation: CallEvaluation; now: number }) {
  const { t } = useTranslation();
  return (
    <div className={styles.breakdown} data-testid="score-breakdown">
      <ul className={styles.rows} aria-label={t('cev.criteria')}>
        {evaluation.scores.map((item) => {
          const percent = percentOf(item.score, item.maxScore);
          return (
            <li key={item.criterionId} data-testid="score-row">
              <span className={styles.rowTitle}>{item.title}</span>
              <span className={styles.bar} aria-hidden><span data-tone={scoreTone(percent)} style={{ width: `${percent.toString()}%` }} /></span>
              <strong className={styles.rowScore}>{item.score} / {item.maxScore}</strong>
            </li>
          );
        })}
      </ul>
      <div className={styles.comment}>
        <p className={styles.commentLabel}>{t('cev.comment')}</p>
        <p className={styles.commentText} data-testid="score-comment">{evaluation.comment}</p>
        <p className={styles.commentMeta}>{t('cev.by', { name: evaluation.evaluatorName, when: whenText(t, evaluation.createdAt, now) })}</p>
      </div>
    </div>
  );
}
