import { UNIT_LABEL, formatRuleValue, type FraudChange } from '../../../features/fraudSettings/lib/fraudRules';
import { useTranslation } from '../../../shared/i18n/useTranslation';

/** Qiymat matni birligi bilan: «60%», «50 lid», «10 daqiqa». */
export function useRuleText() {
  const { t } = useTranslation();
  return (change: Pick<FraudChange, 'spec'>, value: number | null) => formatRuleValue(change.spec, value, t(UNIT_LABEL[change.spec.unit]));
}
