import { isoDay, money } from '../../../features/sellerFinance/lib/financeFormat';
import { amountProblem, nextRequestDay, todaysRequest, withdrawBlock } from '../../../features/sellerFinance/lib/withdrawalMath';
import type { PayoutCardInfo, SellerBalance, Withdrawal } from '../../../features/sellerFinance/model/sellerFinanceTypes';
import type { SellerProfile } from '../../../features/sellerProfile/api/sellerProfileApi';
import { useTranslation } from '../../../shared/i18n/useTranslation';

export interface WithdrawStateInput {
  balance: SellerBalance | undefined;
  cardInfo: PayoutCardInfo | undefined;
  profile: SellerProfile | undefined;
  /** Oxirgi so'rovlar (yangisi birinchi). */
  recent: readonly Withdrawal[];
  amount: number | null;
  now: number;
}

/**
 * Yuborish mumkinmi va tugma ostidagi yozuv — panel va telefondagi varaq bir xil sababni ko'rsatadi.
 * `locked` — yopiq sabab (sariq qulf bilan, sotuvchi-pul-yechish 2-bo'lim); bo'sh va tayyor — oddiy kulrang matn.
 */
export function withdrawState(props: WithdrawStateInput) {
  const { balance, cardInfo, profile, amount, recent, now } = props;
  const locked = (note: WithdrawNote, nextDay: string | null = null) => ({ canSubmit: false, note, locked: true, nextDay });
  if (!balance) return locked('unknown');
  const block = withdrawBlock(balance);
  const missingCard = cardInfo?.enabled === true && !cardInfo.card;
  const neverSubmitted = profile?.selfEmployed.status === 'NOT_SUBMITTED';
  if (block === 'DAILY_LIMIT') {
    const today = todaysRequest(recent, now) ?? recent[0];
    return locked('daily', nextRequestDay(today ? today.createdAt : new Date(now).toISOString()));
  }
  if (!balance.selfEmployed && (missingCard || neverSubmitted)) return locked('needsAll');
  if (block === 'NOT_SELF_EMPLOYED') return locked('pinfl');
  if (block === 'NEGATIVE') return locked('negative');
  if (block === 'BELOW_MIN') return locked(missingCard ? 'needsAll' : 'below');
  if (missingCard) return locked('needsCard');
  const problem = amountProblem(amount, balance);
  if (problem === 'EMPTY') return { canSubmit: false, note: 'empty' as WithdrawNote, locked: false, nextDay: null };
  if (problem) return locked('fix');
  return { canSubmit: true, note: 'ready' as WithdrawNote, locked: false, nextDay: null };
}

export type WithdrawNote = 'unknown' | 'daily' | 'needsAll' | 'pinfl' | 'negative' | 'below' | 'needsCard' | 'empty' | 'fix' | 'ready';

/** Yozuv matni: sabab yoki keyingi qadam (sotuvchi-pul-yechish 1–2-bo'limlar). */
export function useWithdrawNoteText() {
  const { t } = useTranslation();
  return (note: WithdrawNote, balance: SellerBalance | undefined, nextDay: string | null) => {
    const min = money(balance?.minAmount ?? 50_000);
    switch (note) {
      case 'daily': return t('sfin.note.daily', { date: nextDay ? isoDay(nextDay) : '' });
      case 'needsAll': return t('sfin.note.needsAll', { min });
      case 'pinfl': return t('sfin.note.pinfl');
      case 'negative': return t('sfin.note.negative');
      case 'below': return t('sfin.note.below', { min });
      case 'needsCard': return t('sfin.note.needsCard');
      case 'unknown': return t('sfin.note.unknown');
      case 'empty': return t('sfin.note.empty');
      case 'fix': return t('sfin.note.fix');
      default: return t('sfin.note.ready');
    }
  };
}
