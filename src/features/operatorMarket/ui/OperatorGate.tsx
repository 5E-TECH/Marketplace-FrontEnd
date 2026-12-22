import { Button } from 'antd';
import { CircleX, RefreshCw, ServerOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAppSelector } from '../../../app/store/hooks';
import { getApiRequestId } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { PageLoader } from '../../../shared/ui/PageLoader/PageLoader';
import { selectAuthUser } from '../../auth/model/authSlice';
import { httpStatus } from '../../wholesalerCabinet/lib/httpStatus';
import styles from '../../wholesalerCabinet/ui/gate/gate.module.css';
import { useIndependentOperatorQuery } from '../api/operatorMarketQueries';
import { isIndependentOperator, OPERATOR_GATE_PATH, operatorGate } from '../lib/marketRules';
import { OperatorGateShell } from './OperatorGateShell';

/**
 * YaTT operator darvozasi (FE-57, «Tasdiqsiz operator ish joyiga kira olmaydi»): menyuli ish joyi faqat tasdiqlangan
 * va amaldagi shartnomani qabul qilgan YaTT operatorga ochiladi; boshqa holatda — karkassiz «Arizam» sahifasi.
 * Holat noma'lum (so'rov yiqildi yoki server bermaydi) bo'lsa ham ish joyi ochilmaydi. Shtatdagi operator va boshqa
 * rollarga ta'sir qilmaydi — ular uchun so'rov ham yuborilmaydi.
 */
export function OperatorGate({ children }: { children: ReactNode }) {
  const independent = isIndependentOperator(useAppSelector(selectAuthUser));
  const me = useIndependentOperatorQuery(independent);
  if (!independent) return children;
  if (me.isPending && me.errorUpdateCount === 0) return <PageLoader />;
  if (!me.data || operatorGate(me.data) !== 'open') return <Navigate to={OPERATOR_GATE_PATH} replace />;
  return children;
}

/**
 * Holat so'ralmoqda yoki yuklanmadi: karkassiz ustunda skelet yoki xato. Server arizalarni hali bermasa (404) —
 * halol izoh, soxta holat ko'rsatilmaydi.
 */
export function OperatorGateFallback({ error, onRetry, retrying }: { error: unknown; onRetry: () => void; retrying?: boolean }) {
  const { t } = useTranslation();
  const requestId = error ? getApiRequestId(error) : null;
  const missing = httpStatus(error) === 404;
  return (
    <OperatorGateShell>
      <div className={`${styles.column} ${styles.wide}`}>
        {error ? (
          <>
            <div className={styles.heading}>
              <h1>{missing ? t('omk.gate.missingTitle') : t('omk.gate.loadErrorTitle')}</h1>
              <p>{missing ? t('omk.gate.missingText') : t('omk.gate.loadErrorText')}</p>
            </div>
            <div className={styles.errorRow} role={missing ? 'status' : 'alert'} data-testid={missing ? 'operator-gate-missing' : 'operator-gate-error'}>
              <span className={styles.errorIcon} aria-hidden>{missing ? <ServerOff size={20} /> : <CircleX size={20} />}</span>
              <span className={styles.errorText}>
                <span>{missing ? t('omk.gate.missingNote') : t('omk.gate.serverError')}</span>
                {requestId ? <span>{t('loadError.code', { code: requestId })}</span> : null}
              </span>
              <Button className={styles.smallButton} icon={<RefreshCw size={16} aria-hidden />} loading={retrying} onClick={onRetry}>{t('loadError.retry')}</Button>
            </div>
            <p className={styles.question}>{t('omk.gate.questions')}</p>
          </>
        ) : (
          <div className={styles.skeleton} role="status" aria-busy="true">
            <h1 className={styles.visuallyHidden}>{t('omk.gate.loading')}</h1>
            <span className={styles.skeletonCircle} />
            <span className={styles.skeletonPill} />
            <span className={styles.skeletonTitle} />
            <span className={styles.skeletonLine} />
            <span className={styles.skeletonLine} data-short />
          </div>
        )}
      </div>
    </OperatorGateShell>
  );
}
