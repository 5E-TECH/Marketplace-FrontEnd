import { KeyRound, TriangleAlert } from 'lucide-react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { CopyButton } from '../../../shared/ui/CopyButton/CopyButton';
import { Dialog, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import styles from './staffUi.module.css';

/** Kimga beriladi: xodim (sukut) yoki (FE-107) superadmin ochgan sotuvchi va optovik. */
export type PasswordAudience = 'staff' | 'seller' | 'wholesaler';

interface TemporaryPasswordDialogProps {
  name: string;
  code: string;
  password: string;
  noSms: boolean;
  audience?: PasswordAudience;
  onClose: () => void;
}

/**
 * Vaqtinchalik parol — bir marta (D4 «Vaqtinchalik parolni menga ko'rsatish»; xodim qo'shilganda SMS ketmagan bo'lsa —
 * backend parolni javobda bir marta qaytaradi, fe-15 §4). Oyna yopilgach parol hech qayerda saqlanmaydi.
 */
export function TemporaryPasswordDialog({ name, code, password, noSms, audience = 'staff', onClose }: TemporaryPasswordDialogProps) {
  const { t } = useTranslation();
  const staff = audience === 'staff';
  return (
    <Dialog
      open
      title={t('staff.tempPw.title')}
      description={t('staff.tempPw.sub', { name, code })}
      icon={<KeyRound />}
      width={440}
      onClose={onClose}
      testId="staff-temp-password"
      footer={<DialogPrimary onClick={onClose} shortcut={false}>{t('staff.tempPw.done')}</DialogPrimary>}
    >
      {noSms ? <p className={styles.noteWarning}><TriangleAlert aria-hidden /><span>{t(staff ? 'staff.tempPw.noSms' : 'pwl.tempPw.noSms')}</span></p> : null}
      <div className={styles.secret}>
        <span className={styles.secretLabel}>{t('staff.tempPw.label')}</span>
        <code data-testid="staff-temp-password-value">{password}</code>
        <CopyButton text={password} ariaLabel={t('staff.tempPw.copy')} successMessage={t('staff.tempPw.copied')} />
      </div>
      <p className={styles.dialogText}>{t(staff ? 'staff.tempPw.text' : audience === 'seller' ? 'pwl.tempPw.textSeller' : 'pwl.tempPw.textWholesaler')}</p>
    </Dialog>
  );
}
