import { CalendarClock, CircleCheck, CircleMinus, CircleStop, Play, TriangleAlert } from 'lucide-react';
import type { DeliveryTestArmKey, DeliveryTestState, DeliveryTestVerdict } from '../../../../features/deliveryTests/model/deliveryTestTypes';
import type { TranslationKey } from '../../../../shared/i18n/translations';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { Badge, type BadgeTone } from '../../../../shared/ui/Badge/Badge';
import ab from './DeliveryTests.module.css';

const STATE_TONE: Record<DeliveryTestState, BadgeTone> = { SCHEDULED: 'info', RUNNING: 'success', FINISHED: 'neutral', STOPPED: 'muted' };
const STATE_ICON = { SCHEDULED: CalendarClock, RUNNING: Play, FINISHED: CircleMinus, STOPPED: CircleStop } as const;

/** Sinov holati: «Rejalashtirilgan», «Ishlayapti», «Tugagan», «To‘xtatilgan» — so'z va rang. */
export function StateBadge({ state }: { state: DeliveryTestState }) {
  const { t } = useTranslation();
  return <Badge tone={STATE_TONE[state]} icon={STATE_ICON[state]} testId="ab-state">{t(`dlt.state.${state}` as TranslationKey)}</Badge>;
}

/** Farq hukmi: «Ishonchli» (p < 0,05) yoki «Yetarli emas». */
export function VerdictBadge({ verdict }: { verdict: DeliveryTestVerdict }) {
  const { t } = useTranslation();
  return verdict === 'SIGNIFICANT'
    ? <Badge tone="success" icon={CircleCheck} testId="ab-verdict-badge">{t('dlt.verdict.SIGNIFICANT')}</Badge>
    : <Badge tone="warning" icon={TriangleAlert} testId="ab-verdict-badge">{t('dlt.verdict.INSUFFICIENT')}</Badge>;
}

/** Guruh belgisi: to'q «A», och ko'k «B». */
export function ArmMark({ arm }: { arm: DeliveryTestArmKey }) {
  return <span className={ab.arm} data-arm={arm}>{arm}</span>;
}
