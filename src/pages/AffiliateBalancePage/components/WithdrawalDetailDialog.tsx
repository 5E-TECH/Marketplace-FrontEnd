import { ArrowRight, CircleCheck, CircleX, Clock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { dayTimeOf, money } from '../../../features/sellerFinance/lib/financeFormat';
import { isOverdue, isSelfEmployedReason, STAGE_TONE, withdrawalCardLabel, withdrawalStage } from '../../../features/sellerFinance/lib/withdrawalMath';
import type { Withdrawal } from '../../../features/sellerFinance/model/sellerFinanceTypes';
import styles from '../AffiliateBalancePage.module.css';
import { stageSub } from '../lib/balanceText';
import { StageBadge, WithdrawalTimeline } from './financeParts';
import { ReceiptButton, WithdrawalReason } from './RequestStatusCard';

/**
 * So'rov tafsiloti (sotuvchi-yechish-tarixi 4-bo'lim): 480 oyna, telefonda pastdan varaq. Summa, soliq, kartaga;
 * bosqichlar; sabab qutisi. Amal: to'langan — kvitansiya, maqom sababli rad — «JShShIR kiritish», o'tmagan — «Kartani tekshirish».
 */
export function WithdrawalDetailDialog({ withdrawal, now, taxPercent, twoApprovalAbove, onClose }: {
  withdrawal: Withdrawal;
  now: number;
  taxPercent: number;
  twoApprovalAbove: number;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const overdue = isOverdue(withdrawal, now);
  const stage = withdrawalStage(withdrawal);
  const tone = overdue ? 'warning' : STAGE_TONE[stage] === 'info' ? 'action' : STAGE_TONE[stage];
  const Icon = tone === 'success' ? CircleCheck : tone === 'danger' ? CircleX : Clock;
  const card = withdrawalCardLabel(withdrawal);
  const sub = stageSub(withdrawal, now, t);
  const go = (path: string) => {
    onClose();
    void navigate(path);
  };

  let action = null;
  if (withdrawal.status === 'PAID') action = <ReceiptButton withdrawal={withdrawal} variant="primary" />;
  else if (withdrawal.status === 'REJECTED' && isSelfEmployedReason(withdrawal.rejectReason)) {
    action = <DialogPrimary onClick={() => go('/profile/self-employed')} shortcut={false}>{t('sfin.reason.enterPinfl')}<ArrowRight size={18} aria-hidden /></DialogPrimary>;
  } else if (withdrawal.status === 'FAILED') {
    action = <DialogPrimary onClick={() => go('/profile')} shortcut={false}>{t('sfin.reason.checkCard')}<ArrowRight size={18} aria-hidden /></DialogPrimary>;
  }

  return (
    <Dialog
      open
      title={t('sfin.detail.withdrawalTitle', { amount: money(withdrawal.amount), stage: overdue ? t('sfin.stage.overdue') : t(`sfin.stage.${stage}`) })}
      description={[t('sfin.detail.withdrawalSub', { time: dayTimeOf(withdrawal.createdAt) }), card].filter(Boolean).join(' · ')}
      icon={<Icon />}
      tone={tone}
      onClose={onClose}
      testId="withdrawal-detail"
      footer={action ? (
        <>
          <DialogCancel onClick={onClose}>{t('sfin.close')}</DialogCancel>
          {action}
        </>
      ) : <DialogPrimary onClick={onClose} shortcut={false}>{t('sfin.close')}</DialogPrimary>}
    >
      <div className={styles.detailBody}>
        <div className={styles.statusChips} data-inline>
          <StageBadge withdrawal={withdrawal} />
          {stage === 'SECOND_APPROVAL' ? <span className={styles.statusSub}>{t('sfin.sub.approvals', { done: withdrawal.approvals.length, total: withdrawal.requiredApprovals })}</span>
            : withdrawal.status === 'PAYING' && sub ? <span className={styles.statusSub}>{sub.text}</span> : null}
        </div>
        <dl className={styles.detailSums}>
          <div><dt>{t('sfin.summary.requested')}</dt><dd>{t('sfin.money', { amount: money(withdrawal.amount) })}</dd></div>
          <div><dt>{t('sfin.col.tax', { percent: taxPercent })}</dt><dd>{'−'}{t('sfin.money', { amount: money(withdrawal.taxAmount) })}</dd></div>
          <div data-total><dt>{t('sfin.col.net')}</dt><dd>{t('sfin.money', { amount: money(withdrawal.netAmount) })}</dd></div>
        </dl>
        <WithdrawalTimeline withdrawal={withdrawal} now={now} twoApprovalAbove={twoApprovalAbove} />
        <WithdrawalReason withdrawal={withdrawal} now={now} inlineAction={false} />
      </div>
    </Dialog>
  );
}
