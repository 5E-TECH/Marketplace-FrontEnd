import { elchiStatusText, webhookResult } from '../../../features/adminIntegrations/lib/integrationView';
import type { ElchiWebhook, IntegrationDelivery } from '../../../features/adminIntegrations/model/integrationTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { groupMoneyDigits } from '../../../shared/lib/money';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import type { T } from './parts';

/** Komponent bo'lmagan matn yordamchilari: sahifa, oyna va telefon tafsilot sahifasi birga ishlatadi. */

/** «210 000 so‘m» (bo'linmas bo'shliq bilan). */
export const money = (t: T, amount: number) => t('itg.sum', { amount: groupMoneyDigits(String(Math.round(amount))) });

export const orderPath = (orderId: string) => `/admin/orders/${encodeURIComponent(orderId)}`;

/** Hodisa nomi: «Lid keldi»; lug'atda yo'q hodisa — xom nomi. */
export const eventLabel = (t: T, event: string) => {
  const key = `itg.event.${event}` as TranslationKey;
  const text = t(key);
  return text && text !== key ? text : event;
};
export const channelLabel = (t: T, channel: string) => t(`itg.channel.${channel}` as TranslationKey);
export const deliverySubject = (row: IntegrationDelivery) => row.leadId ?? row.orderId;

export const deliveryTitle = (row: IntegrationDelivery, t: T) => t('itg.dl.detailTitle', { subject: deliverySubject(row) ? leadNumber(deliverySubject(row)) : eventLabel(t, row.event) });
export const deliverySubtitle = (row: IntegrationDelivery, t: T) => [channelLabel(t, row.channel), eventLabel(t, row.event), row.sellerName].filter(Boolean).join(' · ');

/** Elchi'dan kelgan xom holat («on the road»); bo'lmasa — normal holat matni. */
export const rawStatus = (row: ElchiWebhook) => row.rawStatus ?? elchiStatusText(row.status);

export function webhookTitle(row: ElchiWebhook, t: T): string {
  return t('itg.hook.detailTitle', { order: row.orderId ? leadNumber(row.orderId) : row.externalOrderId ?? '—' });
}

export function webhookSubtitle(row: ElchiWebhook, t: T): string {
  return `${rawStatus(row)} · ${tashkentClock(Date.parse(row.processedAt))} · ${t(`itg.result.${webhookResult(row.result)}` as TranslationKey)}`;
}
