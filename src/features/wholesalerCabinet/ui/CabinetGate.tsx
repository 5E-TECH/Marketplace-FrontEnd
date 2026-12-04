import { Button } from 'antd';
import { CircleX, RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAppSelector } from '../../../app/store/hooks';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { getApiRequestId } from '../../../shared/api/apiError';
import { PageLoader } from '../../../shared/ui/PageLoader/PageLoader';
import { selectAuthUser } from '../../auth/model/authSlice';
import { canProposeProducts, GATE_PATHS, PENDING_OPEN_PATHS } from '../lib/cabinetGate';
import { useCabinetGate } from '../lib/useCabinetGate';
import type { CabinetGate } from '../model/cabinetTypes';
import styles from './gate/gate.module.css';
import { GateShell } from './gate/GateShell';

/**
 * Optovik kabineti darvozasi (karkas-E 1.3): menyuli kabinet faqat faol va shartnomali optovikka ochiladi; boshqa
 * holatda karkassiz sahifaga yo'naltiriladi. Boshqa rollarga ta'sir qilmaydi. Profil yuklanmasa — kabinet ochiladi
 * (sahifalar o'z xatosini ko'rsatadi; backend baribir ruxsatni tekshiradi).
 */
export function WholesalerGate({ children }: { children: ReactNode }) {
  const wholesaler = useAppSelector(selectAuthUser)?.role === 'WHOLESALER';
  const { pathname } = useLocation();
  const { profile, gate } = useCabinetGate(wholesaler);
  if (!wholesaler) return children;
  // Faqat birinchi yuklanishda: xatodan keyin sahifa qayta so'raganda (retryOnMount) loader sahifani o'chirib,
  // so'rov yana xato bilan qaytib, sahifa yana ochilib — aylanib qolmasin.
  if (profile.isPending && profile.errorUpdateCount === 0) return <PageLoader />;
  if (gate?.kind === 'pending' && canProposeProducts(gate.profile) && PENDING_OPEN_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`))) return children;
  if (gate && gate.kind !== 'open') return <Navigate to={GATE_PATHS[gate.kind]} replace />;
  return children;
}

/** Holat so'ralmoqda yoki yuklanmadi (optovik-yopiq §3): karkassiz ustunda skelet yoki xato; profil 60 s da qayta so'raladi. */
export function GateFallback({ error, onRetry, note = 'apply' }: { error: unknown; onRetry: () => void; note?: 'apply' | 'sign' }) {
  const { t } = useTranslation();
  const requestId = error ? getApiRequestId(error) : null;
  return (
    <GateShell note={note}>
      <div className={`${styles.column} ${styles.wide}`}>
        {error ? (
          <>
            <div className={styles.heading}>
              <h1>{t('wc.gate.loadErrorTitle')}</h1>
              <p>{t('wc.gate.loadErrorText')}</p>
            </div>
            <div className={styles.errorRow} role="alert">
              <span className={styles.errorIcon} aria-hidden><CircleX size={20} /></span>
              <span className={styles.errorText}>
                <span>{t('wc.gate.serverError')}</span>
                {requestId ? <span>{t('loadError.code', { code: requestId })}</span> : null}
              </span>
              <Button className={styles.smallButton} icon={<RefreshCw size={16} aria-hidden />} onClick={onRetry}>{t('loadError.retry')}</Button>
            </div>
            <p className={styles.question}>{t('wc.gate.questions', { contact: t('wc.gate.contact') })}</p>
          </>
        ) : (
          <div className={styles.skeleton} role="status" aria-busy="true">
            <h1 className={styles.visuallyHidden}>{t('wc.gate.loading')}</h1>
            <span className={styles.skeletonCircle} />
            <span className={styles.skeletonPill} />
            <span className={styles.skeletonTitle} />
            <span className={styles.skeletonLine} />
            <span className={styles.skeletonLine} data-short />
            <span className={styles.skeletonSteps}>
              {[0, 1, 2, 3].map((index) => (
                <span key={index}><span /><span /></span>
              ))}
            </span>
          </div>
        )}
      </div>
    </GateShell>
  );
}

/**
 * Karkassiz sahifa o'z holatini tekshiradi: holat boshqa bo'lsa (masalan, admin tasdiqladi) — to'g'ri sahifaga.
 * `children` — holat mos kelganda chiziladi.
 */
export function GatePage({ kinds, note = 'apply', children }: { kinds: readonly CabinetGate['kind'][]; note?: 'apply' | 'sign'; children: (gate: CabinetGate) => ReactNode }) {
  const { profile, gate } = useCabinetGate();
  if (!gate) return <GateFallback error={profile.isError ? profile.error : null} onRetry={() => void profile.refetch()} note={note} />;
  if (!kinds.includes(gate.kind)) return <Navigate to={gate.kind === 'open' ? '/wholesaler' : GATE_PATHS[gate.kind]} replace />;
  return children(gate);
}
