import { ChevronRight, Info } from 'lucide-react';
import { Link } from 'react-router-dom';
import { feeCardState, type MeasureView } from '../../../features/sellerQuality/lib/sellerQualityLogic';
import type { SellerHeldFee, SellerHeldFees } from '../../../features/sellerQuality/model/sellerQualityTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import styles from '../AffiliateQualityPage.module.css';
import { CardError, CardMissing, CardSkeleton } from './CardStates';

interface FeeCardProps {
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  /** Server ushlangan haqni bermaydi (404 — eski backend). */
  missing: boolean;
  /** Server `overview.heldFees` — faol ushlashlar, soni va summasi. */
  held: SellerHeldFees | undefined;
  /** Choralar tarixi (holat bilan) — oxirgi qaror (qo'yib yuborildi yoki bekor qilindi) shundan. */
  items: readonly MeasureView[];
  holdDays: number;
}

const leadLine = (hold: Pick<SellerHeldFee, 'leadId' | 'streamCode'>) => [`L-${hold.leadId}`, hold.streamCode].filter(Boolean).join(' · ');

/**
 * «Ushlab turilgan haq» (sotuvchi-sifat-choralar holatlari): yo'q — «0 so‘m»; ushlangan — lid, summa (yozilmagan —
 * «hali yozilmagan»), ushlangan vaqt va muddat, bir nechta bo'lsa — jami; qo'yib yuborilgan yoki bloklashda bekor
 * qilingan — oxirgi qaror (summasi server tomonidan berilmaydi).
 */
export function FeeCard({ loading, error, onRetry, missing, held, items, holdDays }: FeeCardProps) {
  const { t } = useTranslation();
  const money = (amount: number) => `${formatMoney(amount)} ${t('sq.fee.currency')}`;
  let body;
  if (error && !held) body = <CardError onRetry={onRetry} testId="sq-fee-error" />;
  else if (loading) body = <CardSkeleton widths={[40, 80, 64]} />;
  else if (missing || !held) body = <CardMissing text={t('sq.fee.missing')} testId="sq-fee-missing" />;
  else {
    const state = feeCardState(held, items);
    if (state.kind === 'none') {
      body = (
        <>
          <p className={styles.big} data-testid="sq-fee-total"><strong>0</strong>{' '}<span>{t('sq.fee.currency')}</span></p>
          <p className={styles.muted}>{t('sq.fee.none')}</p>
        </>
      );
    } else if (state.kind === 'held') {
      body = (
        <div className={styles.holds}>
          {state.count > 1 ? (
            <dl className={styles.pairs} data-testid="sq-fee-sum">
              <div><dt>{t('sq.fee.total', { count: state.count })}</dt><dd>{money(state.amount)}</dd></div>
            </dl>
          ) : null}
          {state.holds.map((hold) => (
            <dl key={hold.leadId} className={styles.pairs} data-testid={`sq-fee-${hold.leadId}`}>
              <div><dt>{leadLine(hold)}</dt><dd>{hold.amount !== null ? money(hold.amount) : t('sq.fee.unwritten')}</dd></div>
              <div><dt>{t('sq.fee.heldAt')}</dt><dd>{tashkentDateTime(hold.since)}</dd></div>
              <div><dt>{t('sq.fee.term')}</dt><dd>{t('sq.term.hold', { days: holdDays })}</dd></div>
            </dl>
          ))}
          {state.holds.some((hold) => hold.amount === null) ? <p className={styles.muted}>{t('sq.fee.notDelivered')}</p> : null}
        </div>
      );
    } else {
      const { measure, via } = state;
      const released = via === 'RELEASE';
      // Bloklashda bekor qilingan: oxirgi ushlangan lid (summa sotuvchiga berilmaydi).
      const lastHold = released ? null : items.filter((item) => item.action === 'HOLD_FEE' && Number(item.id) < Number(measure.id)).sort((a, b) => Number(b.id) - Number(a.id))[0];
      const lead = released ? measure : lastHold;
      body = (
        <>
          <dl className={styles.pairs} data-testid={`sq-fee-${lead?.leadId ?? 'decided'}`}>
            {released
              ? <div><dt>{lead?.leadId ? leadLine({ leadId: lead.leadId, streamCode: lead.streamCode }) : '—'}</dt><dd>{t('sq.fee.released')}</dd></div>
              : <div><dt>{t('sq.fee.cancelled')}</dt><dd>{lead?.leadId ? leadLine({ leadId: lead.leadId, streamCode: lead.streamCode }) : '—'}</dd></div>}
            <div><dt>{t(released ? 'sq.fee.decision' : 'sq.fee.when')}</dt><dd>{tashkentDateTime(measure.createdAt)}</dd></div>
          </dl>
          <p className={styles.muted}>{t(released ? 'sq.fee.releasedNote' : 'sq.fee.cancelledNote')}</p>
        </>
      );
    }
  }
  return (
    <section className={styles.card} aria-labelledby="sq-fee" data-testid="sq-fee">
      <div className={styles.cardHead}>
        <div className={styles.cardTitle}><h2 id="sq-fee">{t('sq.fee.title')}</h2></div>
        <Link className={styles.headLink} to="/affiliate/balance">{t('sq.fee.balance')}<ChevronRight aria-hidden /></Link>
      </div>
      {body}
      <p className={styles.info}><Info aria-hidden />{t('sq.fee.info')}</p>
    </section>
  );
}
