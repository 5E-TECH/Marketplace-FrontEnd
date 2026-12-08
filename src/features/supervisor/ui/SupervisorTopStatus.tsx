import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDate, tashkentDay } from '../../../shared/lib/tashkentTime';
import { useNow } from '../../../shared/lib/useNow';
import { useQueueSize } from '../api/supervisorQueries';
import styles from './SupervisorTopStatus.module.css';

/**
 * Nazoratchi yuqori qatori (karkas-E: nazoratchi sahifalari «Navbatda: 14 ta lid» · vaqt). Planshetda — faqat navbat
 * soni, soat desktopda.
 */
export function SupervisorTopStatus({ clock = true }: { clock?: boolean }) {
  const { t } = useTranslation();
  const size = useQueueSize();
  const now = useNow();
  const weekday = new Date(`${tashkentDate(now)}T00:00:00Z`).getUTCDay();
  return (
    <div className={styles.status}>
      <span className={styles.item} data-testid="supervisor-queue-size">
        {t('nz.queueTop')} <strong>{size === null ? '—' : t('nz.queueCount', { count: size })}</strong>
      </span>
      {clock ? (
        <time className={styles.item} dateTime={new Date(now).toISOString()} title={`${tashkentDay(now)}, ${t(`sellerHome.weekday${weekday}` as TranslationKey)}`}>
          <strong>{tashkentClock(now)}</strong> {t('operator.clock')}
        </time>
      ) : null}
    </div>
  );
}
