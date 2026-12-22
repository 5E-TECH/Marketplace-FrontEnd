import { ArrowDown, ArrowUp, CircleX, ListPlus, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { criterionError, newDraftKey, type CriterionError } from '../../../features/callEvaluation/lib/evaluationRules';
import { TEMPLATE_LIMITS, type TemplateDraftCriterion } from '../../../features/callEvaluation/model/evaluationTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import styles from '../ScorecardPage.module.css';

type Translate = ReturnType<typeof useTranslation>['t'];

const errorText = (t: Translate, error: CriterionError) => t(`cev.sc.err.${error}`);

/** Ball maydoni: bo'sh — null, aks holda son (butunligini tekshiruv aytadi). */
const scoreOf = (raw: string) => (raw.trim() === '' ? null : Number(raw));

interface CriteriaEditorProps {
  draft: TemplateDraftCriterion[];
  onChange: (draft: TemplateDraftCriterion[]) => void;
  /** Saqlash bosilgan — qator xatolari ko'rinadi. */
  touched: boolean;
  disabled: boolean;
}

/** Tahrir rejimi: har qatorda nom, izoh va ball; tartib (↑ ↓) va o'chirish. Saqlanmaguncha server o'zgarmaydi. */
export function CriteriaEditor({ draft, onChange, touched, disabled }: CriteriaEditorProps) {
  const { t } = useTranslation();
  const baseId = useId();
  const patch = (index: number, value: Partial<TemplateDraftCriterion>) => onChange(draft.map((item, at) => (at === index ? { ...item, ...value } : item)));
  const move = (index: number, shift: number) => {
    const next = [...draft];
    const [item] = next.splice(index, 1);
    next.splice(index + shift, 0, item);
    onChange(next);
  };
  return (
    <ol className={styles.editRows} aria-label={t('cev.sc.criteria')}>
      {draft.map((item, index) => {
        const error = touched ? criterionError(draft, index) : null;
        const number = String(index + 1);
        const title = item.title.trim() || number;
        const errorId = `${baseId}-${item.key}-error`;
        const scoreError = error === 'scoreRange';
        const titleError = error === 'titleRequired' || error === 'titleLength' || error === 'titleDuplicate';
        return (
          <li key={item.key} className={styles.editRow} data-invalid={error ? true : undefined} data-testid="scorecard-edit-row">
            <span className={styles.num}>{number}</span>
            <div className={styles.fields}>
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
              <input
                className={styles.input}
                value={item.description}
                maxLength={TEMPLATE_LIMITS.descriptionMax}
                placeholder={t('cev.sc.f.descriptionPlaceholder')}
                aria-label={`${t('cev.sc.f.description')} ${number}`}
                aria-invalid={error === 'descriptionLength' || undefined}
                disabled={disabled}
                onChange={(event) => patch(index, { description: event.target.value })}
              />
            </div>
            <input
              className={`${styles.input} ${styles.scoreCell}`}
              data-score
              type="number"
              inputMode="numeric"
              min={TEMPLATE_LIMITS.scoreMin}
              max={TEMPLATE_LIMITS.scoreMax}
              step={1}
              value={item.maxScore === null || Number.isNaN(item.maxScore) ? '' : String(item.maxScore)}
              aria-label={`${t('cev.sc.f.score')} ${number}`}
              aria-invalid={scoreError || undefined}
              aria-describedby={error ? errorId : undefined}
              disabled={disabled}
              onChange={(event) => patch(index, { maxScore: scoreOf(event.target.value) })}
              data-testid="scorecard-score"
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
  );
}

interface AddCriterionDialogProps {
  draft: readonly TemplateDraftCriterion[];
  onAdd: (item: TemplateDraftCriterion) => void;
  onClose: () => void;
}

/** «Mezon qo‘shish» oynasi (sahifalar-royxati №130 «oyna: mezon qo‘shish»): nom, izoh (ixtiyoriy), ball. */
export function AddCriterionDialog({ draft, onAdd, onClose }: AddCriterionDialogProps) {
  const { t } = useTranslation();
  const baseId = useId();
  const [item, setItem] = useState<TemplateDraftCriterion>(() => ({ key: newDraftKey(), id: null, title: '', description: '', maxScore: null }));
  const [touched, setTouched] = useState(false);
  const all = [...draft, item];
  const error = touched ? criterionError(all, all.length - 1) : null;
  const left = TEMPLATE_LIMITS.total - draft.reduce((sum, entry) => sum + (entry.maxScore ?? 0), 0);
  const submit = () => {
    setTouched(true);
    if (criterionError(all, all.length - 1) !== null) return;
    onAdd({ ...item, title: item.title.trim(), description: item.description.trim() });
  };
  const titleId = `${baseId}-title`;
  const descriptionId = `${baseId}-description`;
  const scoreId = `${baseId}-score`;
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
        <div className={styles.field}>
          <div className={styles.labelRow}><label htmlFor={descriptionId}>{t('cev.sc.f.description')}</label><span className={styles.optional}>{t('cev.sc.f.optional')}</span></div>
          <input
            id={descriptionId}
            className={`${styles.input} ${styles.dialogInput}`}
            value={item.description}
            maxLength={TEMPLATE_LIMITS.descriptionMax}
            placeholder={t('cev.sc.f.descriptionPlaceholder')}
            onChange={(event) => setItem({ ...item, description: event.target.value })}
          />
        </div>
        <div className={styles.field}>
          <div className={styles.labelRow}>
            <label htmlFor={scoreId}>{t('cev.sc.f.score')}</label>
            {left > 0 ? <span className={styles.optional}>{t('cev.sc.sumLeft', { count: left })}</span> : null}
          </div>
          <input
            id={scoreId}
            className={`${styles.input} ${styles.dialogInput}`}
            data-score
            type="number"
            inputMode="numeric"
            min={TEMPLATE_LIMITS.scoreMin}
            max={TEMPLATE_LIMITS.scoreMax}
            step={1}
            value={item.maxScore === null || Number.isNaN(item.maxScore) ? '' : String(item.maxScore)}
            aria-required
            aria-invalid={error === 'scoreRange' || undefined}
            onChange={(event) => setItem({ ...item, maxScore: scoreOf(event.target.value) })}
            data-testid="scorecard-add-score"
          />
        </div>
        {error ? <p className={styles.fieldError} role="alert"><CircleX aria-hidden /><span>{errorText(t, error)}</span></p> : null}
      </div>
    </Dialog>
  );
}
