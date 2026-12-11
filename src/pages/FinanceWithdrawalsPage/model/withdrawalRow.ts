import {
  cardLabel,
  isOverdue,
  money,
  payDeadline,
  rowState,
} from '../../../features/financeWithdrawals/lib/withdrawalView';
import { dayClock, duration, firstSentence } from '../../../features/financeWithdrawals/lib/withdrawalText';
import type { Withdrawal } from '../../../features/financeWithdrawals/model/withdrawalTypes';
import type { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDate } from '../../../shared/lib/tashkentTime';
import type { WithdrawalEnv } from './useWithdrawalEnv';

type Translate = ReturnType<typeof useTranslation>['t'];

/** Bugungi vaqt — faqat soat («11:05»), boshqa kun — «13.01, 18:40». */
export function shortTime(value: string, now: number): string {
  const time = Date.parse(value);
  return tashkentDate(time) === tashkentDate(now) ? tashkentClock(time) : dayClock(time);
}

/**
 * Holat izohi (ro'yxat qatori): «birinchi tasdiq kerak», «1/2 · Akmal S., 10:05», «Gulnora S., 11:05 · reestrda»,
 * «13.01, 18:40», rad sababining birinchi gapi; muddati o'tgan ochiq so'rov — qizil «24 soatdan oshdi · 15 daqiqa».
 */
export function rowSub(item: Withdrawal, env: WithdrawalEnv, t: Translate): { text: string; danger: boolean } {
  if (isOverdue(item, env.now)) return { text: t('mwd.sub.overdue', { late: duration(env.now - payDeadline(item), t) }), danger: true };
  const last = item.approvals[item.approvals.length - 1];
  switch (rowState(item)) {
    case 'requested': {
      const seller = env.seller(item);
      return seller && seller !== 'VERIFIED'
        ? { text: t('mwd.sub.noSelfEmployed'), danger: false }
        : { text: t('mwd.sub.first'), danger: false };
    }
    case 'second':
      return { text: t('mwd.sub.second', { name: env.staff(String(last.approvedBy), last.approvedByName), time: shortTime(last.approvedAt, env.now) }), danger: false };
    case 'approved':
      if (item.autoPayout) return { text: t('mwd.sub.auto'), danger: false };
      return last
        ? { text: t('mwd.sub.approved', { name: env.staff(String(last.approvedBy), last.approvedByName), time: shortTime(last.approvedAt, env.now) }), danger: false }
        : { text: '', danger: false };
    case 'paying':
      return { text: t('mwd.sub.paying'), danger: false };
    case 'paid':
      return { text: item.paidAt ? dayClock(item.paidAt) : '', danger: false };
    case 'rejected':
      return { text: firstSentence(item.rejectReason), danger: false };
    default:
      return {
        text: item.payoutMode === 'CARD' ? t('mwd.sub.failedProvider', { amount: money(item.amount) }) : t('mwd.sub.failed', { amount: money(item.amount) }),
        danger: false,
      };
  }
}

/** «Uzcard ···· 1459» yoki «—». */
export const cardText = (item: Withdrawal) => cardLabel(item) ?? '—';
