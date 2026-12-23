import { CalendarClock, CircleCheck, CircleSlash, CircleX, Loader2 } from 'lucide-react';
import type { CampaignStatus } from '../../../features/repeatPurchase/model/repeatPurchaseTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import b from '../../AdminBroadcastsPage/AdminBroadcastsPage.module.css';
import styles from '../AdminRepeatCampaignsPage.module.css';

const ICON: Record<CampaignStatus, typeof CircleCheck> = {
  SCHEDULED: CalendarClock,
  SENDING: Loader2,
  SENT: CircleCheck,
  CANCELLED: CircleSlash,
  FAILED: CircleX,
};

export function StatusChip({ status }: { status: CampaignStatus }) {
  const { t } = useTranslation();
  const Icon = ICON[status];
  return (
    <span className={styles.status} data-status={status} data-testid="repeat-campaign-status">
      <Icon aria-hidden className={status === 'SENDING' ? b.spin : undefined} />{t(`rp.status.${status}`)}
    </span>
  );
}
