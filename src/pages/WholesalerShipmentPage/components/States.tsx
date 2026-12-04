import { ChevronLeft, CircleAlert, Lock, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import styles from '../WholesalerShipmentPage.module.css';

/** Yuklanish (holatlar 5): holat belgisi, qator va yo'l o'rnida skelet, «Yuklanmoqda…». */
export function CardSkeleton() {
  const { t } = useTranslation();
  return (
    <div className={styles.page} aria-busy data-testid="shipment-card-loading">
      <div className={styles.skeleton}>
        <div><span className={`${cabinet.skeleton} ${styles.skelPill}`} /></div>
        <span className={`${cabinet.skeleton} ${styles.skelLine}`} />
        <div className={styles.skelSteps} aria-hidden>
          <span className={cabinet.skeleton} />
          <span className={cabinet.skeleton} />
          <span className={cabinet.skeleton} />
          <span className={cabinet.skeleton} />
        </div>
        <p className={styles.loading} role="status"><span className={styles.busySpinner} aria-hidden />{t('wc.shipCard.loading')}</p>
      </div>
    </div>
  );
}

/** Boshqa optovik postavkasi yoki yo'q postavka (backend 403/404) — holatlar 5. */
export function ForbiddenCard() {
  const { t } = useTranslation();
  return (
    <section className={styles.stateCard} data-testid="shipment-forbidden">
      <div className={styles.stateBody}>
        <span className={styles.stateIcon} aria-hidden><Lock /></span>
        <p className={styles.stateLabel}>{t('wc.shipCard.state.label')}</p>
        <h2>{t('wc.shipCard.state.forbidden')}</h2>
        <p className={styles.stateText}>{t('wc.shipCard.state.forbiddenText')}</p>
        <div className={styles.stateActions}>
          <Link className={cabinet.primary} to="/wholesaler/shipments"><ChevronLeft aria-hidden />{t('wc.shipCard.state.back')}</Link>
        </div>
      </div>
    </section>
  );
}

/** Yuklanmadi (holatlar 5): qayta urinish; jonli so'rov 60 soniyada o'zi qayta uradi. */
export function ErrorCard({ onRetry, retrying }: { onRetry: () => void; retrying: boolean }) {
  const { t } = useTranslation();
  return (
    <section className={styles.stateCard} role="alert" data-testid="shipment-error">
      <div className={styles.stateBody}>
        <span className={styles.stateIcon} data-tone="danger" aria-hidden><CircleAlert /></span>
        <p className={styles.stateLabel}>{t('wc.shipCard.state.label')}</p>
        <h2>{t('wc.shipCard.state.error')}</h2>
        <p className={styles.stateText}>{t('wc.shipCard.state.errorText')}</p>
        <div className={styles.stateActions}>
          <button type="button" className={cabinet.primary} onClick={onRetry} disabled={retrying} aria-busy={retrying || undefined}>
            <RefreshCw aria-hidden />{t('wc.shipCard.state.retry')}
          </button>
          <span>{t('wc.shipCard.state.autoRetry')}</span>
        </div>
      </div>
    </section>
  );
}
