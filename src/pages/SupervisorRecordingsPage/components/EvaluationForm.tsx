import { useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import { CircleX, Save, TriangleAlert } from 'lucide-react';
import { useId, useState } from 'react';
import { isRouteMissing } from '../../../features/callEvaluation/api/evaluationApi';
import { evaluationKeys, useCreateReviewMutation } from '../../../features/callEvaluation/api/evaluationQueries';
import { reviewBody, reviewTotal, scoreErrors, scoreText, scoreTone, totalWeightOf, weightShare, type ScoreInput } from '../../../features/callEvaluation/lib/evaluationRules';
import { COMMENT_MAX, type ReviewTemplate } from '../../../features/callEvaluation/model/evaluationTypes';
import { errorCodeOf } from '../../../features/wholesalerCabinet/lib/httpStatus';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import type { CallView } from '../model/callView';
import page from '../SupervisorRecordingsPage.module.css';
import styles from './Evaluation.module.css';

interface EvaluationFormProps {
  view: CallView;
  template: ReviewTemplate;
  onCancel: () => void;
  /** Baho saqlandi (yoki boshqa nazoratchi allaqachon baholagan) — karta natijani ko'rsatadi. */
  onDone: () => void;
}

const emptyScores = (template: ReviewTemplate): ScoreInput => Object.fromEntries(template.criteria.map((item) => [item.key, null]));

/**
 * Baho formasi (sahifalar-royxati №129 «oyna: baholash formasi»): varaqadagi har mezonga 0…eng yuqori ball («To‘liq»),
 * umumiy ball (og'irliklar bo'yicha, 0–100 — backend formulasi), ixtiyoriy izoh (operator ko'radi). Saqlash —
 * `POST /calls/{id}/review` (`templateId` — ochilgan varaqa; admin o'zgartirgan bo'lsa 409 — yangi varaqa yuklanadi).
 */
export function EvaluationForm({ view, template, onCancel, onDone }: EvaluationFormProps) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const client = useQueryClient();
  const mutation = useCreateReviewMutation();
  const baseId = useId();
  const [values, setValues] = useState<ScoreInput>(() => emptyScores(template));
  const [templateId, setTemplateId] = useState(template.id);
  const [comment, setComment] = useState('');
  const [touched, setTouched] = useState(false);
  const [changed, setChanged] = useState(false);

  // Varaqa o'zgardi (409 dan keyin yangisi keldi) — ballar yangi mezonlar bo'yicha qaytadan.
  if (template.id !== templateId) {
    setTemplateId(template.id);
    setValues(emptyScores(template));
    setTouched(false);
  }

  const errors = scoreErrors(template.criteria, values);
  const complete = template.criteria.length > 0 && Object.keys(errors).length === 0;
  const total = reviewTotal(template.criteria, values);
  const totalWeight = totalWeightOf(template.criteria);
  const tone = scoreTone(total);
  const placement = phone ? 'top' : 'bottomRight';
  const commentId = `${baseId}-comment`;

  const setScore = (key: string, raw: string) => {
    const value = raw.trim() === '' ? null : Number(raw);
    setValues((current) => ({ ...current, [key]: value }));
  };

  const submit = () => {
    setTouched(true);
    if (mutation.isPending || !complete) return;
    mutation.mutate({ callId: view.id, body: reviewBody(template, values, comment) }, {
      onSuccess: (saved) => {
        notification.success({ title: t('cev.form.saved'), description: t('cev.form.savedText', { lead: view.lead, total: scoreText(saved.total) }), placement, duration: 5 });
        onDone();
      },
      onError: (error) => {
        const code = errorCodeOf(error);
        if (code === 'CALL_REVIEW_EXISTS') {
          void client.invalidateQueries({ queryKey: evaluationKeys.call(view.id) });
          notification.warning({ title: t('cev.form.failed'), description: t('cev.form.already'), placement });
          onDone();
          return;
        }
        if (code === 'CALL_REVIEW_TEMPLATE_CHANGED') {
          setChanged(true);
          void client.invalidateQueries({ queryKey: evaluationKeys.template });
          return;
        }
        if (code === 'CALL_REVIEW_TEMPLATE_MISSING') void client.invalidateQueries({ queryKey: evaluationKeys.template });
        const description = isRouteMissing(error) ? t('cev.form.notServed') : code === 'CALL_NOT_REVIEWABLE' ? t('cev.form.notReviewable') : getApiErrorMessage(error);
        notification.error({ title: t('cev.form.failed'), description, placement });
      },
    });
  };

  return (
    <form
      className={styles.form}
      noValidate
      aria-busy={mutation.isPending || undefined}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      data-testid="evaluation-form"
    >
      <p className={styles.formTitle}>{t('cev.form.title', { count: template.criteria.length, version: template.version })}</p>
      {changed ? <p className={styles.alert} role="alert" data-testid="evaluation-template-changed"><TriangleAlert aria-hidden /><span>{t('cev.form.templateChanged')}</span></p> : null}
      <ol className={styles.criteria}>
        {template.criteria.map((criterion) => {
          const inputId = `${baseId}-${criterion.key}`;
          const error = touched ? errors[criterion.key] : undefined;
          const value = values[criterion.key];
          return (
            <li key={criterion.key} className={styles.criterion} data-testid="evaluation-criterion">
              <span className={styles.criterionText}>
                <label htmlFor={inputId} className={styles.criterionTitle}>{criterion.title}</label>
                <span className={styles.criterionDesc}>{t('cev.weightShare', { value: weightShare(criterion.weight, totalWeight) })}</span>
              </span>
              <span className={styles.scoreBox}>
                <input
                  id={inputId}
                  className={styles.scoreInput}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={criterion.maxScore}
                  step={1}
                  value={value === null || value === undefined || Number.isNaN(value) ? '' : String(value)}
                  aria-label={t('cev.form.scoreLabel', { title: criterion.title, max: criterion.maxScore })}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? `${inputId}-error` : undefined}
                  onChange={(event) => setScore(criterion.key, event.target.value)}
                  data-testid="evaluation-score"
                />
                <span className={styles.scoreMax} aria-hidden>{t('cev.form.of', { max: criterion.maxScore })}</span>
                <button
                  type="button"
                  className={styles.fullButton}
                  aria-label={t('cev.form.fullLabel', { title: criterion.title, max: criterion.maxScore })}
                  onClick={() => setValues((current) => ({ ...current, [criterion.key]: criterion.maxScore }))}
                >
                  {t('cev.form.full')}
                </button>
              </span>
              {error ? (
                <p id={`${inputId}-error`} className={styles.error}>
                  <CircleX aria-hidden /><span>{error === 'required' ? t('cev.form.required') : t('cev.form.range', { max: criterion.maxScore })}</span>
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>
      <div className={styles.totalRow} data-testid="evaluation-total">
        <span>{t('cev.form.total', { total: scoreText(total) })}</span>
        {complete ? <span className={styles.tone} data-tone={tone}>{t(`cev.tone.${tone}`)}</span> : null}
      </div>
      <div>
        <div className={styles.labelRow}>
          <label htmlFor={commentId}>{t('cev.form.comment')}</label>
          <span className={styles.optional}>{t('cev.form.optional')}</span>
        </div>
        <textarea
          id={commentId}
          className={styles.textarea}
          value={comment}
          maxLength={COMMENT_MAX}
          placeholder={t('cev.form.commentPlaceholder')}
          aria-describedby={`${commentId}-hint`}
          onChange={(event) => setComment(event.target.value)}
          data-testid="evaluation-comment"
        />
        <p id={`${commentId}-hint`} className={styles.hint}>{t('cev.form.commentHint')}</p>
      </div>
      <div className={styles.actions}>
        <button type="button" className={page.ghostButton} onClick={onCancel} disabled={mutation.isPending}>{t('cev.form.cancel')}</button>
        <button type="submit" className={`${page.primaryButton} ${mutation.isPending ? styles.saving : ''}`} aria-disabled={mutation.isPending || undefined} data-testid="evaluation-save">
          <Save aria-hidden />{mutation.isPending ? t('cev.form.saving') : t('cev.form.save')}
        </button>
      </div>
    </form>
  );
}
