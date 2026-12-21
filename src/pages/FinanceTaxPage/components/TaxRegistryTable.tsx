import { CircleAlert, Eye, EyeOff } from 'lucide-react';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import { maskPinfl } from '../../../features/financeTax/lib/taxRegistry';
import type { TaxRegistryRow, TaxRegistryTotals } from '../../../features/financeTax/model/taxTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { money, shortDay } from './taxFormat';
import styles from '../FinanceTaxPage.module.css';

export interface RevealState {
  /** Ochilgan to'liq JShShIR — ariza ID si bo'yicha. */
  shown: Readonly<Record<string, string>>;
  /** Hozir ochilayotgan ariza. */
  busy: string | null;
  toggle: (row: TaxRegistryRow) => void;
}

interface Props {
  rows: readonly TaxRegistryRow[];
  totals: TaxRegistryTotals;
  reveal: RevealState;
}

const sellerName = (row: TaxRegistryRow, t: ReturnType<typeof useTranslation>['t']) => row.fullName ?? t('tax.unknown', { id: row.affiliateId });

/**
 * JShShIR katagi: niqob «···· 4018» va ko'z tugmasi (to'liq raqam — `POST …/reveal`, audit). Ariza yo'q yoki JShShIR siz
 * (qo'lda belgilangan maqom) — «JShShIR yo'q». Ostida ogohlantirish: maqom tasdiqlanmagan yoki ariza to'lovdan keyin
 * topshirilgan (to'lov paytidagi JShShIR boshqa bo'lishi mumkin).
 */
function PinflCell({ row, reveal }: { row: TaxRegistryRow; reveal: RevealState }) {
  const { t } = useTranslation();
  const statusWarn = row.selfEmployedStatus && row.selfEmployedStatus !== 'VERIFIED'
    ? t('tax.warn.status', { status: t(`jsh.state.${row.selfEmployedStatus}` as TranslationKey) })
    : null;
  const warnings = (
    <>
      {statusWarn ? <span className={styles.warn} data-testid={`tax-status-${row.affiliateId}`}><CircleAlert aria-hidden />{statusWarn}</span> : null}
      {row.applicationAfterPayout ? (
        <span className={styles.warn} title={t('tax.warn.afterTitle')} data-testid={`tax-after-${row.affiliateId}`}><CircleAlert aria-hidden />{t('tax.warn.after')}</span>
      ) : null}
    </>
  );
  if (!row.applicationId || !row.pinflLast4) {
    return (
      <span className={styles.pinflCell}>
        <span className={styles.noPinfl} title={t('tax.pinfl.noneHint')} data-testid={`tax-pinfl-${row.affiliateId}`}>{t('tax.pinfl.none')}</span>
        {warnings}
      </span>
    );
  }
  const full = reveal.shown[row.applicationId];
  return (
    <span className={styles.pinflCell}>
      <span className={styles.pinfl}>
        <span data-testid={`tax-pinfl-${row.affiliateId}`}>{full ?? maskPinfl(row.pinflLast4)}</span>
        <button
          type="button"
          className={styles.iconButton}
          aria-label={full ? t('tax.pinfl.hide') : t('tax.pinfl.reveal')}
          title={full ? t('tax.pinfl.hide') : t('tax.pinfl.revealTitle')}
          aria-pressed={Boolean(full)}
          disabled={reveal.busy === row.applicationId}
          onClick={() => reveal.toggle(row)}
          data-testid={`tax-reveal-${row.affiliateId}`}
        >
          {full ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
        </button>
      </span>
      {warnings}
    </span>
  );
}

/**
 * Reestr jadvali (moliya jadval uslubi — moliya-cheklar, komponentlar-E §5; ustunlar hujjat-sotuvchi-reestri
 * «So‘ralgan · Soliq 1% · Kartaga»): №, sotuvchi va ID, JShShIR, to'lovlar soni va kunlari, to'langan, soliq, kartaga;
 * pastda jami qatori. Tor kontentda (planshet) № va «Kartaga» yashiriladi.
 */
export function TaxRegistryTable({ rows, totals, reveal, caption }: Props & { caption: string }) {
  const { t } = useTranslation();
  return (
    <div className={ui.tableWrap}>
      <table className={`${ui.table} ${styles.table}`} data-testid="tax-table">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col" data-wide>{t('tax.col.index')}</th>
            <th scope="col">{t('tax.col.seller')}</th>
            <th scope="col">{t('tax.col.pinfl')}</th>
            <th scope="col" data-num>{t('tax.col.payouts')}</th>
            <th scope="col" data-num>{t('tax.col.gross')}</th>
            <th scope="col" data-num>{t('tax.col.tax')}</th>
            <th scope="col" data-num data-wide>{t('tax.col.net')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={row.affiliateId} data-testid={`tax-row-${row.affiliateId}`}>
              <td data-wide className={styles.muted}>{index + 1}</td>
              <td>
                <span className={ui.cellStack}>
                  <span className={ui.cellMain}>{sellerName(row, t)}</span>
                  <span className={ui.cellSub}>{t('tax.sellerId', { id: row.affiliateId })}</span>
                </span>
              </td>
              <td><PinflCell row={row} reveal={reveal} /></td>
              <td data-num>
                <span className={styles.amount}>
                  <span data-testid={`tax-payouts-${row.affiliateId}`}>{t('tax.payouts', { count: row.payouts })}</span>
                  <span className={ui.cellSub}>
                    {shortDay(row.firstPaidAt) === shortDay(row.lastPaidAt)
                      ? shortDay(row.firstPaidAt)
                      : t('tax.paidDays', { first: shortDay(row.firstPaidAt), last: shortDay(row.lastPaidAt) })}
                  </span>
                </span>
              </td>
              <td data-num data-testid={`tax-gross-${row.affiliateId}`}>{money(row.gross)}</td>
              <td data-num><strong className={styles.tax} data-testid={`tax-tax-${row.affiliateId}`}>{money(row.tax)}</strong></td>
              <td data-num data-wide data-testid={`tax-net-${row.affiliateId}`}>{money(row.net)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr data-testid="tax-totals">
            <td data-wide />
            <th scope="row" colSpan={2}>{t('tax.totals', { count: totals.sellers })}</th>
            <td data-num data-testid="tax-total-payouts">{totals.payouts}</td>
            <td data-num data-testid="tax-total-gross">{money(totals.gross)}</td>
            <td data-num data-testid="tax-total-tax">{money(totals.tax)}</td>
            <td data-num data-wide data-testid="tax-total-net">{money(totals.net)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** Telefon: har sotuvchi — karta (ism, soliq, JShShIR, to'lovlar); pastda jami. */
export function TaxRegistryCards({ rows, totals, reveal }: Props) {
  const { t } = useTranslation();
  return (
    <>
      <ul className={styles.cards} data-testid="tax-cards">
        {rows.map((row) => (
          <li key={row.affiliateId} className={styles.cardRow} data-testid={`tax-row-${row.affiliateId}`}>
            <span className={styles.cardTop}>
              <span className={ui.cellStack}>
                <strong>{sellerName(row, t)}</strong>
                <span className={ui.cellSub}>{t('tax.sellerId', { id: row.affiliateId })}</span>
              </span>
              <strong className={styles.tax} data-testid={`tax-tax-${row.affiliateId}`}>{t('tax.sum', { amount: money(row.tax) })}</strong>
            </span>
            <PinflCell row={row} reveal={reveal} />
            <span className={styles.cardBottom}>
              {t('tax.card.line', { count: row.payouts, gross: money(row.gross), net: money(row.net) })}
            </span>
          </li>
        ))}
      </ul>
      <p className={styles.cardTotals} data-testid="tax-totals">
        <span>{t('tax.totals', { count: totals.sellers })}</span>
        <strong data-testid="tax-total-tax">{t('tax.sum', { amount: money(totals.tax) })}</strong>
      </p>
    </>
  );
}
