import { CircleX, RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { getApiRequestId } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import styles from './fraudUi.module.css';

/** Xato raqami: backend `requestId`, kelmasa — HTTP holati. */
function errorCode(error: unknown): string | null {
  const requestId = getApiRequestId(error);
  if (requestId) return requestId;
  const status = (error as { response?: { status?: unknown } } | null)?.response?.status;
  return typeof status === 'number' ? String(status) : null;
}

interface ErrorBlockProps {
  title: string;
  text: string;
  error: unknown;
  onRetry: () => void;
  retrying?: boolean;
  /** Hodisa paneli — katta chekinish (48/24). */
  size?: 'large';
  testId?: string;
}

/** Xato bloki (umumiy-xato-yuklanish): qizil doira, sarlavha, matn va «Xato raqami», «Qayta urinish». */
export function FraudErrorBlock({ title, text, error, onRetry, retrying, size, testId }: ErrorBlockProps) {
  const { t } = useTranslation();
  const code = errorCode(error);
  return (
    <div className={styles.errorBlock} role="alert" data-size={size} data-testid={testId}>
      <span className={styles.errorIcon} aria-hidden><CircleX /></span>
      <h3>{title}</h3>
      <p>
        {text}
        {code ? <> {t('fr.error.code')} <span className={styles.errorCode}>{code}</span></> : null}
      </p>
      <button type="button" className={styles.btn} onClick={onRetry} disabled={retrying}>
        <RefreshCw aria-hidden />
        {t('fr.error.retry')}
      </button>
    </div>
  );
}

/** «Hodisalar yuklanmoqda…» — aylanuvchi belgi bilan holat qatori. */
export function FraudSpinner({ children }: { children: ReactNode }) {
  return (
    <p className={styles.status} role="status">
      <span className={styles.spinner} aria-hidden />
      {children}
    </p>
  );
}
