import { Check, ChevronRight, FileText, MessageSquareText } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { PAYMENT_SECTIONS, settlementPath } from '../../../features/wholesalerCabinet/lib/cabinetPaths';
import { accountTail } from '../../../features/wholesalerCabinet/lib/panelStats';
import { actView, canRespond, lastDispute, openDispute, payoutOf } from '../../../features/wholesalerCabinet/lib/settlementView';
import { useActLine } from '../../../features/wholesalerCabinet/lib/useActLine';
import type { CabinetSettlement, CabinetSettlementAct } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { ActBadge } from '../../../features/wholesalerCabinet/ui/settlement/ActBadge';
import { AcceptActDialog, DisputeActDialog } from '../../../features/wholesalerCabinet/ui/settlement/ActResponseDialogs';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import styles from '../WholesalerPaymentsPage.module.css';

interface Props {
  settlement: CabinetSettlement | null;
  act: CabinetSettlementAct | null;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  account: string | null;
}

/**
 * «Akt-sverka» (optovik-tolovlar, holatlar 3): oxirgi akt, holat belgisi, summalar va javob tugmalari. Qabul va e'tiroz —
 * BE-46; akt javobi (`GET /wholesaler/settlements/:id`) yuklanguncha tugmalar chiqmaydi.
 */
export function ActCard({ settlement, act, loading, error, onRetry, account }: Props) {
  const { t } = useTranslation();
  const line = useActLine();
  const [accepting, setAccepting] = useState<CabinetSettlement | null>(null);
  const [disputing, setDisputing] = useState<CabinetSettlement | null>(null);
  const sum = (value: number) => t('wp.sum', { amount: formatMoney(value) });

  const head = (
    <div className={styles.head}>
      <div className={styles.headTitle}><h2 id="wp-act-title">{t('wp.act.title')}</h2></div>
      <div className={styles.headAside}>
        <Link to={PAYMENT_SECTIONS.acts} className={cabinet.link}>{t('wp.act.all')}<ChevronRight aria-hidden /></Link>
      </div>
    </div>
  );

  if (error || loading || !settlement) {
    return (
      <section className={`${cabinet.card} ${styles.actCard}`} aria-labelledby="wp-act-title" aria-busy={loading || undefined} data-testid="payments-act">
        {head}
        {error ? <LoadError error={error} onRetry={onRetry} variant="row" text={t('wp.acts.error')} />
          : loading ? <span className={styles.bone} data-size="line" aria-hidden />
            : <p className={styles.note}>{t('wp.act.none')}</p>}
      </section>
    );
  }

  const view = actView(settlement, act);
  const respond = canRespond(settlement, act);
  const payout = payoutOf(settlement);
  const open = act ? openDispute(act) : null;
  const answer = act ? lastDispute(act) : null;
  const full = view === 'READY' || view === 'ACCEPTED' || view === 'DISPUTED' || view === 'ANSWERED';
  const tail = accountTail(account);

  const stats: ReactNode = full ? (
    <>
      <div className={styles.actStat} data-testid="act-counted">
        <span>{t('wp.act.counted')}</span>
        <span>{sum(settlement.totalAmount)}</span>
        <span>{settlement.itemsCount ? t('wp.act.countedQty', { count: settlement.itemsCount }) : t('wp.act.countedNone')}</span>
      </div>
      {typeof settlement.pendingAmount === 'number' ? (
        <div className={styles.actStat} data-testid="act-pending">
          <span>{t('wp.act.pending')}</span>
          <span>{sum(settlement.pendingAmount)}</span>
          {typeof settlement.pendingQty === 'number' ? <span>{t('wp.act.pendingSub', { count: formatMoney(settlement.pendingQty) })}</span> : null}
        </div>
      ) : null}
      <div className={styles.actStat} data-testid="act-payout"><span>{t('wp.act.payout')}</span><span>{sum(payout)}</span></div>
    </>
  ) : view === 'NETTED' ? (
    <div className={styles.actStat} data-testid="act-payout"><span>{t('wp.act.netted')}</span><span>{sum(settlement.debtDeducted)}</span><span>{t('wp.act.debtSub')}</span></div>
  ) : (
    <div className={styles.actStat} data-testid="act-payout">
      <span>{t(view === 'PAID' ? 'wp.act.paidOut' : 'wp.act.payout')}</span>
      <span>{sum(payout)}</span>
      {view === 'EXPORTED' ? <span>{t('wp.act.frozen')}</span> : view === 'PAID' && tail ? <span>{t('wp.act.account', { last4: tail })}</span> : null}
    </div>
  );

  const text: ReactNode = (() => {
    switch (view) {
      case 'READY': return act ? <>{t('wp.act.text.READY')} <span className={styles.tbd}>{t('wp.act.text.taklif')}</span>.</> : t('wp.act.responseLoading');
      case 'DISPUTED': return t('wp.act.text.DISPUTED', { comment: open?.comment ?? '' });
      case 'ANSWERED': return t('wp.act.text.ANSWERED', { answer: answer?.answer ?? '' });
      case 'EXPORTED': return t(act?.acceptedAt ? 'wp.act.text.EXPORTEDaccepted' : 'wp.act.text.EXPORTED');
      default: return t(`wp.act.text.${view}`);
    }
  })();

  const buttons: ReactNode = (() => {
    if (view === 'READY') {
      return (
        <>
          <Link to={settlementPath(settlement.id)} className={cabinet.button}><FileText aria-hidden />{t('wp.act.open')}</Link>
          {respond ? <button type="button" className={cabinet.primary} onClick={() => setAccepting(settlement)}><Check aria-hidden />{t('wp.act.accept')}</button> : null}
        </>
      );
    }
    if (view === 'PAID') return <Link to={PAYMENT_SECTIONS.transfers} className={cabinet.link}>{t('wp.act.transfer')}<ChevronRight aria-hidden /></Link>;
    if (!respond) return null;
    return (
      <>
        <button type="button" className={cabinet.smallButton} onClick={() => setDisputing(settlement)}>
          <MessageSquareText aria-hidden />{t(view === 'ANSWERED' ? 'wp.act.disputeAgain' : 'wp.act.dispute')}
        </button>
        <button type="button" className={cabinet.smallPrimary} onClick={() => setAccepting(settlement)}><Check aria-hidden />{t('wp.act.acceptShort')}</button>
      </>
    );
  })();

  return (
    <section className={`${cabinet.card} ${styles.actCard}`} aria-labelledby="wp-act-title" data-testid="payments-act" data-view={view}>
      {head}
      <div className={styles.actRow}>
        <div className={styles.actMain}>
          <div className={styles.actName}>
            <Link to={settlementPath(settlement.id)} className={styles.actNumber}>{settlement.number}</Link>
            <ActBadge view={view} />
          </div>
          <span className={styles.sub}>{line(settlement, act, view)}</span>
        </div>
        {stats}
      </div>
      <div className={styles.actFoot}>
        <span>{text}</span>
        {buttons ? <div className={styles.actButtons}>{buttons}</div> : null}
      </div>
      <AcceptActDialog settlement={accepting} onClose={() => setAccepting(null)} />
      <DisputeActDialog settlement={disputing} onClose={() => setDisputing(null)} />
    </section>
  );
}
