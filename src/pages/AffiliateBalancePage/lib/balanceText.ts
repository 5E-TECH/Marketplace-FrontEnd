import { clockOf, dayTimeOf, durationText, money } from '../../../features/sellerFinance/lib/financeFormat';
import { cardLabel, isOverdue, withdrawalDeadline, withdrawalStage } from '../../../features/sellerFinance/lib/withdrawalMath';
import type { BalanceMovement, Withdrawal } from '../../../features/sellerFinance/model/sellerFinanceTypes';
import type { useTranslation } from '../../../shared/i18n/useTranslation';

/** Ro'yxat va oynalardagi izoh matnlari (sotuvchi-balans, sotuvchi-yechish-tarixi) — komponentlardan alohida. */
type Translate = ReturnType<typeof useTranslation>['t'];

/** Belgi ostidagi izoh: «moliya tekshirmoqda», «1 / 2 tasdiq · 10:05», «kartaga o‘tkazilmoqda»; kechiksa — qizil. */
export function stageSub(withdrawal: Withdrawal, now: number, t: Translate): { text: string; tone?: 'danger' } | null {
  if (isOverdue(withdrawal, now)) return { text: t('sfin.stage.overdue'), tone: 'danger' };
  const stage = withdrawalStage(withdrawal);
  switch (stage) {
    case 'REQUESTED':
      return { text: t('sfin.sub.checking') };
    case 'SECOND_APPROVAL':
      return { text: `${t('sfin.sub.approvals', { done: withdrawal.approvals.length, total: withdrawal.requiredApprovals })} · ${clockOf(withdrawal.approvals[0].approvedAt)}` };
    case 'APPROVED': {
      const last = withdrawal.approvals.at(-1);
      return { text: last ? t('sfin.sub.queued', { time: clockOf(last.approvedAt) }) : t('sfin.step.queued') };
    }
    case 'PAYING':
      return { text: t('sfin.sub.paying') };
    case 'REJECTED':
      return withdrawal.rejectReason ? { text: withdrawal.rejectReason } : null;
    case 'FAILED':
      return { text: t('sfin.sub.failed') };
    default:
      return null;
  }
}

/** «Muddat» ustuni (sotuvchi-yechish-tarixi 2-bo'lim): 24 soat chegarasi, kechikish yoki qancha vaqtda to'langani. */
export function deadlineOf(withdrawal: Withdrawal, now: number, t: Translate): { main: string; sub: string; late?: boolean } | null {
  if (withdrawal.status === 'PAID' && withdrawal.paidAt) {
    return { main: dayTimeOf(withdrawal.paidAt), sub: t('sfin.deadline.paidIn', { duration: durationText(t, Date.parse(withdrawal.createdAt), Date.parse(withdrawal.paidAt)) }) };
  }
  if (withdrawal.status === 'REJECTED' || withdrawal.status === 'FAILED' || withdrawal.status === 'PAID') return null;
  const deadline = withdrawalDeadline(withdrawal);
  if (isOverdue(withdrawal, now)) {
    return { main: t('sfin.deadline.ended', { time: dayTimeOf(deadline) }), sub: t('sfin.deadline.late', { delay: durationText(t, deadline, now) }), late: true };
  }
  return { main: t('sfin.deadline.until', { time: dayTimeOf(deadline) }), sub: t('sfin.deadline.within') };
}

/** Yozuv nomi: «L-1183 · haq», teskari yozuvda — L-raqam, yechishda — «Pul yechish». */
export function movementTitle(item: BalanceMovement, t: Translate): string {
  if (item.kind === 'WITHDRAWAL') return t('sfin.entry.withdrawal');
  if (item.kind === 'REVERSAL') return item.leadId ?? '—';
  if (item.kind === 'FEE_CANCELLED') return t('sfin.entry.cancelled', { lead: item.leadId ?? '—' });
  return t('sfin.entry.fee', { lead: item.leadId ?? '—' });
}

/** Yozuv ostidagi izoh: mahsulot (yoki «yetkazildi»), teskari yozuv sababi, yechishda karta va soliq. */
export function movementSub(item: BalanceMovement, t: Translate): string {
  if (item.kind === 'WITHDRAWAL') {
    const card = item.cardMask ? cardLabel({ mask: item.cardMask, system: null }) : null;
    return [card, t('sfin.entry.withdrawalSub', { tax: money(item.taxAmount ?? 0), net: money(item.netAmount ?? 0) })].filter(Boolean).join(' · ');
  }
  if (item.kind === 'REVERSAL') return t('sfin.entry.reversalSub');
  if (item.kind === 'FEE_CANCELLED') return item.reason ?? t('sfin.mstate.CANCELLED');
  return item.productName ?? t('sfin.entry.delivered');
}
