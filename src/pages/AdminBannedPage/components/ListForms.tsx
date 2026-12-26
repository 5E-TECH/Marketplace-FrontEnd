import { CircleX, ListChecks, Pencil, ShieldPlus, Trash2 } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import type { CategoryOption } from '../../../features/moderationRules/api/useModerationLists';
import { bannedDraftValid, checkDraftValid, tooLong } from '../../../features/moderationRules/lib/moderationRules';
import { LIST_LIMITS, RULE_PLACES, type BannedDraft, type CheckDraft } from '../../../features/moderationRules/model/moderationRulesTypes';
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
  /** Maydon ostidagi qizil izoh (masalan, matn chegaradan uzun) — saqlash tugmasi nega yopiqligini ko'rsatadi. */
  error?: string | null;
  children: (id: string) => ReactNode;
}

/** Yorliq («ixtiyoriy» yoki «(majburiy)» bilan), maydon va izoh. */
export function Field({ label, optional, required, hint, error, children }: FieldProps) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div className={styles.field}>
      <div className={styles.labelRow}>
        <label htmlFor={id}>{label}{required ? <> <span className={styles.required}>{t('bn.form.required')}</span></> : null}</label>
        {optional ? <span className={styles.optional}>{t('bn.form.optional')}</span> : null}
      </div>
      {children(id)}
      {error ? <p className={styles.fieldError} role="alert">{error}</p> : null}
      {hint ? <p className={styles.hint}>{hint}</p> : null}
    </div>
  );
}

/**
 * Sabab (majburiy, backend `reason`; kriteriy 2, TC6): qo'shishda — nega taqiqlangan (yozuvga va auditga), tahrirda —
 * «O‘zgartirish sababi», o'chirishda — nega o'chirilyapti (ikkalasi faqat auditga).
 */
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

/**
 * Taqiq bandi maydonlari: tovar turi, toifa, qamrov va misollar (`scope`), asos (dialog va qator ichidagi tahrir uchun).
 * `original` — tahrirda yozuvning hozirgi qiymatlari: o'zgarmagan uzun maydonga izoh chiqmaydi (`tooLong`).
 */
export function BannedFields({ draft, original, onChange, categories, layout }: { draft: BannedDraft; original?: BannedDraft; onChange: (draft: BannedDraft) => void; categories: readonly CategoryOption[]; layout: 'dialog' | 'inline' }) {
  const { t } = useTranslation();
  const set = (patch: Partial<BannedDraft>) => onChange({ ...draft, ...patch });
  const long = (value: string, max: number, before?: string) => (tooLong(value, max, before) ? t('bn.form.tooLong', { max }) : null);
  const name = (
    <Field label={t('bn.form.name')} error={long(draft.name, LIST_LIMITS.name, original?.name)}>
      {(id) => <input id={id} className={styles.input} value={draft.name} maxLength={LIST_LIMITS.name} placeholder={t('bn.form.namePlaceholder')} aria-required autoFocus={layout === 'dialog'} onChange={(event) => set({ name: event.target.value })} />}
    </Field>
  );
  const basis = (
    <Field label={t('bn.form.basis')} error={long(draft.basis, LIST_LIMITS.basis, original?.basis)}>
      {(id) => <input id={id} className={styles.input} value={draft.basis} maxLength={LIST_LIMITS.basis} placeholder={t('bn.form.basisPlaceholder')} aria-required onChange={(event) => set({ basis: event.target.value })} />}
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
    <Field label={t('bn.form.scope')} optional={layout === 'dialog'} error={long(draft.scope, LIST_LIMITS.scope, original?.scope)}>
      {(id) => <textarea id={id} className={styles.textarea} value={draft.scope} maxLength={LIST_LIMITS.scope} placeholder={t('bn.form.scopePlaceholder')} onChange={(event) => set({ scope: event.target.value })} />}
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
  const original = mode === 'edit' ? initial : undefined;
  const valid = bannedDraftValid(draft, original) && (!changed || changed(draft));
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
        <BannedFields draft={draft} original={original} onChange={setDraft} categories={categories} layout="dialog" />
        <ReasonField
          value={draft.reason}
          onChange={(reason) => setDraft({ ...draft, reason })}
          label={mode === 'add' ? t('bn.form.reason') : t('bn.form.changeReason')}
          placeholder={mode === 'add' ? t('bn.form.reasonAdd') : t('bn.form.reasonEdit')}
          hint={mode === 'add' ? t('bn.form.reasonHint') : t('bn.form.changeReasonHint')}
        />
        <p className={styles.note}>{t('bn.add.note')}</p>
        <FormError text={error} />
      </div>
    </Dialog>
  );
}

interface CheckDialogProps {
  mode: 'add' | 'edit';
  initial: CheckDraft;
  /** Tizim qoidasi: `badOnly` o'zgarmaydi, «Mahsulot» olinmaydi (backend 409). */
  system?: boolean;
  changed?: (draft: CheckDraft) => boolean;
  saving: boolean;
  error: string | null;
  onSubmit: (draft: CheckDraft) => void;
  onClose: () => void;
}

/**
 * «Qoida qo‘shish» / tahrir: qoida, izoh, qayerda tekshiriladi (`places`, kamida bittasi), faqat BAD va sabab (majburiy,
 * auditga). Mahsulot tasdig'ida «Mahsulot» belgilangan qoidalar majburiy.
 */
export function CheckDialog({ mode, initial, system = false, changed, saving, error, onSubmit, onClose }: CheckDialogProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(initial);
  const original = mode === 'edit' ? initial : undefined;
  const valid = checkDraftValid(draft, original) && (!changed || changed(draft));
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
        <Field label={t('bn.rule.title')} error={tooLong(draft.title, LIST_LIMITS.title, original?.title) ? t('bn.form.tooLong', { max: LIST_LIMITS.title }) : null}>
          {(id) => <input id={id} className={styles.input} value={draft.title} maxLength={LIST_LIMITS.title} placeholder={t('bn.rule.titlePlaceholder')} aria-required autoFocus onChange={(event) => setDraft({ ...draft, title: event.target.value })} />}
        </Field>
        <Field label={t('bn.rule.description')} optional error={tooLong(draft.description, LIST_LIMITS.description, original?.description) ? t('bn.form.tooLong', { max: LIST_LIMITS.description }) : null}>
          {(id) => <textarea id={id} className={styles.textarea} value={draft.description} maxLength={LIST_LIMITS.description} placeholder={t('bn.rule.descriptionPlaceholder')} onChange={(event) => setDraft({ ...draft, description: event.target.value })} />}
        </Field>
        <fieldset className={styles.fieldset}>
          <legend>{t('bn.rule.where')}</legend>
          <div className={styles.places}>
            {RULE_PLACES.map((place) => (
              <label key={place} className={styles.check}>
                <CheckBox
                  checked={draft.places.includes(place)}
                  disabled={system && place === 'PRODUCT'}
                  onChange={(event) => setDraft({ ...draft, places: event.target.checked ? [...draft.places, place] : draft.places.filter((item) => item !== place) })}
                />
                {t(`bn.place.${place}`)}
              </label>
            ))}
          </div>
          <p className={styles.hint}>{draft.places.length ? t('bn.rule.placesNote') : t('bn.rule.placesRequired')}</p>
        </fieldset>
        <label className={styles.check}>
          <CheckBox checked={draft.badOnly} disabled={system} onChange={(event) => setDraft({ ...draft, badOnly: event.target.checked })} />
          {t('bn.rule.badOnly')}
        </label>
        {system ? <p className={styles.hint}>{t('bn.rule.systemHint')}</p> : null}
        <ReasonField
          value={draft.reason}
          onChange={(reason) => setDraft({ ...draft, reason })}
          label={mode === 'add' ? t('bn.form.reason') : t('bn.form.changeReason')}
          placeholder={mode === 'add' ? t('bn.form.reasonAdd') : t('bn.form.reasonEdit')}
          hint={t('bn.rule.reasonHint')}
        />
        <FormError text={error} />
      </div>
    </Dialog>
  );
}

/** «Bandni o‘chirasizmi?» (holatlar 3.2): sabab majburiy (`DELETE` tanasida `{ reason }`, auditga), qizil tugma. */
export function DeleteDialog({ title, name, note, saving, error, onConfirm, onClose, testId }: { title: string; name: string; note: string; saving: boolean; error: string | null; onConfirm: (reason: string) => void; onClose: () => void; testId: string }) {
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
          <DialogPrimary onClick={() => onConfirm(reason.trim())} disabled={!reason.trim()} saving={saving} savingLabel={t('bn.deleting')} danger shortcut={false}>{t('bn.delete')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.dialogBody}>
        <ReasonField value={reason} onChange={setReason} label={t('bn.form.reason')} placeholder={t('bn.form.reasonDelete')} autoFocus />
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
