import { CircleX } from 'lucide-react';
import type { ReactNode } from 'react';
import { parseClock, unitLabel, type SettingSpec } from '../../../features/platformSettings/lib/settingsCatalog';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import base from '../components/FraudSection.module.css';
import { groupInput, useValueText } from './settingsText';
import type { FieldError } from './useSettingsEditor';
import styles from './PlatformSettings.module.css';

/**
 * Tahrir maydoni (superadmin-sozlama-narx 1–3): nom, qiymat va birlik, ostida izoh yoki «o‘zgardi · Oldin: …»,
 * xatoda — qizil matn. `id` — e2e va yorliq uchun barqaror (`pst-field-<kalit>`).
 */
export function SettingField({ spec, raw, current, error, hint, onChange, label }: {
  spec: SettingSpec;
  raw: string;
  current: number | null;
  error: FieldError | undefined;
  hint?: ReactNode;
  label?: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const text = useValueText();
  const id = `pst-field-${spec.key}`;
  const unit = unitLabel(spec, t);
  const changed = !error && raw.trim() !== '' && isChanged(spec, raw, current);
  return (
    <div className={base.field}>
      <label htmlFor={id} className={base.fieldLabel}>{label ?? t(spec.label)}</label>
      <div className={base.inputWrap}>
        <input
          id={id}
          className={`${base.input} ${unit && unit.length > 1 ? styles.inputWide : ''} ${unit ? '' : styles.inputBare}`}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={raw}
          onChange={(event) => onChange(spec.unit === 'sum' ? groupInput(event.target.value) : event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-hint`}
          data-changed={changed || undefined}
        />
        {unit ? <span className={base.inputUnit} aria-hidden>{unit}</span> : null}
      </div>
      {error ? (
        <p id={`${id}-hint`} className={base.error}><CircleX aria-hidden /><span>{t(error.key, error.values)}</span></p>
      ) : (
        <p id={`${id}-hint`} className={base.hint}>
          {changed ? <span className={base.chip}>{t('fs.changed')}</span> : null}
          {changed ? <span>{t('fs.beforeValue', { value: spec.unit === 'sum' ? text(spec, current).replace(/\s?so‘m$/, '') : text(spec, current) })}</span> : hint ? <span>{hint}</span> : null}
        </p>
      )}
    </div>
  );
}

/** Maydondagi matn joriy qiymatdan farq qiladimi (guruhlash, vergul va foiz → ulush hisobga olinadi). */
function isChanged(spec: SettingSpec, raw: string, current: number | null): boolean {
  if (spec.unit === 'clock') return parseClock(raw) !== current;
  const normalized = Number(raw.replace(/[\s  ]/g, '').replace(',', '.'));
  if (Number.isNaN(normalized)) return true;
  const shown = current === null ? null : current * (spec.scale ?? 1);
  return shown === null || Math.abs(normalized - shown) > 1e-9;
}
