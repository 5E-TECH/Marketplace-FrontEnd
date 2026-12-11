import { getApiErrorMessage, getApiErrorStatus } from '../../../shared/api/apiError';
import type { useTranslation } from '../../../shared/i18n/useTranslation';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { formatMoneyNbsp } from '../../../shared/ui/MoneyText/formatMoney';
import type { JournalEvent, JournalRow } from '../model/integrationTypes';

type T = ReturnType<typeof useTranslation>['t'];

/** Hodisa nomi: «Lid keldi», «Tasdiqlandi», …, «Sinov»; CAPI — «Lead», «Purchase» (Meta nomlari). */
export function eventLabelKey(event: JournalEvent): TranslationKey {
  return `pb.event.${event}` as TranslationKey;
}

/** «185 000 so‘m» — raqam va so‘m orasida bo'linmas bo'shliq. */
export function moneyText(t: T, amount: number): string {
  return `${formatMoneyNbsp(amount)}\u00a0${t('pb.som')}`;
}

/** «Purchase · 292 000 so‘m», «Lid keldi», «Sinov». */
export function eventText(t: T, row: Pick<JournalRow, 'event' | 'value'>): string {
  const label = t(eventLabelKey(row.event));
  return row.event === 'PURCHASE' && row.value !== null ? `${label} · ${moneyText(t, row.value)}` : label;
}

/** Oyna sarlavhasi ostidagi qator: «Postback · k7m2qa · hodisa 13.01.2027, 16:30». */
export function deliverySubtitle(t: T, row: JournalRow): string {
  return t('pb.detail.subtitle', { kind: t(row.kind === 'capi' ? 'pb.kind.capi' : 'pb.kind.postback'), code: row.streamCode || '—', at: tashkentDateTime(row.createdAt) });
}

/** Sinov endpointi hali yo'q (taklif §1): 404 / 405 / 501 — tushunarli izoh, texnik matn emas. */
export function testErrorText(t: T, error: unknown): string {
  const status = getApiErrorStatus(error);
  return status === 404 || status === 405 || status === 501 ? t('pb.test.unavailable') : getApiErrorMessage(error);
}
