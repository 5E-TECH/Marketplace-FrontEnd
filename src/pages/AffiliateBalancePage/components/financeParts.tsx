import { CircleAlert, CircleCheck, CircleX, Clock, Info, Lock, TriangleAlert, Undo2, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { lookupOr } from '../../../shared/lib/lookup';
import { UNKNOWN_STATUS } from '../../../shared/ui/StatusBadge/statusConfig';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { dayTimeOf, durationText, limitLabel, money } from '../../../features/sellerFinance/lib/financeFormat';
import {
  isOverdue,
  STAGE_TONE,
  withdrawalDeadline,
  withdrawalStage,
  withdrawalSteps,
  type WithdrawalStep,
} from '../../../features/sellerFinance/lib/withdrawalMath';
import type { BalanceMovementState, Withdrawal } from '../../../features/sellerFinance/model/sellerFinanceTypes';
import styles from '../AffiliateBalancePage.module.css';

const STAGE_ICON: Record<string, LucideIcon> = { warning: Clock, info: CircleCheck, success: CircleCheck, danger: CircleX };

/** So'rov holati belgisi (komponentlar-E §1): So'raldi, Ikkinchi tasdiq, Tasdiqlandi, To'landi, Rad etildi, To'lov o'tmadi. */
export function StageBadge({ withdrawal }: { withdrawal: Pick<Withdrawal, 'status' | 'approvals' | 'requiredApprovals'> }) {
  const { t } = useTranslation();
  const stage = withdrawalStage(withdrawal);
  const tone = STAGE_TONE[stage];
  return <Badge tone={tone} icon={STAGE_ICON[tone]}>{t(`sfin.stage.${stage}`)}</Badge>;
}

const MOVEMENT_TONE: Record<BalanceMovementState, { tone: 'warning' | 'success' | 'danger' | 'neutral' | 'info'; icon: LucideIcon }> = {
  HOLD: { tone: 'warning', icon: Clock },
  AVAILABLE: { tone: 'success', icon: CircleCheck },
  REVERSED: { tone: 'danger', icon: Undo2 },
  REVIEW: { tone: 'info', icon: CircleAlert },
  CANCELLED: { tone: 'neutral', icon: CircleX },
  PAID: { tone: 'success', icon: CircleCheck },
};

/** Balans yozuvi holati belgisi (sotuvchi-balans «Holat» ustuni). */
export function MovementBadge({ state }: { state: BalanceMovementState }) {
  const { t } = useTranslation();
  const { tone, icon } = lookupOr(MOVEMENT_TONE, state, UNKNOWN_STATUS);
  return <Badge tone={tone} icon={icon}>{t(`sfin.mstate.${state}`) || t('status.unknown')}</Badge>;
}

/** Izohli quti (komponentlar-E §12): ikonka 18, sarlavha 14/700 rangda, matn 13/19. */
export function NoteBox({ tone, title, children, action, role = 'note', icon }: {
  tone: 'warning' | 'danger' | 'info' | 'neutral';
  /** `alert` — undov doirasi (24 soatdan oshgan); bo'lmasa ohangdan. */
  icon?: 'alert';
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  role?: 'note' | 'alert' | 'status';
}) {
  const Icon = icon === 'alert' ? CircleAlert : tone === 'danger' ? CircleX : tone === 'warning' ? TriangleAlert : Info;
  return (
    <div className={styles.noteBox} data-tone={tone} role={role}>
      <Icon className={styles.noteIcon} aria-hidden />
      <div className={styles.noteBody}>
        {title ? <p className={styles.noteTitle}>{title}</p> : null}
        {children ? <p className={styles.noteText}>{children}</p> : null}
        {action ? <div className={styles.noteAction}>{action}</div> : null}
      </div>
    </div>
  );
}

/** Tugma ostidagi yopiq sabab (qulf + matn): sariq — maqom va kunlik, qizil — manfiy, kulrang — qolgani. */
export function LockNote({ tone, children, testId }: { tone: 'warning' | 'danger' | 'neutral'; children: ReactNode; testId?: string }) {
  return (
    <p className={styles.lockNote} data-tone={tone} data-testid={testId}>
      <Lock aria-hidden />
      <span>{children}</span>
    </p>
  );
}

/** Summa yozuvi: «692 500 so‘m». */
export function Som({ value }: { value: number }) {
  const { t } = useTranslation();
  return <>{t('sfin.money', { amount: money(value) })}</>;
}

/**
 * So'rov bosqichlari (komponentlar-E §16): bajarildi — navy nuqta va chiziq, joriy — navy halqa (qalin sarlavha),
 * keyingisi — kulrang halqa, xato — qizil nuqta. `now` — 24 soat muddati uchun.
 */
export function WithdrawalTimeline({ withdrawal, now, twoApprovalAbove }: { withdrawal: Withdrawal; now: number; twoApprovalAbove: number }) {
  const { t } = useTranslation();
  const steps = withdrawalSteps(withdrawal);
  const deadline = withdrawalDeadline(withdrawal);
  const overdue = isOverdue(withdrawal, now);
  const limit = limitLabel(twoApprovalAbove);

  const sub = (step: WithdrawalStep): ReactNode => {
    switch (step.key) {
      case 'requested':
        return dayTimeOf(withdrawal.createdAt);
      case 'approved':
        return step.at ? t('sfin.step.byFinance', { time: dayTimeOf(step.at) }) : t('sfin.step.checking');
      case 'approval1':
        return step.at ? dayTimeOf(step.at) : t('sfin.step.checking');
      case 'approval2':
        if (step.at) return dayTimeOf(step.at);
        return overdue ? t('sfin.step.secondNotYet') : step.state === 'current' ? t('sfin.step.secondPending', { limit }) : t('sfin.step.afterApproval');
      case 'paying':
        if (withdrawal.status === 'PAYING' && withdrawal.payoutSentAt) return t('sfin.step.payingSince', { time: dayTimeOf(withdrawal.payoutSentAt) });
        if (withdrawal.status === 'APPROVED') return t('sfin.step.queued');
        if (step.state === 'done') return step.at ? dayTimeOf(step.at) : null;
        return t('sfin.step.afterApproval');
      case 'paid':
        if (withdrawal.paidAt) return t('sfin.step.paidIn', { time: dayTimeOf(withdrawal.paidAt), duration: durationText(t, Date.parse(withdrawal.createdAt), Date.parse(withdrawal.paidAt)) });
        return overdue ? t('sfin.step.deadlinePassed', { time: dayTimeOf(deadline) }) : t('sfin.step.dueBy', { time: dayTimeOf(deadline) });
      case 'rejected':
        return t('sfin.step.rejectedBy');
      case 'failed':
        return [step.at ? dayTimeOf(step.at) : null, withdrawal.failReason].filter(Boolean).join(' · ') || null;
      default:
        return null;
    }
  };

  return (
    <ol className={styles.timeline} aria-label={t('sfin.status.title')}>
      {steps.map((step, index) => {
        const text = sub(step);
        return (
          <li key={step.key} data-state={step.state} data-step={step.key}>
            <span className={styles.tlDotWrap}><span className={styles.tlDot} aria-hidden /></span>
            {index < steps.length - 1 ? <span className={styles.tlLine} data-done={step.state === 'done' || undefined} aria-hidden /> : null}
            <span className={styles.tlText}>
              <span className={styles.tlTitle}>{t(`sfin.step.${step.key}`)}</span>
              {text ? <span className={styles.tlSub}>{text}</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
