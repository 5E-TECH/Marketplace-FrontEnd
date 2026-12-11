import { ChevronRight, CircleAlert, CircleCheck, CircleX, CreditCard, Plus, TriangleAlert } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { MoneyInput } from '../../../shared/ui/MoneyInput/MoneyInput';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { clockOf, dayOf, dayTimeOf, limitLabel, money } from '../../../features/sellerFinance/lib/financeFormat';
import {
  amountProblem,
  cardLast4,
  cardSystemName,
  isSelfEmployedReason,
  todaysRequest,
  withdrawalDeadline,
  withdrawalNet,
  withdrawalTax,
  withdrawBlock,
} from '../../../features/sellerFinance/lib/withdrawalMath';
import type { PayoutCardInfo, SellerBalance, Withdrawal } from '../../../features/sellerFinance/model/sellerFinanceTypes';
import type { SellerProfile } from '../../../features/sellerProfile/api/sellerProfileApi';
import { selfEmployedStatusKey } from '../../../features/sellerProfile/lib/selfEmployedStatus';
import { tashkentDate } from '../../../shared/lib/tashkentTime';
import styles from '../AffiliateBalancePage.module.css';
import { useWithdrawNoteText, withdrawState } from '../lib/withdrawState';
import { LockNote, NoteBox, StageBadge } from './financeParts';

export interface WithdrawPanelProps {
  balance: SellerBalance | undefined;
  balanceFailed: boolean;
  cardInfo: PayoutCardInfo | undefined;
  profile: SellerProfile | undefined;
  /** Oxirgi so'rovlar (yangisi birinchi) — bugungi so'rov va JShShIR sababli rad etilgani uchun. */
  recent: readonly Withdrawal[];
  amount: number | null;
  onAmount: (value: number | null) => void;
  now: number;
  onSubmit: () => void;
  onAddCard: () => void;
  onTrack: () => void;
  /** `sheet` — telefondagi varaq: sarlavha va tugmalar oynada. */
  variant?: 'section' | 'sheet';
}

/**
 * «Pul yechish» bloki (sotuvchi-pul-yechish): summa, karta, soliq hisobi va «So‘rov yuborish». Tugma yopiq bo'lsa —
 * sababi blok ichida, tugma ostida (FE-07 TC1, TC3, TC4). Qoidalar UI da ham, serverda ham tekshiriladi.
 */
export function WithdrawPanel(props: WithdrawPanelProps) {
  const { balance, balanceFailed, cardInfo, profile, recent, amount, onAmount, now, onSubmit, onAddCard, onTrack, variant = 'section' } = props;
  const { t } = useTranslation();
  const noteText = useWithdrawNoteText();
  const inputId = useId();
  const helpId = useId();
  const state = withdrawState(props);
  const block = balance ? withdrawBlock(balance) : null;
  const pilot = cardInfo?.enabled === false;
  // Pilotda pulni moliya qo'lda o'tkazadi (`payoutMode: MANUAL`) — karta bo'lsa ham so'rovga bog'lanmaydi.
  const card = pilot ? null : cardInfo?.card ?? null;
  const sheet = variant === 'sheet';
  const som = (value: number) => t('sfin.money', { amount: money(value) });
  const problem = balance ? amountProblem(amount, balance) : null;
  const formOpen = state.note === 'empty' || state.note === 'fix' || state.note === 'ready';
  const taxPercent = balance?.taxPercent ?? 1;

  const chip = !balance ? null : balance.selfEmployed
    ? <Badge tone="success" icon={CircleCheck}>{t('sfin.withdraw.pinflOk')}</Badge>
    : profile?.selfEmployed.status === 'NOT_SUBMITTED' ? null : <Badge tone="warning" icon={TriangleAlert}>{t('sfin.withdraw.pinflNo')}</Badge>;

  const today = state.note === 'daily' ? todaysRequest(recent, now) ?? recent[0] ?? null : null;
  const rejectedForPinfl = state.note === 'pinfl' ? recent.find((item) => item.status === 'REJECTED' && isSelfEmployedReason(item.rejectReason)) : undefined;

  const amountBlock = state.note === 'daily' ? null : (
    <div className={styles.amountField}>
      <div className={styles.amountHead}>
        <label htmlFor={inputId} className={styles.fieldLabel}>{t('sfin.withdraw.amount')}</label>
        <span className={styles.availableHint}>{t('sfin.withdraw.availableHint')} <strong data-negative={(balance && balance.available < 0) || undefined}>{balance ? som(balance.available) : '—'}</strong></span>
      </div>
      <MoneyInput
        id={inputId}
        size="large"
        placeholder=""
        className={styles.amountInput}
        value={amount}
        onChange={onAmount}
        disabled={!formOpen}
        status={formOpen && problem && problem !== 'EMPTY' ? 'error' : undefined}
        aria-invalid={formOpen && problem !== null && problem !== 'EMPTY' ? true : undefined}
        aria-describedby={helpId}
        data-testid="withdraw-amount"
        onPressEnter={() => { if (state.canSubmit) onSubmit(); }}
      />
      {formOpen && balance && problem === 'BELOW_MIN' ? (
        <p id={helpId} className={styles.fieldError} role="alert"><CircleX aria-hidden /><span>{t('sfin.withdraw.errMin', { min: money(balance.minAmount) })}</span></p>
      ) : formOpen && balance && problem === 'OVER_AVAILABLE' ? (
        <div id={helpId}>
          <p className={styles.fieldError} role="alert"><CircleX aria-hidden /><span>{t('sfin.withdraw.errMax', { max: money(balance.withdrawable) })}</span></p>
          <button type="button" className={styles.textButton} onClick={() => onAmount(balance.withdrawable)}>{t('sfin.withdraw.fixMax', { max: money(balance.withdrawable) })}</button>
        </div>
      ) : (
        <p id={helpId} className={styles.fieldHelp}>{t('sfin.withdraw.help', { min: money(balance?.minAmount ?? 50_000) })}</p>
      )}
      {formOpen && balance && amount === null ? (
        <button type="button" className={`${styles.textButton} ${styles.fillAll}`} onClick={() => onAmount(balance.withdrawable)}>
          {t('sfin.withdraw.fillAll', { amount: money(balance.withdrawable) })}
        </button>
      ) : null}
    </div>
  );

  const cardRow = (
    <div className={styles.cardField}>
      <p className={styles.fieldLabel}>{t('sfin.withdraw.card')}</p>
      {card ? (
        <div className={styles.cardRow} data-testid="withdraw-card">
          <CreditCard aria-hidden />
          <span className={styles.cardName}>{cardSystemName(card) ?? '—'}</span>
          <span className={styles.cardDigits}>···· {cardLast4(card.mask)}</span>
          <Link to="/profile" className={styles.cardLink}>{t('sfin.withdraw.changeInProfile')}</Link>
        </div>
      ) : pilot ? (
        <div className={styles.cardRow} data-pilot>
          <CreditCard aria-hidden />
          <span className={styles.cardPilot}>{t('sfin.withdraw.pilot')}</span>
        </div>
      ) : (
        <div className={styles.cardEmpty}>
          <CreditCard aria-hidden />
          <span className={styles.cardEmptyText}>
            <strong>{t('sfin.withdraw.noCard')}</strong>
            <span>{t('sfin.withdraw.noCardSub')}</span>
          </span>
          <button type="button" className={styles.btnOutline} onClick={onAddCard}><Plus aria-hidden />{t('sfin.withdraw.addCard')}</button>
        </div>
      )}
    </div>
  );

  const calc = formOpen && balance ? (
    <div className={styles.calc} data-testid="withdraw-calc">
      {problem === null && amount !== null ? (
        <>
          <div className={styles.calcRow}><span>{t('sfin.calc.requested')}</span><strong data-testid="calc-amount">{som(amount)}</strong></div>
          <div>
            <div className={styles.calcRow}><span>{t('sfin.calc.tax', { percent: taxPercent })}</span><strong data-testid="calc-tax">{'−'}{som(withdrawalTax(amount, taxPercent))}</strong></div>
            <p className={styles.calcNote}>{t('sfin.calc.taxNote')}</p>
          </div>
          <div className={styles.calcDivider} aria-hidden />
          <div className={styles.calcTotal}>
            <span>{t('sfin.calc.net')}</span>
            <span className={styles.calcNet} data-testid="calc-net">{money(withdrawalNet(amount, taxPercent))}<small> {t('sfin.som')}</small></span>
          </div>
          <p className={styles.calcFormula}>{t('sfin.calc.formula', { amount: money(amount), percent: taxPercent, net: money(withdrawalNet(amount, taxPercent)) })}</p>
        </>
      ) : (
        <>
          <div className={styles.calcRow}><span>{t('sfin.calc.requested')}</span><span className={styles.dash}>—</span></div>
          <div className={styles.calcRow}><span>{t('sfin.calc.tax', { percent: taxPercent })}</span><span className={styles.dash}>—</span></div>
          <div className={styles.calcDivider} aria-hidden />
          <div className={styles.calcTotal}><span>{t('sfin.calc.net')}</span><span className={styles.calcEmpty}>—</span></div>
          <p className={styles.calcNote}>{t('sfin.calc.empty')}</p>
        </>
      )}
    </div>
  ) : null;

  const bigNote = formOpen && balance && amount !== null && problem === null && amount > balance.twoApprovalAbove
    ? <NoteBox tone="info">{t('sfin.withdraw.bigNote', { limit: limitLabel(balance.twoApprovalAbove) })}</NoteBox>
    : null;

  const blockBox = ((): ReactNode => {
    if (!balance) return null;
    if (state.note === 'needsAll' || state.note === 'needsCard') return <Readiness profile={profile} balance={balance} cardInfo={cardInfo} onAddCard={onAddCard} />;
    if (state.note === 'pinfl') {
      return (
        <>
          <NoteBox tone="warning" title={t('sfin.block.pinflTitle')} action={<Link to="/profile/self-employed" className={styles.inlineLink}>{t('sfin.reason.enterPinfl')}<ChevronRight aria-hidden /></Link>}>
            {t('sfin.block.pinflText')}
          </NoteBox>
          {rejectedForPinfl ? <p className={styles.small}>{t('sfin.block.pinflRejected', { date: dayOf(rejectedForPinfl.createdAt), amount: money(rejectedForPinfl.amount) })}</p> : null}
        </>
      );
    }
    if (state.note === 'negative') {
      const after = balance.available + balance.hold;
      return (
        <NoteBox tone="danger" role="alert" title={t('sfin.block.negativeTitle')}>
          {balance.hold > 0 ? t('sfin.block.negativeText', { hold: money(balance.hold), after: money(after) }) : t('sfin.block.negativeTextShort')}
        </NoteBox>
      );
    }
    if (state.note === 'below' && block === 'BELOW_MIN') {
      return balance.hold > 0
        ? <NoteBox tone="neutral" title={t('sfin.block.waitTitle')}>{t('sfin.block.waitText', { available: money(Math.max(balance.available, 0)), hold: money(balance.hold) })}</NoteBox>
        : <NoteBox tone="neutral" title={t('sfin.block.noneTitle')}>{t('sfin.block.noneText')}</NoteBox>;
    }
    return null;
  })();

  const todayBox = today ? (
    <div className={styles.todayBox} data-testid="today-request">
      <div className={styles.todayHead}>
        <span className={styles.fieldLabel}>{t('sfin.today.title')}</span>
        <StageBadge withdrawal={today} />
      </div>
      <span className={styles.todayAmount}>{som(today.amount)}</span>
      <span className={styles.todayNet}>
        <strong>{t('sfin.today.net', { net: money(today.netAmount) })}</strong> · {t('sfin.today.tax', { percent: taxPercent, tax: money(today.taxAmount) })}
      </span>
      <span className={styles.small}>
        {t('sfin.today.sent', { time: tashkentDate(Date.parse(today.createdAt)) === tashkentDate(now) ? clockOf(today.createdAt) : dayTimeOf(today.createdAt), deadline: dayTimeOf(withdrawalDeadline(today)) })}
      </span>
      <div><button type="button" className={styles.inlineLink} onClick={onTrack}>{t('sfin.today.track')}<ChevronRight aria-hidden /></button></div>
    </div>
  ) : null;

  const balanceUnknownBox = !balance && balanceFailed ? <NoteBox tone="danger" role="alert" title={t('sfin.loadErrorTitle')}>{t('sfin.loadErrorText')}</NoteBox> : null;

  const footer = (
    <div className={styles.withdrawFoot}>
      {sheet ? null : (
        <button type="button" className={styles.btnPrimaryLg} disabled={!state.canSubmit} onClick={onSubmit} data-testid="withdraw-submit">
          {t('sfin.withdraw.submit')}
        </button>
      )}
      {state.locked ? (
        <LockNote tone="warning" testId="withdraw-lock">{noteText(state.note, balance, state.nextDay)}</LockNote>
      ) : (
        <p className={styles.small} data-testid="withdraw-note">{noteText(state.note, balance, state.nextDay)}</p>
      )}
    </div>
  );

  const body = (
    <>
      {sheet && chip ? <div>{chip}</div> : null}
      {balanceUnknownBox}
      {amountBlock}
      {cardRow}
      {todayBox}
      {today && balance ? <p className={styles.small}>{t('sfin.today.rules', { min: money(balance.minAmount), percent: taxPercent })}</p> : null}
      {calc}
      {bigNote}
      {blockBox}
      {footer}
    </>
  );

  if (sheet) return <div className={styles.withdrawSheet} data-testid="withdraw-panel">{body}</div>;

  return (
    <section id="pul-yechish" className={`${styles.card} ${styles.withdraw}`} aria-labelledby="sfin-withdraw" data-testid="withdraw-panel">
      <div className={styles.withdrawHead}>
        <h2 id="sfin-withdraw" className={styles.h2}>{t('sfin.withdraw.title')}</h2>
        {chip}
      </div>
      {body}
    </section>
  );
}

/** «Pulga tayyorlik n / 4» (sotuvchi-pul-yechish 2-bo'lim, Madina X.): telefon, oferta, JShShIR, to'lov kartasi. */
function Readiness({ profile, balance, cardInfo, onAddCard }: { profile: SellerProfile | undefined; balance: SellerBalance; cardInfo: PayoutCardInfo | undefined; onAddCard: () => void }) {
  const { t } = useTranslation();
  const offer = profile?.agreements.find((item) => item.type === 'affiliate-offer' && item.current);
  const status = profile?.selfEmployed.status;
  const card = cardInfo?.card ?? null;
  const pilot = cardInfo?.enabled === false;
  const items: { key: string; title: string; sub: string; done: boolean; action?: ReactNode }[] = [
    { key: 'phone', title: t('sfin.ready.phone'), sub: t('sfin.ready.phoneOk'), done: true },
    { key: 'offer', title: t('sfin.ready.offer'), sub: offer ? t('sfin.ready.offerOk') : t('sfin.ready.offerNo'), done: Boolean(offer) },
    {
      key: 'pinfl',
      title: t('sfin.ready.pinfl'),
      sub: status ? t(selfEmployedStatusKey(status)).toLocaleLowerCase('uz') : '—',
      done: balance.selfEmployed,
      action: balance.selfEmployed ? undefined : <Link to="/profile/self-employed" className={styles.readyAction}>{t('sfin.ready.pinflAction')}</Link>,
    },
    {
      key: 'card',
      title: t('sfin.ready.card'),
      sub: card ? `${cardSystemName(card) ?? ''} ···· ${cardLast4(card.mask)}`.trim() : pilot ? t('sfin.ready.cardPilot') : t('sfin.ready.cardNo'),
      done: Boolean(card) || pilot,
      action: card || pilot ? undefined : <button type="button" className={styles.readyAction} onClick={onAddCard}>{t('sfin.ready.cardAction')}</button>,
    },
  ];
  const done = items.filter((item) => item.done).length;
  return (
    <div className={styles.readiness}>
      <p className={styles.readyHead}><span>{t('sfin.ready.title')}</span><span className={styles.readyCount}>{done} / {items.length}</span></p>
      <ul className={styles.readyList} aria-label={t('sfin.ready.title')}>
        {items.map((item) => (
          <li key={item.key} data-done={item.done || undefined}>
            {item.done ? <CircleCheck className={styles.readyIcon} aria-hidden /> : <CircleAlert className={styles.readyIcon} aria-hidden />}
            <span className={styles.readyText}>
              <span className={styles.readyTitle}>{item.title}</span>
              <span className={styles.readySub}>{item.sub}</span>
            </span>
            {item.action}
          </li>
        ))}
      </ul>
    </div>
  );
}
