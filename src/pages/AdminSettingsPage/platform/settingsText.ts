import { valueText, type SettingSpec } from '../../../features/platformSettings/lib/settingsCatalog';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { groupMoneyDigits } from '../../../shared/lib/money';

/** So'm maydoni yozilayotganda guruhlanadi («29 688»); kasr (K — 2 xonagacha) nuqtadan keyin. */
export function groupInput(text: string): string {
  const cleaned = text.replace(/[^\d.,]/g, '');
  const [whole, ...rest] = cleaned.split(/[.,]/);
  return `${groupMoneyDigits(whole.replace(/^0+(?=\d)/, ''))}${rest.length ? `.${rest.join('')}` : ''}`;
}

/** Qiymat birligi bilan («29 688 so‘m», «4%», «15 daq») — joriy tilda. */
export function useValueText() {
  const { t } = useTranslation();
  return (spec: SettingSpec, value: number | null) => valueText(spec, value, t);
}
