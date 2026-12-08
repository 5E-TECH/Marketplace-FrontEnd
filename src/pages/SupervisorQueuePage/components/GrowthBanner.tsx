import { ClockAlert, Headset, TrendingUp } from 'lucide-react';
import { Link } from 'react-router-dom';
import { operatorCounts } from '../../../features/supervisor/lib/queueView';
import type { QueueOperator } from '../../../features/supervisor/model/supervisorTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { GROWTH_MIN_LEADS, GROWTH_WINDOW_MINUTES } from '../model/liveChanges';
import { minutesSince } from '../model/queueFormat';
import styles from '../SupervisorQueuePage.module.css';

interface GrowthBannerProps {
  growth: { from: number; at: number };
  size: number;
  operators: readonly QueueOperator[];
  redTotal: number | null;
  now: number;
  onOpenRedList: () => void;
}

/**
 * «Navbat o‘smoqda: 14:37 da 14 ta, hozir 23 ta lid» (nazoratchi-navbat.holatlar): navbat oxirgi 15 daqiqada
 * 5 tadan ko'proq oshgan va bo'sh operator yo'q. Chegara — taklif (TZ'da yo'q, savol 66).
 */
export function GrowthBanner({ growth, size, operators, redTotal, now, onOpenRedList }: GrowthBannerProps) {
  const { t } = useTranslation();
  const counts = operatorCounts(operators);
  const breaks = operators
    .filter((item) => item.state === 'BREAK')
    .map((item) => (item.since ? t('nq.grow.breakItem', { name: item.name, minutes: minutesSince(Date.parse(item.since), now) }) : item.name));
  const parts = [
    counts.online ? t('nq.grow.busy', { online: counts.online }) : t('nq.grow.noneOnline'),
    breaks.length ? t('nq.grow.breaks', { list: breaks.join(', ') }) : null,
    redTotal ? t('nq.grow.red', { count: redTotal }) : null,
  ].filter(Boolean);

  return (
    <div className={styles.growth} role="alert" data-testid="queue-growth">
      <TrendingUp aria-hidden />
      <div className={styles.growthText}>
        <p className={styles.growthTitle}>{t('nq.grow.title', { time: tashkentClock(growth.at), from: growth.from, to: size })}</p>
        <p className={styles.growthBody}>{parts.join(' ')}</p>
        <p className={styles.growthLimit}>{t('nq.grow.limit', { minutes: GROWTH_WINDOW_MINUTES, count: GROWTH_MIN_LEADS })}</p>
      </div>
      <div className={styles.growthActions}>
        <Link to="/supervisor/operators" className={styles.secondarySmall}><Headset aria-hidden />{t('nq.grow.operators')}</Link>
        <button type="button" className={styles.secondarySmall} aria-haspopup="dialog" onClick={onOpenRedList}><ClockAlert aria-hidden />{t('nq.grow.redList')}</button>
      </div>
    </div>
  );
}
