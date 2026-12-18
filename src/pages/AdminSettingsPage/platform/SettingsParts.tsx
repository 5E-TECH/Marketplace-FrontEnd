import { CloudOff, RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { getApiRequestId } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import base from '../components/FraudSection.module.css';
import styles from './PlatformSettings.module.css';

export function LoadingRow() {
  const { t } = useTranslation();
  return <p className={base.loading} role="status"><span className={base.spinner} aria-hidden />{t('pst.loading')}</p>;
}

/** Yuklanmadi: «tizim javob bermadi» + xato raqami va «Qayta urinish» (FE-21 naqshi). */
export function LoadError({ error, retrying, onRetry, title, text }: { error: unknown; retrying: boolean; onRetry: () => void; title?: string; text?: string }) {
  const { t } = useTranslation();
  const code = getApiRequestId(error);
  return (
    <div className={base.alert} role="alert" data-testid="settings-load-error">
      <span className={base.alertIcon} aria-hidden><CloudOff /></span>
      <div className={base.alertBody}>
        <p className={base.alertTitle}>{title ?? t('fs.loadError')}</p>
        <p className={base.alertText}>
          {text ?? t('pst.loadErrorText')}
          {code ? <> {t('fs.errCode')} <span className={base.code}>{code}</span></> : null}
        </p>
        <div className={base.alertActions}>
          <button type="button" className={`${base.button} ${base.secondary} ${base.large}`} onClick={onRetry} disabled={retrying}>
            <RefreshCw aria-hidden />{t('fs.retry')}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Karta pasti (ko'rish): chapda qo'llanish izohi, o'ngda qo'shimcha («Ishlatiladi: …»). */
export function SectionFoot({ text, extra }: { text: ReactNode; extra?: ReactNode }) {
  return (
    <div className={styles.sectionFoot}>
      <p className={styles.sectionFootText}>{text}</p>
      {extra ? <p className={styles.sectionFootExtra}>{extra}</p> : null}
    </div>
  );
}
