import { CircleX, ListChecks, Pencil, ShieldPlus, Trash2 } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import type { CategoryOption } from '../../../features/moderationRules/api/useModerationLists';
import { bannedDraftValid, checkDraftValid } from '../../../features/moderationRules/lib/moderationRules';
import { LIST_LIMITS, type BannedDraft, type CheckDraft } from '../../../features/moderationRules/model/moderationRulesTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { CheckBox } from '../../../shared/ui/CheckBox/CheckBox';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import styles from '../AdminBannedPage.module.css';

export function FormError({ text }: { text: string | null }) {
  return text ? <p className={styles.formError} role="alert"><CircleX aria-hidden /><span>{text}</span></p> : null;
}

interface FieldProps {
  label: string;
  optional?: boolean;
  required?: boolean;
  hint?: string;
  children: (id: string) => ReactNode;
}

/** Yorliq («ixtiyoriy» yoki «(majburiy)» bilan), maydon va izoh. */
export function Field({ label, optional, required, hint, children }: FieldProps) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div className={styles.field}>
      <div className={styles.labelRow}>
        <label htmlFor={id}>{label}{required ? <> <span className={styles.required}>{t('bn.form.required')}</span></> : null}</label>
        {optional ? <span className={styles.optional}>{t('bn.form.optional')}</span> : null}
      </div>
      {children(id)}
      {hint ? <p className={styles.hint}>{hint}</p> : null}
    </div>
  );
}

/** Sabab (majburiy): qo'shishda — nega taqiqlangan (backend `reason`, auditga yoziladi; kriteriy 2, TC6). */
export function ReasonField({ value, onChange, label, placeholder, hint, max = LIST_LIMITS.reason, autoFocus }: { value: string; onChange: (value: string) => void; label: string; placeholder: string; hint?: string; max?: number; autoFocus?: boolean }) {
  return (
    <Field label={label} required hint={hint}>
      {(id) => (
        <textarea id={id} className={styles.textarea} value={value} maxLength={max} placeholder={placeholder} aria-required autoFocus={autoFocus} onChange={(event) => onChange(event.target.value)} />
      )}
    </Field>
  );
}

const indent = (depth: number) => ' '.repeat(depth);

/** «Qayerda tekshiriladi» — taxtadagi uch joy; server bandi hozir faqat «Mahsulot» da. */
const PLACE_ORDER = ['PRODUCT', 'CREATIVE', 'LANDING'] as const;

/**
 * Taqiq bandi maydonlari: tovar turi, toifa, qamrov, asos (dialog va qator ichidagi tahrir uchun). «Qamrov va misollar»
 * taxtada bor, server uni saqlamaydi — maydon o'chiq va izoh bilan (taklif).
 */
export function BannedFields({ draft, onChange, categories, layout }: { draft: BannedDraft; onChange: (draft: BannedDraft) => void; categories: readonly CategoryOption[]; layout: 'dialog' | 'inline' }) {
  const { t } = useTranslation();
  const set = (patch: Partial<BannedDraft>) => onChange({ ...draft, ...patch });
  const name = (
    <Field label={t('bn.form.name')}>
      {(id) => <input id={id} className={styles.input} value={draft.name} maxLength={LIST_LIMITS.name} placeholder={t('bn.form.namePlaceholder')} aria-required autoFocus={layout === 'dialog'} onChange={(event) => set({ name: event.target.value })} />}
    </Field>
  );
  const basis = (
    <Field label={t('bn.form.basis')}>
      {(id) => <input id={id} className={styles.input} value={draft.sourceDocument} maxLength={LIST_LIMITS.sourceDocument} placeholder={t('bn.form.basisPlaceholder')} aria-required onChange={(event) => set({ sourceDocument: event.target.value })} />}
    </Field>
  );
  const category = (
    <Field label={t('bn.form.category')} optional hint={t('bn.form.categoryHint')}>
      {(id) => (
        <select id={id} className={styles.select} value={draft.categoryId} onChange={(event) => set({ categoryId: event.target.value })}>
          <option value="">{t('bn.form.categoryNone')}</option>
          {categories.map((option) => <option key={option.id} value={option.id}>{indent(option.depth)}{option.name}</option>)}
        </select>
      )}
    </Field>
  );
  const scope = (
    <Field label={t('bn.form.scope')} optional={layout === 'dialog'} hint={t('bn.form.scopeNote')}>
      {(id) => <textarea id={id} className={styles.textarea} value={draft.examples} maxLength={LIST_LIMITS.examples} placeholder={t('bn.form.scopePlaceholder')} disabled onChange={(event) => set({ examples: event.target.value })} />}
    </Field>
  );
  if (layout === 'inline') {
    return (
      <>
        <div className={styles.grid}>{name}{basis}{category}</div>
        {scope}
      </>
    );
  }
  return <>{name}{category}{scope}{basis}</>;
}

interface BannedDialogProps {
  mode: 'add' | 'edit';
  initial: BannedDraft;
  /** Tahrirda: o'zgarmagan bo'lsa saqlanmaydi. */
  changed?: (draft: BannedDraft) => boolean;
  categories: readonly CategoryOption[];
  saving: boolean;
  error: string | null;
  onSubmit: (draft: BannedDraft) => void;
  onClose: () => void;
}

/** «Taqiqlangan tovar qo‘shish» (holatlar 3.1); telefonda tahrir ham shu varaqda (4.3). */
export function BannedDialog({ mode, initial, changed, categories, saving, error, onSubmit, onClose }: BannedDialogProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(initial);
  const valid = bannedDraftValid(draft) && (!changed || changed(draft));
  return (
    <Dialog
      open
      title={mode === 'add' ? t('bn.add.title') : t('bn.edit.title')}
      description={mode === 'add' ? t('bn.add.desc') : initial.name}
      icon={mode === 'add' ? <ShieldPlus /> : <Pencil />}
      width={480}
      locked={saving}
      onClose={onClose}
      testId={mode === 'add' ? 'banned-add-dialog' : 'banned-edit-dialog'}
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={saving}>{t('bn.cancel')}</DialogCancel>
          <DialogPrimary onClick={() => onSubmit(draft)} disabled={!valid} saving={saving} savingLabel={t('bn.saving')} shortcut={false}>
            {mode === 'add' ? t('bn.add.submit') : t('bn.save')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={styles.dialogBody}>
        <BannedFields draft={draft} onChange={setDraft} categories={categories} layout="dialog" />
        <ReasonField value={draft.reason} onChange={(reason) => setDraft({ ...draft, reason })} label={t('bn.form.reason')} placeholder={t('bn.form.reasonAdd')} hint={t('bn.form.reasonHint')} />
        <p className={styles.note}>{t('bn.add.note')}</p>
        <FormError text={error} />
      </div>
    </Dialog>
  );
}

interface CheckDialogProps {
  mode: 'add' | 'edit';
  initial: CheckDraft;
  /** Tizim bandi: doirasi o'zgarmaydi (backend 409). */
  system?: boolean;
  changed?: (draft: CheckDraft) => boolean;
  saving: boolean;
  error: string | null;
  onSubmit: (draft: CheckDraft) => void;
  onClose: () => void;
}

/**
 * «Qoida qo‘shish» / tahrir: qoida, izoh, qayerda tekshiriladi, faqat BAD. Server bandi faqat mahsulot moderatsiyasida
 * tekshiriladi — «Qayerda» o'chiq va izoh bilan; tekshiruv bandi uchun sabab maydoni serverda yo'q (taklif).
 */
export function CheckDialog({ mode, initial, system = false, changed, saving, error, onSubmit, onClose }: CheckDialogProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(initial);
  const valid = checkDraftValid(draft) && (!changed || changed(draft));
  return (
    <Dialog
      open
      title={mode === 'add' ? t('bn.rule.addTitle') : t('bn.rule.editTitle')}
      description={mode === 'add' ? t('bn.rule.addDesc') : initial.title}
      icon={mode === 'add' ? <ListChecks /> : <Pencil />}
      width={480}
      locked={saving}
      onClose={onClose}
      testId={mode === 'add' ? 'rule-add-dialog' : 'rule-edit-dialog'}
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={saving}>{t('bn.cancel')}</DialogCancel>
          <DialogPrimary onClick={() => onSubmit(draft)} disabled={!valid} saving={saving} savingLabel={t('bn.saving')} shortcut={false}>
            {mode === 'add' ? t('bn.add.submit') : t('bn.save')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={styles.dialogBody}>
        <Field label={t('bn.rule.title')}>
          {(id) => <input id={id} className={styles.input} value={draft.title} maxLength={LIST_LIMITS.title} placeholder={t('bn.rule.titlePlaceholder')} aria-required autoFocus onChange={(event) => setDraft({ ...draft, title: event.target.value })} />}
        </Field>
        <Field label={t('bn.rule.description')} optional>
          {(id) => <textarea id={id} className={styles.textarea} value={draft.description} maxLength={LIST_LIMITS.description} placeholder={t('bn.rule.descriptionPlaceholder')} onChange={(event) => setDraft({ ...draft, description: event.target.value })} />}
        </Field>
        <fieldset className={styles.fieldset} disabled>
          <legend>{t('bn.rule.where')}</legend>
          <div className={styles.places}>
            {PLACE_ORDER.map((place) => (
              <label key={place} className={styles.check}>
                <CheckBox checked={place === 'PRODUCT'} disabled readOnly />
                {t(`bn.place.${place}`)}
              </label>
            ))}
          </div>
          <p className={styles.hint}>{t('bn.rule.placesNote')}</p>
        </fieldset>
        <label className={styles.check}>
          <CheckBox checked={draft.scope === 'BAD'} disabled={system} onChange={(event) => setDraft({ ...draft, scope: event.target.checked ? 'BAD' : 'ALL' })} />
          {t('bn.rule.badOnly')}
        </label>
        {system ? <p className={styles.hint}>{t('bn.rule.systemHint')}</p> : null}
        <FormError text={error} />
      </div>
    </Dialog>
  );
}

/**
 * «Bandni o‘chirasizmi?» (holatlar 3.2): sabab majburiy, qizil tugma. Server o'chirishda sabab qabul qilmaydi
 * (`DELETE` tanasiz) — sabab yuborilmaydi, oynada buni aytadi (taklif).
 */
export function DeleteDialog({ title, name, note, saving, error, onConfirm, onClose, testId }: { title: string; name: string; note: string; saving: boolean; error: string | null; onConfirm: () => void; onClose: () => void; testId: string }) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  return (
    <Dialog
      open
      title={title}
      description={name}
      icon={<Trash2 />}
      tone="danger"
      width={440}
      locked={saving}
      onClose={onClose}
      testId={testId}
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={saving}>{t('bn.cancel')}</DialogCancel>
          <DialogPrimary onClick={onConfirm} disabled={!reason.trim()} saving={saving} savingLabel={t('bn.deleting')} danger shortcut={false}>{t('bn.delete')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.dialogBody}>
        <ReasonField value={reason} onChange={setReason} label={t('bn.form.reason')} placeholder={t('bn.form.reasonDelete')} hint={t('bn.delete.reasonNote')} max={LIST_LIMITS.deleteReason} autoFocus />
        <p className={styles.note}>{note}</p>
        <FormError text={error} />
      </div>
    </Dialog>
  );
}

/** Telefon: «⋯» — band amallari varag'i (holatlar 4.2). */
export function ItemSheet({ title, onEdit, onDelete, onClose }: { title: string; onEdit: () => void; onDelete: (() => void) | null; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Dialog open title={title} icon={<ListChecks />} tone="neutral" onClose={onClose} testId="list-item-sheet">
      <div className={styles.sheetActions}>
        <button type="button" className={styles.sheetButton} onClick={onEdit}><Pencil aria-hidden />{t('bn.edit')}</button>
        {onDelete ? <button type="button" className={styles.sheetButton} data-danger onClick={onDelete}><Trash2 aria-hidden />{t('bn.delete')}</button> : null}
      </div>
    </Dialog>
  );
}
