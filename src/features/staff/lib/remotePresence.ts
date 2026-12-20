import type { TranslationKey } from '../../../shared/i18n/translations';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { callClock } from '../../operator/lib/callRules';
import type { StaffRemoteWork } from '../model/staffTypes';

type T = (key: TranslationKey, params?: Record<string, string | number>) => string;

/** «telefonda · suhbatda 03:12 · L-1284 Aziza» — oynadagi kim qatori; kartadagi «Hozir» izohi — ismsiz. */
export function remotePresence(remote: StaffRemoteWork | null | undefined, now: number, t: T, withName = true): string | null {
  const activity = remote?.activity;
  if (!activity) return null;
  const parts = [t(activity.device === 'TABLET' ? 'arw.now.tablet' : 'arw.now.phone')];
  if (activity.call) {
    const from = Date.parse(activity.call.answeredAt ?? activity.call.requestedAt);
    parts.push(t(activity.call.answeredAt ? 'arw.now.talk' : 'arw.now.ringing', { time: callClock(Math.max(0, Math.floor((now - from) / 1000))) }));
  } else if (activity.lead) {
    parts.push(t('arw.now.booked'));
  }
  // Kartadagi «Hozir» qatorida — faqat lid raqami (admin-operator-ruxsat), oynada — ism bilan.
  if (activity.lead) parts.push(withName ? `${leadNumber(activity.lead.id)} ${activity.lead.customerName}`.trim() : leadNumber(activity.lead.id));
  return parts.join(' · ');
}
