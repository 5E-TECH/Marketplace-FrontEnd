import { CircleX } from 'lucide-react';
import { useEffect } from 'react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { PhoneInput } from '../../../shared/ui/PhoneInput/PhoneInput';
import { OPERATOR_PHONE_KINDS, type PhoneField, type PhoneFormValues } from '../model/operatorPhone';
import styles from './operatorDialogs.module.css';
import ui from './staffUi.module.css';

interface OperatorPhoneFieldsProps {
  /** Oynadagi `useId` — radio guruhi va maydon id lari. */
  idPrefix: string;
  values: PhoneFormValues;
  onChange: (values: PhoneFormValues) => void;
  /** Maydon xatosi: bo'sh qiymat (frontend) yoki backend xabari (400/409) — o'sha maydon ostida. */
  error: { field: PhoneField; text: string } | null;
  disabled?: boolean;
  /** «Operator qo‘shish»da telefon ixtiyoriy — yulduzcha o'rnida «ixtiyoriy». */
  optional?: boolean;
  /** Maydon ostidagi izoh (sukut — tur bo'yicha). */
  hint?: string;
}

/**
 * Telefon turi va raqam (admin-operatorlar-jamoasi.holatlar «Softfon hisobi» oynasidagi radio kartalar va «Ko‘prik raqami»
 * maydoni uslubida): ichki raqam — oddiy maydon, mobil — «+998» qotirilgan telefon maydoni. Raqam qoidasini backend
 * tekshiradi; uning xabari raqam maydoni ostida chiqadi.
 */
export function OperatorPhoneFields({ idPrefix, values, onChange, error, disabled = false, optional = false, hint }: OperatorPhoneFieldsProps) {
  const { t } = useTranslation();
  const inputId = `${idPrefix}-phone-value`;
  const kindError = error?.field === 'kind' ? error.text : null;
  const valueError = error?.field === 'value' ? error.text : null;
  const describedBy = valueError ? `${inputId}-error` : `${inputId}-hint`;

  // Telefonda oyna pastki panel — xato maydon ostida, ko'rinmay qolmasin.
  useEffect(() => {
    if (valueError) document.getElementById(`${inputId}-error`)?.scrollIntoView({ block: 'nearest' });
  }, [inputId, valueError]);

  return (
    <>
      <fieldset className={ui.fieldset} disabled={disabled} aria-describedby={kindError ? `${idPrefix}-kind-error` : undefined}>
        <legend className={ui.legend}>{t('oph.kind.legend')}</legend>
        <div className={ui.options}>
          {OPERATOR_PHONE_KINDS.map((kind) => {
            const selected = values.kind === kind;
            const id = `${idPrefix}-kind-${kind}`;
            return (
              <div key={kind} className={ui.option} data-selected={selected || undefined}>
                <div className={ui.optionRow}>
                  <label htmlFor={id} className={ui.optionLabel}>
                    <span className={ui.radio}>
                      <input type="radio" id={id} name={`${idPrefix}-kind`} checked={selected} aria-describedby={selected ? `${id}-d` : undefined} onChange={() => onChange({ ...values, kind })} />
                      <span />
                    </span>
                    <span className={ui.optionName}>{t(`oph.kind.${kind}`)}</span>
                  </label>
                </div>
                {selected ? <p id={`${id}-d`} className={ui.optionText}>{t(`oph.kindHint.${kind}`)}</p> : null}
              </div>
            );
          })}
        </div>
        {kindError ? <p id={`${idPrefix}-kind-error`} className={styles.error} role="alert"><CircleX aria-hidden /><span>{kindError}</span></p> : null}
      </fieldset>
      <div className={styles.field}>
        <div className={ui.labelRow}>
          <label htmlFor={inputId}>
            {t(`oph.field.${values.kind}`)}
            {optional ? null : <> <span className={ui.required} aria-hidden>*</span></>}
          </label>
          {optional ? <span className={styles.labelStage}>{t('oph.add.optional')}</span> : null}
        </div>
        {values.kind === 'MOBILE' ? (
          <PhoneInput
            id={inputId}
            className={styles.phone}
            value={values.mobile}
            disabled={disabled}
            status={valueError ? 'error' : undefined}
            aria-invalid={Boolean(valueError)}
            aria-describedby={describedBy}
            onChange={(mobile) => onChange({ ...values, mobile })}
          />
        ) : (
          <input
            id={inputId}
            className={styles.input}
            value={values.extension}
            disabled={disabled}
            inputMode="numeric"
            autoComplete="off"
            spellCheck={false}
            maxLength={20}
            placeholder="101"
            aria-invalid={Boolean(valueError)}
            aria-describedby={describedBy}
            onChange={(event) => onChange({ ...values, extension: event.target.value })}
          />
        )}
        {valueError
          ? <p id={`${inputId}-error`} className={styles.error} role="alert"><CircleX aria-hidden /><span>{valueError}</span></p>
          : <p id={`${inputId}-hint`} className={ui.hint}>{hint ?? t(`oph.fieldHint.${values.kind}`)}</p>}
      </div>
    </>
  );
}
