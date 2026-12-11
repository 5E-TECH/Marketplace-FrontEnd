import { CircleCheck, CircleDot, CircleX, Clock } from 'lucide-react';
import type { useTranslation } from '../../../shared/i18n/useTranslation';
import { Badge, type BadgeTone } from '../../../shared/ui/Badge/Badge';
import type { RowState } from '../lib/withdrawalView';

type Translate = ReturnType<typeof useTranslation>['t'];

const CHIP: Record<RowState, { tone: BadgeTone; icon: typeof Clock }> = {
  requested: { tone: 'warning', icon: Clock },
  second: { tone: 'warning', icon: Clock },
  approved: { tone: 'info', icon: CircleDot },
  paying: { tone: 'info', icon: CircleDot },
  paid: { tone: 'success', icon: CircleCheck },
  rejected: { tone: 'danger', icon: CircleX },
  failed: { tone: 'danger', icon: CircleX },
};

/**
 * Pul yechish holati belgisi (moliya-yechish): So‘raldi va 2-tasdiq — soat, Tasdiqlandi — nuqta, To‘landi — belgi,
 * rad va «To‘lov o‘tmadi» — X. JShShIR jadvalidagi «Oxirgi pul yechish» ustuni ham shuni ishlatadi.
 */
export function StateChip({ state, t }: { state: RowState; t: Translate }) {
  return <Badge tone={CHIP[state].tone} icon={CHIP[state].icon}>{t(`mwd.state.${state}`)}</Badge>;
}
