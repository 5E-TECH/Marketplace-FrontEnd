import { aroundValue, countdown, VALUE_MARK } from '../../../features/wholesalerCabinet/model/profileModel';
import type { CodeChallenge } from '../../../features/wholesalerCabinet/model/profileTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatUzPhone } from '../../../shared/lib/phone';
import { useNow } from '../model/profileFormat';
import styles from '../WholesalerProfilePage.module.css';
import { FieldError } from './ProfileUi';

export type CodeError = 'invalid' | 'wrong' | 'expired' | null;

/**
 * SMS kod qadami (optovik-profil.holatlar 3 «2 / 2 — SMS kod», kirish raqami): «Kod +998 … raqamiga yuborildi.»,
 * 52 px kod maydoni va «amal qiladi: 04:31»; muddati o'tsa — «Kodni qayta yuborish».
 */
export function CodeStep({ id, challenge, code, error, resending, disabled, onCode, onResend }: {
  id: string;
  challenge: CodeChallenge;
  code: string;
  error: CodeError;
  resending: boolean;
  disabled?: boolean;
  onCode: (code: string) => void;
  onResend: () => void;
}) {
  const { t } = useTranslation();
  const now = useNow();
  const left = countdown(challenge.expiresAt, now);
  const expired = left === '00:00' || error === 'expired';
  const [before, after] = aroundValue(t('wc.profile.code.sent', { phone: VALUE_MARK }));
  const message = expired ? t('wc.profile.code.expired') : error === 'wrong' ? t('wc.profile.code.wrong') : error === 'invalid' ? t('wc.profile.code.invalid') : null;

  return (
    <>
      <p className={styles.dialogText}>
        {before}
        <strong>{formatUzPhone(challenge.sentTo)}</strong>
        {after}
      </p>
      <div className={styles.field}>
        <div className={styles.label}>
          <label htmlFor={id}>{t('wc.profile.code.label')}</label>
          <span className={styles.labelAside}>
            {t('wc.profile.code.validFor')} <strong>{left}</strong>
          </span>
        </div>
        <input
          id={id}
          className={styles.code}
          value={code.replace(/^(\d{3})(?=\d)/, '$1 ')}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          disabled={disabled}
          aria-invalid={message ? true : undefined}
          aria-describedby={message ? `${id}-error` : undefined}
          onChange={(event) => onCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
        />
        {message ? <FieldError id={`${id}-error`}>{message}</FieldError> : null}
        {expired ? (
          <p className={styles.hint}>
            <button type="button" className={styles.textButton} disabled={resending} aria-busy={resending || undefined} onClick={onResend}>
              {t('wc.profile.code.resend')}
            </button>
          </p>
        ) : null}
      </div>
    </>
  );
}
