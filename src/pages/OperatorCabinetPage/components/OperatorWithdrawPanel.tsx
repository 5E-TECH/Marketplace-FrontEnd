import { CircleX, Landmark } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { clockOf, dayTimeOf, limitLabel, money } from '../../../features/sellerFinance/lib/financeFormat';
import { amountProblem, withdrawalDeadline, withdrawalNet, withdrawalTax } from '../../../features/sellerFinance/lib/withdrawalMath';
import { operatorWithdrawBlock, operatorWithdrawState } from '../../../features/operatorMarket/lib/marketRules';
import type { OperatorEarnings, OperatorWithdrawal } from '../../../features/operatorMarket/model/operatorMarketTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDate } from '../../../shared/lib/tashkentTime';
import { MoneyInput } from '../../../shared/ui/MoneyInput/MoneyInput';
import { LockNote, NoteBox, StageBadge } from '../../AffiliateBalancePage/components/financeParts';
import bal from '../../AffiliateBalancePage/AffiliateBalancePage.module.css';

/**
 * «Pul yechish» (sotuvchi-pul-yechish bloki kabi): summa, to'lov hisobi (ariza bank rekvizitlari), hisob-kitob va
 * «So‘rov yuborish». Qoidalar sotuvchi bilan bir xil (kuniga 1 ta, kamida 50 000 so'm, ko'pi bilan yechsa bo'ladigani);
 * soliqni YaTT o'zi to'laydi — foizni server beradi. Tugma yopiq bo'lsa — sababi tugma ostida.
 */
export function OperatorWithdrawPanel({ earnings, recent, amount, onAmount, now, onSubmit }: {
  earnings: OperatorEarnings;
  recent: readonly OperatorWithdrawal[];
  amount: number | null;
  onAmount: (value: number | null) => void;
  now: number;
  onSubmit: () => void;
}) {
  const { t } = useTranslation();
  const inputId = useId();
  const helpId = useId();
  const state = operatorWithdrawState(earnings, recent, amount, now);
  const block = state.today ? 'DAILY_LIMIT' : operatorWithdrawBlock(earnings);
  const problem = amountProblem(amount, earnings);
  const som = (value: number) => t('omk.money', { amount: money(value) });
  const tax = earnings.taxPercent;

  const amountBlock = state.today ? null : (
    <div className={bal.amountField}>
      <div className={bal.amountHead}>
        <label htmlFor={inputId} className={bal.fieldLabel}>{t('sfin.withdraw.amount')}</label>
        <span className={bal.availableHint}>{t('sfin.withdraw.availableHint')} <strong data-negative={earnings.available < 0 || undefined}>{som(earnings.available)}</strong></span>
      </div>
      <MoneyInput
        id={inputId}
        size="large"
        placeholder=""
        className={bal.amountInput}
        value={amount}
        onChange={onAmount}
        disabled={!state.formOpen}
        status={state.formOpen && problem && problem !== 'EMPTY' ? 'error' : undefined}
        aria-invalid={state.formOpen && problem !== null && problem !== 'EMPTY' ? true : undefined}
        aria-describedby={helpId}
        data-testid="withdraw-amount"
        onPressEnter={() => { if (state.canSubmit) onSubmit(); }}
      />
      {state.formOpen && problem === 'BELOW_MIN' ? (
        <p id={helpId} className={bal.fieldError} role="alert" data-testid="withdraw-error"><CircleX aria-hidden /><span>{t('sfin.withdraw.errMin', { min: money(earnings.minAmount) })}</span></p>
      ) : state.formOpen && problem === 'OVER_AVAILABLE' ? (
        <div id={helpId}>
          <p className={bal.fieldError} role="alert" data-testid="withdraw-error"><CircleX aria-hidden /><span>{t('sfin.withdraw.errMax', { max: money(earnings.withdrawable) })}</span></p>
          <button type="button" className={bal.textButton} onClick={() => onAmount(earnings.withdrawable)}>{t('sfin.withdraw.fixMax', { max: money(earnings.withdrawable) })}</button>
        </div>
      ) : (
        <p id={helpId} className={bal.fieldHelp}>{t('sfin.withdraw.help', { min: money(earnings.minAmount) })}</p>
      )}
      {state.formOpen && amount === null ? (
        <button type="button" className={`${bal.textButton} ${bal.fillAll}`} onClick={() => onAmount(earnings.withdrawable)}>
          {t('sfin.withdraw.fillAll', { amount: money(earnings.withdrawable) })}
        </button>
      ) : null}
    </div>
  );

  const accountRow = (
    <div className={bal.cardField}>
      <p className={bal.fieldLabel}>{t('omk.wd.account')}</p>
      <div className={bal.cardRow} data-testid="withdraw-account">
        <Landmark aria-hidden />
        {earnings.payout ? (
          <>
            <span className={bal.cardName}>{earnings.payout.bankName}</span>
            <span className={bal.cardDigits}>···· {earnings.payout.accountLast4}</span>
          </>
        ) : <span className={bal.cardPilot}>{t('omk.wd.accountNone')}</span>}
      </div>
      <p className={bal.small}>{t('omk.wd.accountNote')}</p>
    </div>
  );

  const calc = state.formOpen ? (
    <div className={bal.calc} data-testid="withdraw-calc">
      {problem === null && amount !== null ? (
        <>
          <div className={bal.calcRow}><span>{t('sfin.calc.requested')}</span><strong>{som(amount)}</strong></div>
          <div>
            <div className={bal.calcRow}><span>{t('sfin.calc.tax', { percent: tax })}</span><strong>{tax ? `−${som(withdrawalTax(amount, tax))}` : som(0)}</strong></div>
            <p className={bal.calcNote}>{tax ? t('omk.wd.taxWithheld') : t('omk.wd.taxSelf')}</p>
          </div>
          <div className={bal.calcDivider} aria-hidden />
          <div className={bal.calcTotal}>
            <span>{t('omk.wd.net')}</span>
            <span className={bal.calcNet} data-testid="calc-net">{money(withdrawalNet(amount, tax))}<small> {t('omk.som')}</small></span>
          </div>
        </>
      ) : (
        <>
          <div className={bal.calcRow}><span>{t('sfin.calc.requested')}</span><span className={bal.dash}>—</span></div>
          <div className={bal.calcDivider} aria-hidden />
          <div className={bal.calcTotal}><span>{t('omk.wd.net')}</span><span className={bal.calcEmpty}>—</span></div>
          <p className={bal.calcNote}>{t('omk.wd.calcEmpty')}</p>
        </>
      )}
    </div>
  ) : null;

  const bigNote = state.formOpen && amount !== null && problem === null && amount > earnings.twoApprovalAbove
    ? <NoteBox tone="info">{t('sfin.withdraw.bigNote', { limit: limitLabel(earnings.twoApprovalAbove) })}</NoteBox>
    : null;

  const blockBox = ((): ReactNode => {
    if (block === 'NOT_APPROVED') return <NoteBox tone="warning" title={t('omk.wd.notApprovedTitle')}>{t('omk.wd.notApprovedText')}</NoteBox>;
    if (block === 'NEGATIVE') return <NoteBox tone="danger" role="alert" title={t('sfin.block.negativeTitle')}>{t('sfin.block.negativeTextShort')}</NoteBox>;
    if (block === 'BELOW_MIN') {
      return earnings.hold > 0
        ? <NoteBox tone="neutral" title={t('sfin.block.waitTitle')}>{t('sfin.block.waitText', { available: money(Math.max(earnings.available, 0)), hold: money(earnings.hold) })}</NoteBox>
        : <NoteBox tone="neutral" title={t('omk.wd.noneTitle')}>{t('omk.wd.noneText', { min: money(earnings.minAmount) })}</NoteBox>;
    }
    return null;
  })();

  const today = state.today;
  const todayBox = today ? (
    <div className={bal.todayBox} data-testid="today-request">
      <div className={bal.todayHead}>
        <span className={bal.fieldLabel}>{t('sfin.today.title')}</span>
        <StageBadge withdrawal={today} />
      </div>
      <span className={bal.todayAmount}>{som(today.amount)}</span>
      <span className={bal.small}>
        {t('omk.wd.todaySent', { time: tashkentDate(Date.parse(today.createdAt)) === tashkentDate(now) ? clockOf(today.createdAt) : dayTimeOf(today.createdAt), deadline: dayTimeOf(withdrawalDeadline(today)) })}
      </span>
    </div>
  ) : null;

  const lockText = block === 'DAILY_LIMIT'
    ? t('omk.wd.lockDaily')
    : block === 'NOT_APPROVED'
      ? t('omk.wd.lockNotApproved')
      : block === 'NEGATIVE'
        ? t('omk.wd.lockNegative')
        : block === 'BELOW_MIN'
          ? t('omk.wd.lockBelow', { min: money(earnings.minAmount) })
          : null;

  return (
    <section id="pul-yechish" className={`${bal.card} ${bal.withdraw}`} aria-labelledby="omk-withdraw" data-testid="withdraw-panel">
      <div className={bal.withdrawHead}>
        <h2 id="omk-withdraw" className={bal.h2}>{t('sfin.withdraw.title')}</h2>
      </div>
      {amountBlock}
      {accountRow}
      {todayBox}
      {calc}
      {bigNote}
      {blockBox}
      <div className={bal.withdrawFoot}>
        <button type="button" className={bal.btnPrimaryLg} disabled={!state.canSubmit} onClick={onSubmit} data-testid="withdraw-submit">
          {t('sfin.withdraw.submit')}
        </button>
        {lockText ? <LockNote tone="warning" testId="withdraw-lock">{lockText}</LockNote> : <p className={bal.small} data-testid="withdraw-note">{t('omk.wd.rules', { min: money(earnings.minAmount) })}</p>}
      </div>
    </section>
  );
}
