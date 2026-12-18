import type { RowNote } from '../../../features/affiliateLeads/lib/leadView';
import type { SellerLead } from '../../../features/affiliateLeads/model/sellerLeadsTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import type { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { formatMoneyNbsp } from '../../../shared/ui/MoneyText/formatMoney';

type Translate = ReturnType<typeof useTranslation>['t'];

/** «185 000 so‘m» — raqam va so‘m bo'linmaydi. */
export const som = (t: Translate, amount: number) => `${formatMoneyNbsp(amount)}\u00a0${t('sl.som')}`;

/** Izoh matni (holat ostidagi kulrang qator). */
export function noteText(t: Translate, note: RowNote | null): string | null {
  if (!note) return null;
  switch (note.key) {
    case 'nextCall':
      return t('sl.note.nextCall', { time: note.time });
    case 'attempts':
      return t('sl.note.attempts', { count: note.count });
    case 'justNow':
      return t('sl.note.justNow', { time: note.time });
    case 'moment':
      return note.kind === 'today' ? t('sl.note.today', { time: note.time }) : t('sl.note.date', { date: note.date, time: note.time });
    default:
      return t(`sl.note.${note.key}` as TranslationKey);
  }
}

/** Lid raqami: tekshiruvdagi arizada ko'rsatilmaydi («—»). */
export const leadLabel = (lead: SellerLead) => (lead.underReview ? '—' : leadNumber(lead.id));
