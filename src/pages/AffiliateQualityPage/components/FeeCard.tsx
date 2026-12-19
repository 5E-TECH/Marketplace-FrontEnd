import { ChevronRight, Info } from 'lucide-react';
import { Link } from 'react-router-dom';
import { feeCardState } from '../../../features/sellerQuality/lib/sellerQualityLogic';
import type { SellerFeeHold, SellerFeeHolds } from '../../../features/sellerQuality/model/sellerQualityTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import styles from '../AffiliateQualityPage.module.css';
import { CardError, CardMissing, CardSkeleton } from './CardStates';

interface FeeCardProps {
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  missing: boolean;
  data: SellerFeeHolds | undefined;
}

const leadLine = (hold: SellerFeeHold) => [`L-${hold.leadId}`, hold.streamCode].filter(Boolean).join(' · ');

/**
 * «Ushlab turilgan haq» (sotuvchi-sifat-choralar holatlari): yo'q — «0 so‘m»; ushlangan — lid, summa (yetkazilmagan —
 * «hali yozilmagan»), ushlangan vaqt va muddat; bekor qilingan yoki qo'yib yuborilgan — oxirgi qaror.
 */
export function FeeCard({ loading, error, onRetry, missing, data }: FeeCardProps) {
  const { t } = useTranslation();
  const money = (amount: number) => `${formatMoney(amount)} ${t('sq.fee.currency')}`;
  let body;
  if (error && !data) body = <CardError onRetry={onRetry} testId="sq-fee-error" />;
  else if (loading) body = <CardSkeleton widths={[40, 80, 64]} />;
  else if (missing || !data) body = <CardMissing text={t('sq.fee.missing')} testId="sq-fee-missing" />;
  else {
    const state = feeCardState(data);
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
          {state.holds.map((hold) => (
            <dl key={hold.leadId} className={styles.pairs} data-testid={`sq-fee-${hold.leadId}`}>
              <div><dt>{leadLine(hold)}</dt><dd>{hold.amount !== null ? money(hold.amount) : t('sq.fee.unwritten')}</dd></div>
              <div><dt>{t('sq.fee.heldAt')}</dt><dd>{tashkentDateTime(hold.heldAt)}</dd></div>
              <div><dt>{t('sq.fee.term')}</dt><dd>{t('sq.term.hold', { days: data.maxDays })}</dd></div>
            </dl>
          ))}
          {state.holds.some((hold) => !hold.delivered) ? <p className={styles.muted}>{t('sq.fee.notDelivered')}</p> : null}
        </div>
      );
    } else {
      const { hold } = state;
      const released = hold.status === 'RELEASED';
      body = (
        <>
          <dl className={styles.pairs} data-testid={`sq-fee-${hold.leadId}`}>
            {released
              ? <div><dt>{leadLine(hold)}</dt><dd>{t('sq.fee.released')}</dd></div>
              : <div><dt>{t('sq.fee.cancelled')}</dt><dd>{hold.amount !== null ? money(hold.amount) : leadLine(hold)}</dd></div>}
            <div><dt>{t(released ? 'sq.fee.decision' : 'sq.fee.when')}</dt><dd>{hold.decidedAt ? tashkentDateTime(hold.decidedAt) : '—'}</dd></div>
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
