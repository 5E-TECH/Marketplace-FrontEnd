import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { Badge } from '../../../../shared/ui/Badge/Badge';
import { MONEY_BADGE } from '../../lib/moneyView';
import type { MoneyState } from '../../model/paymentTypes';

/** Pul harakati holati — jadvalda, telefon ro'yxatida va yozuv oynasida bir xil. */
export function MoneyStateBadge({ state }: { state: MoneyState }) {
  const { t } = useTranslation();
  return <Badge tone={MONEY_BADGE[state].tone} icon={MONEY_BADGE[state].icon}>{t(`wp.mov.state.${state}`)}</Badge>;
}
