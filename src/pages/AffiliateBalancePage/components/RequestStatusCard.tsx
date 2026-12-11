import { App } from 'antd';
import { ChevronRight, CircleX, Clock, Download } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { usePhoneActionBar } from '../../../shared/ui/PageActionBar/usePhoneActionBar';
import { httpStatus } from '../../../features/wholesalerCabinet/lib/httpStatus';
import { downloadWithdrawalReceipt } from '../../../features/sellerFinance/api/sellerFinanceApi';
import { durationText, limitLabel, money } from '../../../features/sellerFinance/lib/financeFormat';
import {
  isOverdue,
  isSelfEmployedReason,
  withdrawalCardLabel,
  withdrawalDeadline,
  withdrawalStage,
} from '../../../features/sellerFinance/lib/withdrawalMath';
import type { Withdrawal } from '../../../features/sellerFinance/model/sellerFinanceTypes';
import styles from '../AffiliateBalancePage.module.css';
import { NoteBox, StageBadge, WithdrawalTimeline } from './financeParts';

/** Rad etilgan, o'tmagan va kechikkan so'rov qutisi — kartada va tafsilot oynasida bir xil. */
export function WithdrawalReason({ withdrawal, now, inlineAction = true }: { withdrawal: Withdrawal; now: number; inlineAction?: boolean }) {
  const { t } = useTranslation();
  if (withdrawal.status === 'REJECTED') {
    const selfEmployed = isSelfEmployedReason(withdrawal.rejectReason);
    return (
      <NoteBox
        tone="danger"
        title={withdrawal.rejectReason ? t('sfin.reason.rejected', { reason: withdrawal.rejectReason }) : t('sfin.stage.REJECTED')}
        action={selfEmployed && inlineAction ? <Link to="/profile/self-employed" className={styles.inlineLink}>{t('sfin.reason.enterPinfl')}<ChevronRight aria-hidden /></Link> : undefined}
      >
        {selfEmployed ? `${t('sfin.reason.selfEmployed')} ${t('sfin.reason.kept')}` : t('sfin.reason.kept')}
      </NoteBox>
    );
  }
  if (withdrawal.status === 'FAILED') {
    return (
      <NoteBox
        tone="warning"
        title={t('sfin.reason.failedTitle', { amount: money(withdrawal.amount) })}
        action={inlineAction ? <Link to="/profile" className={styles.inlineLink}>{t('sfin.reason.checkCard')}<ChevronRight aria-hidden /></Link> : undefined}
      >
        {t('sfin.reason.failedText')}
      </NoteBox>
    );
  }
  if (isOverdue(withdrawal, now)) {
    const delay = durationText(t, withdrawalDeadline(withdrawal), now);
    return <NoteBox tone="danger" icon="alert" title={t('sfin.reason.overdueTitle', { delay })}>{t('sfin.reason.overdueText')}</NoteBox>;
  }
  return null;
}

/** «So‘ralgan / Kartaga» qutisi: summa, kartaga tushadigan, soliq va karta. */
export function WithdrawalSummary({ withdrawal, taxPercent }: { withdrawal: Withdrawal; taxPercent: number }) {
  const { t } = useTranslation();
  const card = withdrawalCardLabel(withdrawal);
  return (
    <div className={styles.summaryBox}>
      <div className={styles.summaryCol}>
        <span className={styles.summaryLabel}>{t('sfin.summary.requested')}</span>
        <span className={styles.summaryValue}>{t('sfin.money', { amount: money(withdrawal.amount) })}</span>
      </div>
      <div className={styles.summaryCol}>
        <span className={styles.summaryLabel}>{t('sfin.summary.toCard')}</span>
        <span className={styles.summaryValue}>{t('sfin.money', { amount: money(withdrawal.netAmount) })}</span>
      </div>
      <p className={styles.summaryNote}>
        {[t('sfin.summary.tax', { percent: taxPercent, tax: money(withdrawal.taxAmount) }), card].filter(Boolean).join(' · ')}
      </p>
    </div>
  );
}

/** Kvitansiya (taklif §5): kartada — havola, tafsilot oynasida — asosiy tugma; 404 — «hali tayyor emas». */
export function ReceiptButton({ withdrawal, variant = 'link' }: { withdrawal: Withdrawal; variant?: 'link' | 'primary' }) {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const [busy, setBusy] = useState(false);
  const download = () => {
    setBusy(true);
    downloadWithdrawalReceipt(withdrawal.id)
      .catch((error: unknown) => {
        void message.error(httpStatus(error) === 404 ? t('sfin.receiptMissing') : t('sfin.receiptError'));
      })
      .finally(() => setBusy(false));
  };
  return (
    <button type="button" className={variant === 'primary' ? styles.btnPrimary : styles.linkButton} onClick={download} disabled={busy} aria-busy={busy || undefined}>
      {variant === 'primary' ? <Download aria-hidden /> : null}
      {t('sfin.receipt')}
      {variant === 'link' ? <Download aria-hidden /> : null}
    </button>
  );
}

const GUIDE_STEPS = ['requested', 'approved', 'paying', 'paid'] as const;

/**
 * «So‘rov holati» (sotuvchi-balans): so'rov bo'lmasa — qanday o'tishi (4 bosqich) va «Boshqacha bo‘lishi mumkin»;
 * bo'lsa — oxirgi so'rov: belgi, summa, bosqichlar vaqti bilan, sabab qutisi.
 */
export function RequestStatusCard({ latest, loading, cardLabel, now, taxPercent, twoApprovalAbove, onShowAll }: {
  latest: Withdrawal | null;
  loading: boolean;
  cardLabel: string | null;
  now: number;
  taxPercent: number;
  twoApprovalAbove: number;
  onShowAll: () => void;
}) {
  const { t } = useTranslation();
  const phone = usePhoneActionBar();
  const limit = limitLabel(twoApprovalAbove);
  // Belgi yonidagi izoh: «1 / 2 tasdiq», «kartaga o‘tkazilmoqda» (sotuvchi-yechish-tarixi 3-bo'lim).
  const chipSub = !latest ? null
    : withdrawalStage(latest) === 'SECOND_APPROVAL' ? t('sfin.sub.approvals', { done: latest.approvals.length, total: latest.requiredApprovals })
      : latest.status === 'PAYING' ? t('sfin.sub.paying') : null;

  return (
    <section className={`${styles.card} ${styles.statusCard}`} aria-labelledby="sfin-status" data-testid="request-status">
      <div className={styles.statusHead}>
        <div className={styles.cardHead}>
          <h2 id="sfin-status" className={styles.h2}>{t('sfin.status.title')}</h2>
          <span className={styles.lead}>{loading ? t('sfin.loading') : latest ? t('sfin.status.leadLast') : t('sfin.status.leadNone')}</span>
        </div>
        {latest ? (
          <div className={styles.statusChips}>
            <StageBadge withdrawal={latest} />
            {chipSub ? <span className={styles.statusSub}>{chipSub}</span> : null}
          </div>
        ) : null}
      </div>

      {latest ? (
        <>
          <WithdrawalSummary withdrawal={latest} taxPercent={taxPercent} />
          <WithdrawalTimeline withdrawal={latest} now={now} twoApprovalAbove={twoApprovalAbove} />
          <WithdrawalReason withdrawal={latest} now={now} />
          <div className={styles.statusFoot}>
            {latest.status === 'PAID' ? <ReceiptButton withdrawal={latest} /> : isInFlight(latest) ? <p className={styles.small}>{t('sfin.status.notify')}</p> : null}
            <button type="button" className={styles.linkButton} onClick={onShowAll}>
              {t('sfin.status.all')}
              <ChevronRight aria-hidden />
            </button>
          </div>
        </>
      ) : (
        <>
          <div className={styles.guide}>
            <p className={styles.guideTitle}>{t('sfin.guide.title')}</p>
            <ol className={styles.timeline} aria-label={t('sfin.guide.title')}>
              {GUIDE_STEPS.map((key, index) => (
                <li key={key} data-state="todo">
                  <span className={styles.tlDotWrap}><span className={styles.tlDot} aria-hidden /></span>
                  {index < GUIDE_STEPS.length - 1 ? <span className={styles.tlLine} aria-hidden /> : null}
                  <span className={styles.tlText}>
                    <span className={styles.tlTitle}>{t(`sfin.step.${key}`)}</span>
                    <span className={styles.tlSub}>
                      {key === 'paid'
                        ? cardLabel ? t('sfin.guide.paidSubCard', { card: cardLabel }) : t('sfin.guide.paidSub')
                        : t(`sfin.guide.${key}Sub`)}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
          <div className={styles.otherBox} data-phone={phone || undefined}>
            <p className={styles.otherTitle}>{t('sfin.guide.otherTitle')}</p>
            <ul>
              <li><Badge tone="warning" icon={Clock}>{t('sfin.stage.SECOND_APPROVAL')}</Badge><span>{t('sfin.guide.second', { limit })}</span></li>
              <li><Badge tone="danger" icon={CircleX}>{t('sfin.stage.REJECTED')}</Badge><span>{t('sfin.guide.rejected')}</span></li>
              <li><Badge tone="danger" icon={CircleX}>{t('sfin.stage.FAILED')}</Badge><span>{t('sfin.guide.failed')}</span></li>
            </ul>
          </div>
        </>
      )}
    </section>
  );
}

const isInFlight = (withdrawal: Withdrawal) => ['REQUESTED', 'APPROVED', 'PAYING'].includes(withdrawal.status);
