import { ChevronRight } from 'lucide-react';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import { shortOperatorName } from '../../../features/financeBonus/lib/bonusRules';
import type { OperatorBonusRow } from '../../../features/financeBonus/model/bonusTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { minusMoney, money } from './bonusFormat';
import styles from '../FinanceOperatorBonusesPage.module.css';

type Totals = Omit<OperatorBonusRow, 'operatorId' | 'operatorName'>;

interface Props {
  items: readonly OperatorBonusRow[];
  totals: Totals;
  onOpen: (row: OperatorBonusRow) => void;
}

const rate = (value: number | null) => (value === null ? '—' : `${value}%`);

/**
 * Jadval (hujjat-operator-bonus ustunlari + karta: sotuv bonusi, upsell bonusi, bekor qilingan, jami): operator va ID,
 * tasdiqlangan, mijoz oldi, olmadi, yakunlanmagan, sotilish, so'ng pul ustunlari; pastda jami qatori. Tor kontentda
 * (planshet) «Mijoz olmadi», «Yakunlanmagan» va «Sotuv bonusi» yashiriladi. Qator — bonus qatorlari oynasi.
 */
export function BonusTable({ items, totals, onOpen, caption }: Props & { caption: string }) {
  const { t } = useTranslation();
  const sales = (value: number | null) => (value === null ? <span className={styles.muted} title={t('obn.salesNone')}>—</span> : money(value));
  return (
    <div className={ui.tableWrap}>
      <table className={`${ui.table} ${styles.table}`} data-testid="obn-table">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{t('obn.col.operator')}</th>
            <th scope="col" data-num>{t('obn.col.confirmed')}</th>
            <th scope="col" data-num>{t('obn.col.delivered')}</th>
            <th scope="col" data-num data-wide>{t('obn.col.refused')}</th>
            <th scope="col" data-num data-wide>{t('obn.col.pending')}</th>
            <th scope="col" data-num>{t('obn.col.saleRate')}</th>
            <th scope="col" data-num data-wide>{t('obn.col.salesBonus')}</th>
            <th scope="col" data-num>{t('obn.col.upsell')}</th>
            <th scope="col" data-num>{t('obn.col.cancelled')}</th>
            <th scope="col" data-num>{t('obn.col.total')}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((row) => (
            <tr key={row.operatorId} onClick={() => onOpen(row)} data-cancelled={row.upsellBonusCancelledCount > 0 || undefined} data-testid={`obn-row-${row.operatorId}`}>
              <td>
                <button type="button" className={styles.operator} onClick={(event) => { event.stopPropagation(); onOpen(row); }} aria-label={t('obn.row.open', { name: row.operatorName })}>
                  <strong>{shortOperatorName(row.operatorName)}</strong>
                  <span>{row.operatorId}</span>
                </button>
              </td>
              <td data-num>{row.confirmed}</td>
              <td data-num>{row.delivered}</td>
              <td data-num data-wide>{row.refused}</td>
              <td data-num data-wide>{row.pending}</td>
              <td data-num>{rate(row.saleRate)}</td>
              <td data-num data-wide>{sales(row.salesBonus)}</td>
              <td data-num>
                <span className={styles.amount}>
                  <span>{money(row.upsellBonusEarned)}</span>
                  <span className={styles.sub}>{t('obn.count', { count: row.upsellBonusEarnedCount })}</span>
                </span>
              </td>
              <td data-num>
                <span className={styles.amount} data-danger={row.upsellBonusCancelled > 0 || undefined}>
                  <span>{minusMoney(row.upsellBonusCancelled)}</span>
                  {row.upsellBonusCancelledCount ? <span className={styles.sub}>{t('obn.count', { count: row.upsellBonusCancelledCount })}</span> : null}
                </span>
              </td>
              <td data-num><strong className={styles.total} data-negative={row.total < 0 || undefined}>{money(row.total)}</strong></td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr data-testid="obn-totals">
            <th scope="row">{t('obn.totals', { count: items.length })}</th>
            <td data-num>{totals.confirmed}</td>
            <td data-num>{totals.delivered}</td>
            <td data-num data-wide>{totals.refused}</td>
            <td data-num data-wide>{totals.pending}</td>
            <td data-num>{rate(totals.saleRate)}</td>
            <td data-num data-wide>{sales(totals.salesBonus)}</td>
            <td data-num>{money(totals.upsellBonusEarned)}</td>
            <td data-num>{minusMoney(totals.upsellBonusCancelled)}</td>
            <td data-num><strong className={styles.total} data-testid="obn-total">{money(totals.total)}</strong></td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** Telefon: har operator — karta (ism, jami, upsell va bekor), pastda jami. */
export function BonusCards({ items, totals, onOpen }: Props) {
  const { t } = useTranslation();
  return (
    <>
      <ul className={styles.cards} data-testid="obn-cards">
        {items.map((row) => (
          <li key={row.operatorId}>
            <button type="button" className={styles.cardRow} onClick={() => onOpen(row)} data-cancelled={row.upsellBonusCancelledCount > 0 || undefined} data-testid={`obn-row-${row.operatorId}`}>
              <span className={styles.cardTop}>
                <span><strong>{shortOperatorName(row.operatorName)}</strong> <span className={styles.sub}>{row.operatorId}</span></span>
                <strong className={styles.total} data-negative={row.total < 0 || undefined}>{t('obn.sum', { amount: money(row.total) })}</strong>
              </span>
              <span className={styles.sub}>{t('obn.card.stats', { confirmed: row.confirmed, delivered: row.delivered, rate: rate(row.saleRate) })}</span>
              <span className={styles.cardBottom}>
                <span>{t('obn.card.upsell', { amount: money(row.upsellBonusEarned), count: row.upsellBonusEarnedCount })}</span>
                {row.upsellBonusCancelled ? <span data-danger>{t('obn.card.cancelled', { amount: minusMoney(row.upsellBonusCancelled) })}</span> : null}
                <ChevronRight aria-hidden />
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className={styles.cardTotals} data-testid="obn-totals">
        <span>{t('obn.totals', { count: items.length })}</span>
        <strong data-testid="obn-total">{t('obn.sum', { amount: money(totals.total) })}</strong>
      </p>
    </>
  );
}
