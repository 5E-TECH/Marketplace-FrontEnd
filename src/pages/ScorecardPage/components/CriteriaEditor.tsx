import { ArrowDown, ArrowUp, CircleX, ListPlus, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { criterionError, newDraftUid, totalWeightOf, weightShare, type CriterionError } from '../../../features/callEvaluation/lib/evaluationRules';
import { TEMPLATE_LIMITS, type TemplateDraftCriterion } from '../../../features/callEvaluation/model/evaluationTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import styles from '../ScorecardPage.module.css';

type Translate = ReturnType<typeof useTranslation>['t'];

const errorText = (t: Translate, error: CriterionError) => t(`cev.sc.err.${error}`);

/** Son maydoni: bo'sh — null, aks holda son (butunligini tekshiruv aytadi). */
const numberOf = (raw: string) => (raw.trim() === '' ? null : Number(raw));
const numberValue = (value: number | null) => (value === null || Number.isNaN(value) ? '' : String(value));

interface CriteriaEditorProps {
  draft: TemplateDraftCriterion[];
  onChange: (draft: TemplateDraftCriterion[]) => void;
  /** Saqlash bosilgan — qator xatolari ko'rinadi. */
  touched: boolean;
  disabled: boolean;
}

/** Tahrir rejimi: har qatorda nom, og'irlik (ulushi bilan) va eng yuqori ball; tartib (↑ ↓) va o'chirish. Saqlanmaguncha server o'zgarmaydi. */
export function CriteriaEditor({ draft, onChange, touched, disabled }: CriteriaEditorProps) {
  const { t } = useTranslation();
  const baseId = useId();
  const totalWeight = totalWeightOf(draft);
  const patch = (index: number, value: Partial<TemplateDraftCriterion>) => onChange(draft.map((item, at) => (at === index ? { ...item, ...value } : item)));
  const move = (index: number, shift: number) => {
    const next = [...draft];
    const [item] = next.splice(index, 1);
    next.splice(index + shift, 0, item);
    onChange(next);
  };
  return (
    <>
      <div className={styles.editHead} aria-hidden>
        <span>№</span><span>{t('cev.sc.f.title')}</span><span>{t('cev.sc.f.weight')}</span><span>{t('cev.sc.f.maxScore')}</span><span />
      </div>
      <ol className={styles.editRows} aria-label={t('cev.sc.criteria')}>
        {draft.map((item, index) => {
          const error = touched ? criterionError(draft, index) : null;
          const number = String(index + 1);
          const title = item.title.trim() || number;
          const errorId = `${baseId}-${item.uid}-error`;
          const titleError = error === 'titleRequired' || error === 'titleLength' || error === 'titleDuplicate';
          return (
            <li key={item.uid} className={styles.editRow} data-invalid={error ? true : undefined} data-testid="scorecard-edit-row">
              <span className={styles.num}>{number}</span>
              <input
                className={styles.input}
                value={item.title}
                maxLength={TEMPLATE_LIMITS.titleMax}
                placeholder={t('cev.sc.f.titlePlaceholder')}
                aria-label={`${t('cev.sc.f.title')} ${number}`}
                aria-invalid={titleError || undefined}
                aria-describedby={error ? errorId : undefined}
                disabled={disabled}
                onChange={(event) => patch(index, { title: event.target.value })}
                data-testid="scorecard-title"
              />
              <span className={styles.numberCell}>
                <input
                  className={styles.input}
                  data-score
                  type="number"
                  inputMode="numeric"
                  min={TEMPLATE_LIMITS.weightMin}
                  max={TEMPLATE_LIMITS.weightMax}
                  step={1}
                  value={numberValue(item.weight)}
                  aria-label={`${t('cev.sc.f.weight')} ${number}`}
                  aria-invalid={error === 'weightRange' || undefined}
                  aria-describedby={error ? errorId : undefined}
                  disabled={disabled}
                  onChange={(event) => patch(index, { weight: numberOf(event.target.value) })}
                  data-testid="scorecard-weight-input"
                />
                <small>{t('cev.sc.share', { value: weightShare(item.weight ?? 0, totalWeight) })}</small>
              </span>
              <input
                className={styles.input}
                data-score
                type="number"
                inputMode="numeric"
                min={TEMPLATE_LIMITS.maxScoreMin}
                max={TEMPLATE_LIMITS.maxScoreMax}
                step={1}
                value={numberValue(item.maxScore)}
                aria-label={`${t('cev.sc.f.maxScore')} ${number}`}
                aria-invalid={error === 'maxScoreRange' || undefined}
                aria-describedby={error ? errorId : undefined}
                disabled={disabled}
                onChange={(event) => patch(index, { maxScore: numberOf(event.target.value) })}
                data-testid="scorecard-max-input"
              />
              <div className={styles.rowButtons}>
                <button type="button" className={styles.icon} aria-label={t('cev.sc.up', { title })} disabled={disabled || index === 0} onClick={() => move(index, -1)}><ArrowUp aria-hidden /></button>
                <button type="button" className={styles.icon} aria-label={t('cev.sc.down', { title })} disabled={disabled || index === draft.length - 1} onClick={() => move(index, 1)}><ArrowDown aria-hidden /></button>
                <button type="button" className={styles.icon} data-danger aria-label={t('cev.sc.remove', { title })} disabled={disabled || draft.length <= TEMPLATE_LIMITS.minCriteria} onClick={() => onChange(draft.filter((_, at) => at !== index))} data-testid="scorecard-remove">
                  <Trash2 aria-hidden />
                </button>
              </div>
              {error ? <p id={errorId} className={styles.rowError}><CircleX aria-hidden /><span>{errorText(t, error)}</span></p> : null}
            </li>
          );
        })}
      </ol>
    </>
  );
}

interface AddCriterionDialogProps {
  draft: readonly TemplateDraftCriterion[];
  onAdd: (item: TemplateDraftCriterion) => void;
  onClose: () => void;
}

/** «Mezon qo‘shish» oynasi (sahifalar-royxati №130 «oyna: mezon qo‘shish»): nom, og'irlik va eng yuqori ball. */
export function AddCriterionDialog({ draft, onAdd, onClose }: AddCriterionDialogProps) {
  const { t } = useTranslation();
  const baseId = useId();
  const [item, setItem] = useState<TemplateDraftCriterion>(() => ({ uid: newDraftUid(), key: null, title: '', weight: null, maxScore: 5 }));
  const [touched, setTouched] = useState(false);
  const all = [...draft, item];
  const error = touched ? criterionError(all, all.length - 1) : null;
  const submit = () => {
    setTouched(true);
    if (criterionError(all, all.length - 1) !== null) return;
    onAdd({ ...item, title: item.title.trim() });
  };
  const titleId = `${baseId}-title`;
  const weightId = `${baseId}-weight`;
  const maxId = `${baseId}-max`;
  return (
    <Dialog
      open
      title={t('cev.sc.add')}
      description={t('cev.sc.addDesc')}
      icon={<ListPlus />}
      onClose={onClose}
      testId="scorecard-add-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose}>{t('cev.sc.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} icon={<ListPlus aria-hidden />}>{t('cev.sc.addSubmit')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.dialogBody}>
        <div className={styles.field}>
          <div className={styles.labelRow}><label htmlFor={titleId}>{t('cev.sc.f.title')}</label></div>
          <input
            id={titleId}
            className={`${styles.input} ${styles.dialogInput}`}
            value={item.title}
            maxLength={TEMPLATE_LIMITS.titleMax}
            placeholder={t('cev.sc.f.titlePlaceholder')}
            aria-required
            aria-invalid={(error !== null && error.startsWith('title')) || undefined}
            autoFocus
            onChange={(event) => setItem({ ...item, title: event.target.value })}
            data-testid="scorecard-add-title"
          />
        </div>
        <div className={styles.fieldPair}>
          <div className={styles.field}>
            <div className={styles.labelRow}><label htmlFor={weightId}>{t('cev.sc.f.weight')}</label><span className={styles.optional}>1–100</span></div>
            <input
              id={weightId}
              className={`${styles.input} ${styles.dialogInput}`}
              data-score
              type="number"
              inputMode="numeric"
              min={TEMPLATE_LIMITS.weightMin}
              max={TEMPLATE_LIMITS.weightMax}
              step={1}
              value={numberValue(item.weight)}
              aria-required
              aria-invalid={error === 'weightRange' || undefined}
              onChange={(event) => setItem({ ...item, weight: numberOf(event.target.value) })}
              data-testid="scorecard-add-weight"
            />
          </div>
          <div className={styles.field}>
            <div className={styles.labelRow}><label htmlFor={maxId}>{t('cev.sc.f.maxScore')}</label><span className={styles.optional}>1–10</span></div>
            <input
              id={maxId}
              className={`${styles.input} ${styles.dialogInput}`}
              data-score
              type="number"
              inputMode="numeric"
              min={TEMPLATE_LIMITS.maxScoreMin}
              max={TEMPLATE_LIMITS.maxScoreMax}
              step={1}
              value={numberValue(item.maxScore)}
              aria-required
              aria-invalid={error === 'maxScoreRange' || undefined}
              onChange={(event) => setItem({ ...item, maxScore: numberOf(event.target.value) })}
              data-testid="scorecard-add-max"
            />
          </div>
        </div>
        <p className={styles.dialogHint}>{t('cev.sc.addHint')}</p>
        {error ? <p className={styles.fieldError} role="alert"><CircleX aria-hidden /><span>{errorText(t, error)}</span></p> : null}
      </div>
    </Dialog>
  );
}
