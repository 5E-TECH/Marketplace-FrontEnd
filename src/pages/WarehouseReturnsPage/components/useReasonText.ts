import type { ReturnParcel } from '../../../features/returns/model/returnTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDay } from '../../../shared/lib/tashkentTime';

/** Qaytish sababi qatori: «Mijoz olmadi — 13.01.2027» yoki «Mijoz yetkazilgandan keyin qaytardi». */
export function useReasonText() {
  const { t } = useTranslation();
  return (parcel: Pick<ReturnParcel, 'reason' | 'reasonAt'>, separator: ' — ' | ' · ') => {
    if (parcel.reason === 'CUSTOMER_RETURN') return t('rtn.reason.customer');
    return parcel.reasonAt ? `${t('rtn.reason.refused')}${separator}${tashkentDay(parcel.reasonAt)}` : t('rtn.reason.refused');
  };
}
