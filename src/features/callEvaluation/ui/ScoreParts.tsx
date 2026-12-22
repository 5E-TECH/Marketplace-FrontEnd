import { useTranslation } from '../../../shared/i18n/useTranslation';
import { scoreText, scoreTone, totalWeightOf, weightShare } from '../lib/evaluationRules';
import { whenText } from '../lib/whenText';
import type { CallReview } from '../model/evaluationTypes';
import styles from './ScoreParts.module.css';

/** «86.5 / 100» — umumiy ball (0–100), rangi ballga qarab (85+ yaxshi, 60–84 o'rtacha, past). */
export function ScoreBadge({ total, testId }: { total: number; testId?: string }) {
  return <span className={styles.badge} data-tone={scoreTone(total)} data-testid={testId}>{scoreText(total)} / 100</span>;
}

/**
 * Mezonlar bo'yicha ballar (baho yozilgan varaqa versiyasi: nom, og'irlik ulushi, «4 / 5» va chiziq), nazoratchi izohi
 * va qachon baholangani. `by` — baholovchi (nazoratchi ekranida «Siz»; ism backenddan kelmaydi).
 */
export function ScoreBreakdown({ review, now, by }: { review: CallReview; now: number; by?: string | null }) {
  const { t } = useTranslation();
  const totalWeight = totalWeightOf(review.scores);
  const when = whenText(t, review.createdAt, now);
  return (
    <div className={styles.breakdown} data-testid="score-breakdown">
      <ul className={styles.rows} aria-label={t('cev.criteria')}>
        {review.scores.map((item) => {
          const percent = item.maxScore > 0 ? Math.round((item.score * 100) / item.maxScore) : 0;
          return (
            <li key={item.key} data-testid="score-row">
              <span className={styles.rowTitle}>
                {item.title}
                <small>{t('cev.weightShare', { value: weightShare(item.weight, totalWeight) })}</small>
              </span>
              <span className={styles.bar} aria-hidden><span data-tone={scoreTone(percent)} style={{ width: `${percent.toString()}%` }} /></span>
              <strong className={styles.rowScore}>{item.score} / {item.maxScore}</strong>
            </li>
          );
        })}
      </ul>
      <div className={styles.comment}>
        <p className={styles.commentLabel}>{t('cev.comment')}</p>
        {review.comment ? (
          <p className={styles.commentText} data-testid="score-comment">{review.comment}</p>
        ) : (
          <p className={styles.commentEmpty} data-testid="score-comment">{t('cev.noComment')}</p>
        )}
        <p className={styles.commentMeta}>{by ? t('cev.by', { name: by, when }) : t('cev.at', { when })}</p>
      </div>
    </div>
  );
}
