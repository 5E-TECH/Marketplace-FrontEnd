import { Ban, CircleAlert, CircleCheck, CircleX, Clock } from 'lucide-react';
import type { SelfEmployedApplication } from '../../../features/selfEmployedReview/model/selfEmployedTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { initials } from '../../../shared/lib/initials';
import { Badge } from '../../../shared/ui/Badge/Badge';
import styles from '../AdminSelfEmployedPage.module.css';
import { isLate } from '../model/reviewEnv';

export function ReviewAvatar({ name, large = false }: { name: string; large?: boolean }) {
  return <span className={styles.avatar} data-size={large ? 'large' : undefined} aria-hidden>{initials(name)}</span>;
}

/** Holat belgisi: Kutilmoqda (soat), Muddati o‘tgan (qizil), Tasdiqlandi, Rad etildi, Bekor qilingan. */
export function ReviewChip({ item, now }: { item: SelfEmployedApplication; now: number }) {
  const { t } = useTranslation();
  if (isLate(item, now)) return <Badge tone="danger" icon={CircleAlert}>{t('jsh.state.overdue')}</Badge>;
  switch (item.status) {
    case 'PENDING':
      return <Badge tone="warning" icon={Clock}>{t('jsh.state.PENDING')}</Badge>;
    case 'VERIFIED':
      return <Badge tone="success" icon={CircleCheck}>{t('jsh.state.VERIFIED')}</Badge>;
    case 'REJECTED':
      return <Badge tone="danger" icon={CircleX}>{t('jsh.state.REJECTED')}</Badge>;
    default:
      return <Badge tone="muted" icon={Ban}>{t(`jsh.state.${item.status}`)}</Badge>;
  }
}
