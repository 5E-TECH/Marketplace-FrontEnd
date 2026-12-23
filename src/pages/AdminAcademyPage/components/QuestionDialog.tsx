import { App } from 'antd';
import { ListChecks, Pencil, Plus, X } from 'lucide-react';
import { useId, useState } from 'react';
import { useCreateQuestionMutation, useUpdateQuestionMutation } from '../../../features/adminAcademy/api/adminAcademyApi';
import {
  addOption,
  createQuestionBody,
  hasQuestionErrors,
  questionFormErrors,
  questionFormOf,
  removeOption,
  updateQuestionBody,
  type QuestionForm,
} from '../../../features/adminAcademy/lib/adminAcademyRules';
import { ACADEMY_LIMITS, type AdminAcademyCourse, type AdminAcademyQuestion } from '../../../features/adminAcademy/model/adminAcademyTypes';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import styles from '../AdminAcademyPage.module.css';
import { DialogAlert, Field } from './Fields';
import { fieldErrorText } from './fieldText';

/**
 * «Test savoli» oynasi (admin-akademiya «test» oynasi): savol matni (1000 gacha), 2–6 variant (har biri 300 gacha),
 * bitta to'g'ri javob (doira bilan belgilanadi) va tartib raqami. To'g'ri javob faqat adminga ko'rinadi — sotuvchiga
 * yuborilmaydi.
 */
export function QuestionDialog({ course, question, onClose }: { course: AdminAcademyCourse; question?: AdminAcademyQuestion; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const groupId = useId();
  const create = useCreateQuestionMutation(course.id);
  const update = useUpdateQuestionMutation(course.id);
  const [form, setForm] = useState<QuestionForm>(() => questionFormOf(question));
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const errors = questionFormErrors(form, Boolean(question));
  const saving = create.isPending || update.isPending;

  const setOption = (index: number, value: string) => setForm((current) => ({ ...current, options: current.options.map((option, position) => (position === index ? value : option)) }));

  const submit = () => {
    setTouched(true);
    if (saving || hasQuestionErrors(errors)) return;
    setServerError(null);
    const onError = (error: unknown) => setServerError(getApiErrorMessage(error));
    if (question) {
      const body = updateQuestionBody(question, form);
      if (!Object.keys(body).length) {
        onClose();
        return;
      }
      update.mutate({ questionId: question.id, body }, {
        onSuccess: () => {
          notification.success({ title: t('aac.question.saved'), placement: 'bottomRight', duration: 4 });
          onClose();
        },
        onError,
      });
      return;
    }
    create.mutate(createQuestionBody(form), {
      onSuccess: () => {
        notification.success({ title: t('aac.question.added'), placement: 'bottomRight', duration: 4 });
        onClose();
      },
      onError,
    });
  };

  return (
    <Dialog
      open
      title={t(question ? 'aac.question.editTitle' : 'aac.question.newTitle')}
      description={course.title}
      icon={question ? <Pencil /> : <ListChecks />}
      width={600}
      locked={saving}
      onClose={onClose}
      testId="aac-question-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={saving}>{t('aac.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} saving={saving} savingLabel={t('aac.saving')} shortcut={false}>{t(question ? 'aac.save' : 'aac.question.add')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.form}>
        <Field label={t('aac.question.text')} value={form.text} onChange={(text) => setForm((current) => ({ ...current, text }))} required multiline max={ACADEMY_LIMITS.questionText}
          error={touched ? fieldErrorText(errors.text, t, ACADEMY_LIMITS.questionText) : null} placeholder={t('aac.question.textPlaceholder')} testId="aac-question-text" />
        <fieldset className={`${styles.field} ${styles.fieldset}`} aria-describedby={`${groupId}-hint`} data-testid="aac-question-options">
          <legend className={`${styles.labelRow} ${styles.legend}`}>
            <span>{t('aac.question.options')} <span className={styles.required} aria-hidden>*</span></span>
          </legend>
          {form.options.map((option, index) => (
            <div key={index} className={styles.optionRow} data-testid={`aac-option-${index}`}>
              <label className={styles.radio} data-invalid={(touched && errors.correct) || undefined} title={t('aac.question.markCorrect', { n: index + 1 })}>
                <input type="radio" name={groupId} checked={form.correctIndex === index} onChange={() => setForm((current) => ({ ...current, correctIndex: index }))} aria-label={t('aac.question.markCorrect', { n: index + 1 })} />
                <span aria-hidden />
              </label>
              <input
                className={styles.input}
                value={option}
                onChange={(event) => setOption(index, event.target.value)}
                aria-label={t('aac.question.option', { n: index + 1 })}
                aria-invalid={(touched && errors.options[index]) ? true : undefined}
                placeholder={t('aac.question.option', { n: index + 1 })}
                maxLength={ACADEMY_LIMITS.option + 50}
              />
              <button
                type="button"
                className={styles.iconButton}
                onClick={() => setForm((current) => removeOption(current, index))}
                disabled={form.options.length <= ACADEMY_LIMITS.minOptions}
                aria-label={t('aac.question.removeOption', { n: index + 1 })}
                title={t('aac.question.removeOption', { n: index + 1 })}
              >
                <X aria-hidden />
              </button>
            </div>
          ))}
          <button type="button" className={styles.addOption} onClick={() => setForm((current) => addOption(current))} disabled={form.options.length >= ACADEMY_LIMITS.maxOptions} data-testid="aac-add-option">
            <Plus aria-hidden />{t('aac.question.addOption', { max: ACADEMY_LIMITS.maxOptions })}
          </button>
          {touched && Object.keys(errors.options).length ? (
            <p className={styles.error}>{Object.values(errors.options).includes('tooLong') ? t('aac.question.optionTooLong', { max: ACADEMY_LIMITS.option }) : t('aac.question.optionEmpty')}</p>
          ) : null}
          {touched && errors.correct ? <p className={styles.error} data-testid="aac-question-correct-error">{t('aac.question.correctRequired')}</p> : null}
          <p id={`${groupId}-hint`} className={styles.hint}>{t('aac.question.optionsHint')}</p>
        </fieldset>
        <Field label={t('aac.position')} value={form.position} onChange={(position) => setForm((current) => ({ ...current, position }))} inputMode="numeric"
          error={touched ? fieldErrorText(errors.position, t, undefined, t('aac.position.invalid')) : null}
          hint={t(question ? 'aac.question.positionHint' : 'aac.question.positionNewHint')} testId="aac-question-position" />
        <DialogAlert message={serverError} testId="aac-question-error" />
      </div>
    </Dialog>
  );
}
