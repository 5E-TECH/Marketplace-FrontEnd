import { useId } from 'react';
import { RETRY_MINUTES } from '../../../features/affiliateIntegrations/lib/integrations';
import type { DeliveryView } from '../../../features/affiliateIntegrations/model/integrationTypes';
import { DeliveryBadge } from '../../../features/affiliateIntegrations/ui/DeliveryBadge';
import ui from '../../../features/affiliateIntegrations/ui/integrationUi.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import styles from '../AffiliateDeliveryLogPage.module.css';

const VIEWS: readonly DeliveryView[] = ['PENDING', 'SENT', 'FAILED', 'SKIPPED'];

/**
 * «Holatlar» va «Qayta urinish» (sotuvchi-yuborish-jurnali): to'rt holat izohi va 1 → 5 urinish chizig'i (+1/+2/+4/+8 daq);
 * telefonda chiziq o'rniga ustun ro'yxat (sotuvchi-yuborish-jurnali.mobil).
 */
export function StatusLegend() {
  const { t } = useTranslation();
  const id = useId();
  return (
    <section className={`${ui.card} ${styles.legend}`} aria-labelledby={`${id}-h`}>
      <div className={styles.legendPart}>
        <div className={ui.cardTitle}>
          <h2 id={`${id}-h`}>{t('pb.legend.title')}</h2>
          <p>{t('pb.legend.text')}</p>
        </div>
        <div className={styles.legendGrid}>
          {VIEWS.map((view) => (
            <div key={view}>
              <DeliveryBadge view={view} />
              <p>{t(`pb.legend.${view}`)}</p>
            </div>
          ))}
        </div>
      </div>
      <div className={styles.legendPart} data-retry>
        <div className={ui.cardTitle}>
          <h3>{t('pb.legend.retryTitle')}</h3>
          <p>{t('pb.legend.retryText')}</p>
        </div>
        <div>
          <ol className={styles.timeline} aria-label={t('pb.legend.retryOrder')}>
            {[1, 2, 3, 4, 5].map((n) => (
              <TimelineStep key={n} n={n} gap={RETRY_MINUTES[n - 1]} />
            ))}
            <li aria-hidden className={styles.timelineTail}><span /></li>
            <li className={styles.timelineEnd}><DeliveryBadge view="FAILED" /></li>
          </ol>
          {/* Telefonda (dizayn .mobil): urinishlar ustun bo'lib, o'ngda oldingisidan keyingi vaqt. */}
          <ol className={styles.retryList} aria-label={t('pb.legend.retryOrder')}>
            {[1, 2, 3, 4, 5].map((n) => (
              <li key={n}>
                <span className={styles.retryDot} aria-hidden>{n}</span>
                <span className={styles.retryName}>{t('pb.legend.attempt', { n })}</span>
                {n > 1 ? <span className={styles.retryGap}>{t('pb.legend.plus', { n: RETRY_MINUTES[n - 2] })}</span> : null}
              </li>
            ))}
            <li><DeliveryBadge view="FAILED" /></li>
          </ol>
          <p className={styles.timelineNote} data-wide>{t('pb.legend.retryNote')}</p>
          <p className={styles.timelineNote} data-phone>{t('pb.legend.retryNotePhone')}</p>
        </div>
      </div>
    </section>
  );
}

function TimelineStep({ n, gap }: { n: number; gap: number | undefined }) {
  const { t } = useTranslation();
  return (
    <>
      <li className={styles.timelineDot}><span aria-label={t('pb.legend.attempt', { n })}>{n}</span></li>
      {gap ? (
        <li aria-hidden className={styles.timelineGap}>
          <span>{t('pb.legend.plus', { n: gap })}</span>
          <span />
        </li>
      ) : null}
    </>
  );
}
