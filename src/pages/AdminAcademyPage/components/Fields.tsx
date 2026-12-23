import { CircleAlert } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import styles from '../AdminAcademyPage.module.css';

interface FieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  /** Belgilar chegarasi — o'ngda «12 / 200». */
  max?: number;
  error?: string | null;
  hint?: ReactNode;
  placeholder?: string;
  testId?: string;
  multiline?: boolean;
  inputMode?: 'numeric' | 'text';
  disabled?: boolean;
}

/** Oyna maydoni (komponentlar-E: yorliq, majburiy «*», hisoblagich, izoh yoki xato). */
export function Field({ label, value, onChange, required, max, error, hint, placeholder, testId, multiline, inputMode, disabled }: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const shared = {
    id,
    value,
    placeholder,
    disabled,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error || hint ? hintId : undefined,
    'data-testid': testId,
  };
  return (
    <div className={styles.field}>
      <div className={styles.labelRow}>
        <label htmlFor={id}>{label}{required ? <> <span className={styles.required} aria-hidden>*</span></> : null}</label>
        {max ? <span className={styles.counter} aria-hidden>{value.trim().length} / {max}</span> : null}
      </div>
      {multiline
        ? <textarea {...shared} className={styles.textarea} onChange={(event) => onChange(event.target.value)} />
        : <input {...shared} className={styles.input} inputMode={inputMode} onChange={(event) => onChange(event.target.value)} />}
      {error ? <p id={hintId} className={styles.error}>{error}</p> : hint ? <p id={hintId} className={styles.hint}>{hint}</p> : null}
    </div>
  );
}

/** Server rad etdi: matni oyna ichida (forma saqlanadi). */
export function DialogAlert({ message, title, testId }: { message: string | null; title?: string; testId?: string }) {
  const { t } = useTranslation();
  if (!message) return null;
  return (
    <div className={styles.alert} role="alert" data-testid={testId}>
      <CircleAlert aria-hidden />
      <div><strong>{title ?? t('aac.form.serverError')}</strong><p>{message}</p></div>
    </div>
  );
}
