import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { Badge } from '../../../../shared/ui/Badge/Badge';
import { ACT_BADGE } from '../../lib/settlementView';
import type { ActView } from '../../model/paymentTypes';

/** Akt holati belgisi — kartada, ro'yxatda va akt sahifasida bir xil. */
export function ActBadge({ view }: { view: ActView }) {
  const { t } = useTranslation();
  const badge = ACT_BADGE[view];
  return <Badge tone={badge.tone} icon={badge.icon} testId="act-state">{t(`wp.act.state.${view}`)}</Badge>;
}

