import { useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import { CircleX, Save, TriangleAlert } from 'lucide-react';
import { useId, useState } from 'react';
import { isRouteMissing } from '../../../features/callEvaluation/api/evaluationApi';
import { evaluationKeys, useCreateEvaluationMutation } from '../../../features/callEvaluation/api/evaluationQueries';
import { commentValid, formTotal, maxTotalOf, percentOf, scoreErrors, scoreTone, type ScoreInput } from '../../../features/callEvaluation/lib/evaluationRules';
import { COMMENT_LIMITS, type EvaluationTemplate } from '../../../features/callEvaluation/model/evaluationTypes';
import { errorCodeOf } from '../../../features/wholesalerCabinet/lib/httpStatus';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import type { CallView } from '../model/callView';
import page from '../SupervisorRecordingsPage.module.css';
import styles from './Evaluation.module.css';

interface EvaluationFormProps {
  view: CallView;
  template: EvaluationTemplate;
  onCancel: () => void;
  /** Baho saqlandi (yoki boshqa nazoratchi allaqachon baholagan) — karta natijani ko'rsatadi. */
  onDone: () => void;
}

const emptyScores = (template: EvaluationTemplate): ScoreInput => Object.fromEntries(template.criteria.map((item) => [item.id, null]));

/**
 * Baho formasi (sahifalar-royxati №129 «oyna: baholash formasi»): varaqadagi har mezonga 0…max ball («To‘liq» —
 * eng katta ball), jami, majburiy izoh (operator ko'radi). Saqlash — taklif `POST /calls/{id}/evaluation`.
 */
export function EvaluationForm({ view, template, onCancel, onDone }: EvaluationFormProps) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const client = useQueryClient();
  const mutation = useCreateEvaluationMutation();
  const baseId = useId();
  const [values, setValues] = useState<ScoreInput>(() => emptyScores(template));
  const [version, setVersion] = useState(template.version);
  const [comment, setComment] = useState('');
  const [touched, setTouched] = useState(false);
  const [changed, setChanged] = useState(false);

  // Varaqa o'zgardi (409 dan keyin yangisi keldi) — ballar yangi mezonlar bo'yicha qaytadan.
  if (template.version !== version) {
    setVersion(template.version);
    setValues(emptyScores(template));
    setTouched(false);
  }

  const errors = scoreErrors(template.criteria, values);
  const commentOk = commentValid(comment);
  const total = formTotal(template.criteria, values);
  const max = maxTotalOf(template.criteria);
  const complete = template.criteria.length > 0 && Object.keys(errors).length === 0;
  const tone = scoreTone(percentOf(total, max));
  const placement = phone ? 'top' : 'bottomRight';
  const commentId = `${baseId}-comment`;

  const setScore = (criterionId: string, raw: string) => {
    const value = raw.trim() === '' ? null : Number(raw);
    setValues((current) => ({ ...current, [criterionId]: value }));
  };

  const submit = () => {
    setTouched(true);
    if (mutation.isPending || Object.keys(errors).length > 0 || !commentOk || template.criteria.length === 0) return;
    const body = {
      templateVersion: template.version,
      scores: template.criteria.map((item) => ({ criterionId: item.id, score: values[item.id] ?? 0 })),
      comment: comment.trim(),
    };
    mutation.mutate({ callId: view.id, body }, {
      onSuccess: (saved) => {
        notification.success({ title: t('cev.form.saved'), description: t('cev.form.savedText', { lead: view.lead, total: saved.total, max: saved.maxTotal }), placement, duration: 5 });
        onDone();
      },
      onError: (error) => {
        const code = errorCodeOf(error);
        if (code === 'CALL_ALREADY_EVALUATED') {
          void client.invalidateQueries({ queryKey: evaluationKeys.call(view.id) });
          notification.warning({ title: t('cev.form.failed'), description: t('cev.form.already'), placement });
          onDone();
          return;
        }
        if (code === 'TEMPLATE_VERSION_CONFLICT') {
          setChanged(true);
          void client.invalidateQueries({ queryKey: evaluationKeys.template });
          return;
        }
        const description = isRouteMissing(error) ? t('cev.form.notServed') : getApiErrorMessage(error);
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
      <p className={styles.formTitle}>{t('cev.form.title', { count: template.criteria.length })}</p>
      {changed ? <p className={styles.alert} role="alert" data-testid="evaluation-template-changed"><TriangleAlert aria-hidden /><span>{t('cev.form.templateChanged')}</span></p> : null}
      {template.criteria.length === 0 ? <p className={page.muted}>{t('cev.form.noCriteria')}</p> : (
        <ol className={styles.criteria}>
          {template.criteria.map((criterion) => {
            const inputId = `${baseId}-${criterion.id}`;
            const error = touched ? errors[criterion.id] : undefined;
            const value = values[criterion.id];
            return (
              <li key={criterion.id} className={styles.criterion} data-testid="evaluation-criterion">
                <span className={styles.criterionText}>
                  <label htmlFor={inputId} className={styles.criterionTitle}>{criterion.title}</label>
                  {criterion.description ? <span className={styles.criterionDesc}>{criterion.description}</span> : null}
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
                    onChange={(event) => setScore(criterion.id, event.target.value)}
                    data-testid="evaluation-score"
                  />
                  <span className={styles.scoreMax} aria-hidden>{t('cev.form.of', { max: criterion.maxScore })}</span>
                  <button
                    type="button"
                    className={styles.fullButton}
                    aria-label={t('cev.form.fullLabel', { title: criterion.title, max: criterion.maxScore })}
                    onClick={() => setValues((current) => ({ ...current, [criterion.id]: criterion.maxScore }))}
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
      )}
      <div className={styles.totalRow} data-testid="evaluation-total">
        <span>{t('cev.form.total', { total, max })}</span>
        {complete ? <span className={styles.tone} data-tone={tone}>{t(`cev.tone.${tone}`)}</span> : null}
      </div>
      <div>
        <div className={styles.labelRow}><label htmlFor={commentId}>{t('cev.form.comment')} <span className={styles.required} aria-hidden>*</span></label></div>
        <textarea
          id={commentId}
          className={styles.textarea}
          value={comment}
          maxLength={COMMENT_LIMITS.max}
          required
          placeholder={t('cev.form.commentPlaceholder')}
          aria-invalid={touched && !commentOk ? true : undefined}
          aria-describedby={`${commentId}-hint`}
          onChange={(event) => setComment(event.target.value)}
          data-testid="evaluation-comment"
        />
        {touched && !commentOk ? <p className={styles.error}><CircleX aria-hidden /><span>{t('cev.form.commentError')}</span></p> : null}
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
