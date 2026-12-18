import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { lookupOr } from '../../../../shared/lib/lookup';
import { Badge } from '../../../../shared/ui/Badge/Badge';
import { UNKNOWN_STATUS } from '../../../../shared/ui/StatusBadge/statusConfig';
import { MONEY_BADGE } from '../../lib/moneyView';
import type { MoneyState } from '../../model/paymentTypes';

/** Pul harakati holati — jadvalda, telefon ro'yxatida va yozuv oynasida bir xil. */
export function MoneyStateBadge({ state }: { state: MoneyState }) {
  const { t } = useTranslation();
  const view = lookupOr(MONEY_BADGE, state, UNKNOWN_STATUS);
  return <Badge tone={view.tone} icon={view.icon}>{t(`wp.mov.state.${state}`) || t('status.unknown')}</Badge>;
}
