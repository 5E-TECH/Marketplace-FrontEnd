import type { DeliveryMode } from '../../../features/adminProducts/model/adminProductTypes';
import { MODE_LABEL } from '../../../features/platformSettings/lib/settingsCatalog';
import { useTranslation } from '../../../shared/i18n/useTranslation';

/** Yetkazish rejimi nomi («Alohida», «Qisman», «Bepul») — «Yetkazish ko‘rinishi» va «Narx darajalari» uchun umumiy. */
export function useModeText() {
  const { t } = useTranslation();
  return (mode: DeliveryMode) => t(MODE_LABEL[mode]);
}
