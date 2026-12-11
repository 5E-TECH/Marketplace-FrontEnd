import { ArrowRight, Banknote, CreditCard, Send, Wallet } from 'lucide-react';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { dayTimeOf, limitLabel, money } from '../../../features/sellerFinance/lib/financeFormat';
import { cardLabel, PAYOUT_DEADLINE_MS, withdrawalNet, withdrawalTax } from '../../../features/sellerFinance/lib/withdrawalMath';
import type { PayoutCard, SellerBalance } from '../../../features/sellerFinance/model/sellerFinanceTypes';
import styles from '../AffiliateBalancePage.module.css';
import { NoteBox } from './financeParts';

/**
 * Tasdiq oynasi (sotuvchi-pul-yechish 3-bo'lim, komponentlar-E §10): summa, qaysi kartaga, soliq va kartaga tushadigani,
 * 24 soat muddati. Yuborilayotganda ikkala tugma o'chiq — takror bosib bo'lmaydi (BE-23 TC3).
 */
export function WithdrawConfirmDialog({ open, amount, balance, card, now, saving, onCancel, onConfirm }: {
  open: boolean;
  amount: number;
  balance: SellerBalance;
  card: PayoutCard | null;
  now: number;
  saving: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  const tax = withdrawalTax(amount, balance.taxPercent);
  const net = withdrawalNet(amount, balance.taxPercent);
  return (
    <Dialog
      open={open}
      title={t('sfin.confirm.title')}
      description={t('sfin.confirm.lead')}
      icon={<Banknote size={20} />}
      tone="success"
      locked={saving}
      onClose={onCancel}
      testId="withdraw-confirm"
      footer={(
        <>
          <DialogCancel onClick={onCancel} disabled={saving}>{t('sfin.confirm.cancel')}</DialogCancel>
          <DialogPrimary onClick={onConfirm} saving={saving} savingLabel={t('sfin.confirm.sending')} icon={<Send size={18} aria-hidden />} shortcut={false}>
            {t('sfin.withdraw.submit')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={styles.confirmBody}>
        <div className={styles.confirmBox}>
          <div className={styles.confirmTop}>
            <span className={styles.summaryLabel}>{t('sfin.confirm.requested')}</span>
            <span className={styles.confirmAmount} data-testid="confirm-amount">{money(amount)}<small> {t('sfin.som')}</small></span>
            <span className={styles.confirmFlow}>
              <span><Wallet aria-hidden />{t('sfin.confirm.from')}</span>
              <ArrowRight aria-hidden className={styles.confirmArrow} />
              <span><CreditCard aria-hidden />{card ? cardLabel(card) : t('sfin.confirm.manual')}</span>
            </span>
          </div>
          <div className={styles.confirmRows}>
            <div className={styles.calcRow}><span>{t('sfin.confirm.tax', { percent: balance.taxPercent })}</span><strong data-testid="confirm-tax">{'−'}{t('sfin.money', { amount: money(tax) })}</strong></div>
            <div className={styles.calcRow}><span>{t('sfin.confirm.net')}</span><strong className={styles.confirmNet} data-testid="confirm-net">{t('sfin.money', { amount: money(net) })}</strong></div>
          </div>
        </div>
        {amount > balance.twoApprovalAbove ? <NoteBox tone="info">{t('sfin.confirm.big', { limit: limitLabel(balance.twoApprovalAbove) })}</NoteBox> : null}
        <p className={styles.confirmDeadline}>{t('sfin.confirm.deadline', { deadline: dayTimeOf(now + PAYOUT_DEADLINE_MS) })}</p>
      </div>
    </Dialog>
  );
}
