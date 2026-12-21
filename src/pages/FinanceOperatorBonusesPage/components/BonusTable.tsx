import { ChevronRight } from 'lucide-react';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import { shortOperatorName } from '../../../features/financeBonus/lib/bonusRules';
import type { OperatorBonusRow } from '../../../features/financeBonus/model/bonusTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { minusMoney, money } from './bonusFormat';
import styles from '../FinanceOperatorBonusesPage.module.css';

interface Props {
  items: readonly OperatorBonusRow[];
  /** Server hisobotidagi jami qatori (`totals`). */
  totals: OperatorBonusRow;
  onOpen: (row: OperatorBonusRow) => void;
}

/**
 * Jadval — hujjat-operator-bonus ustunlari + karta (sotuv bonusi, upsell bonusi, bekor qilinganlar, jami): operator va
 * ID, tasdiqlangan, mijoz oldi (`sales`), mijoz olmadi, yakunlanmagan, sotilish, so'ng pul ustunlari; pastda serverdagi
 * jami qatori. Tasdiq, rad va yakunlanmagan sonlari backend hisobotida yo'q — dizayn ustuni qoladi, katakda «—» (izoh
 * jadval ustida). Tor kontentda (planshet) «Mijoz olmadi», «Yakunlanmagan» va «Sotilish» yashiriladi. Qator — bonuslar
 * oynasi. Qator jami: sotuv + upsell − qaytarib olingan.
 */
export function BonusTable({ items, totals, onOpen, caption }: Props & { caption: string }) {
  const { t } = useTranslation();
  const missing = <span className={styles.dash} title={t('obn.missingCell')}>—</span>;
  const cancelledTitle = (row: OperatorBonusRow) => t('obn.cancelledSplit', { returned: money(row.cancelledReturned), fraud: money(row.cancelledFraud) });
  return (
    <div className={ui.tableWrap}>
      <table className={`${ui.table} ${styles.table}`} data-testid="obn-table">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{t('obn.col.operator')}</th>
            <th scope="col" data-num>{t('obn.col.confirmed')}</th>
            <th scope="col" data-num title={t('obn.col.deliveredHint')}>{t('obn.col.delivered')}</th>
            <th scope="col" data-num data-wide>{t('obn.col.refused')}</th>
            <th scope="col" data-num data-wide>{t('obn.col.pending')}</th>
            <th scope="col" data-num data-wide>{t('obn.col.saleRate')}</th>
            <th scope="col" data-num>{t('obn.col.salesBonus')}</th>
            <th scope="col" data-num>{t('obn.col.upsell')}</th>
            <th scope="col" data-num>{t('obn.col.cancelled')}</th>
            <th scope="col" data-num>{t('obn.col.total')}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((row) => {
            const id = row.operatorId ?? '';
            const name = row.operatorName ?? `#${id}`;
            return (
              <tr key={id} onClick={() => onOpen(row)} data-cancelled={row.cancelledCount > 0 || undefined} data-testid={`obn-row-${id}`}>
                <td>
                  <button type="button" className={styles.operator} onClick={(event) => { event.stopPropagation(); onOpen(row); }} aria-label={t('obn.row.open', { name })}>
                    <strong>{shortOperatorName(row.operatorName, row.operatorId)}</strong>
                    <span>{id}</span>
                  </button>
                </td>
                <td data-num>{missing}</td>
                <td data-num>{row.sales}</td>
                <td data-num data-wide>{missing}</td>
                <td data-num data-wide>{missing}</td>
                <td data-num data-wide>{missing}</td>
                <td data-num>
                  <span className={styles.amount}>
                    <span>{money(row.salesBonusEarned)}</span>
                    <span className={styles.sub}>{t('obn.count', { count: row.sales })}</span>
                  </span>
                </td>
                <td data-num>
                  <span className={styles.amount}>
                    <span>{money(row.upsellBonusEarned)}</span>
                    <span className={styles.sub}>{t('obn.count', { count: row.upsells })}</span>
                  </span>
                </td>
                <td data-num title={row.cancelled > 0 ? cancelledTitle(row) : undefined}>
                  <span className={styles.amount} data-danger={row.cancelled > 0 || undefined}>
                    <span>{minusMoney(row.cancelled)}</span>
                    {row.cancelledCount ? <span className={styles.sub}>{t('obn.count', { count: row.cancelledCount })}</span> : null}
                  </span>
                </td>
                <td data-num><strong className={styles.total} data-negative={row.total < 0 || undefined}>{money(row.total)}</strong></td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr data-testid="obn-totals">
            <th scope="row">{t('obn.totals', { count: items.length })}</th>
            <td data-num>{missing}</td>
            <td data-num>{totals.sales}</td>
            <td data-num data-wide>{missing}</td>
            <td data-num data-wide>{missing}</td>
            <td data-num data-wide>{missing}</td>
            <td data-num>{money(totals.salesBonusEarned)}</td>
            <td data-num>{money(totals.upsellBonusEarned)}</td>
            <td data-num title={totals.cancelled > 0 ? cancelledTitle(totals) : undefined}>{minusMoney(totals.cancelled)}</td>
            <td data-num><strong className={styles.total} data-negative={totals.total < 0 || undefined} data-testid="obn-total">{money(totals.total)}</strong></td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** Telefon: har operator — karta (ism, jami, sotuv va upsell bonusi, qaytarib olingan), pastda serverdagi jami. */
export function BonusCards({ items, totals, onOpen }: Props) {
  const { t } = useTranslation();
  return (
    <>
      <ul className={styles.cards} data-testid="obn-cards">
        {items.map((row) => {
          const id = row.operatorId ?? '';
          return (
            <li key={id}>
              <button type="button" className={styles.cardRow} onClick={() => onOpen(row)} data-cancelled={row.cancelledCount > 0 || undefined} data-testid={`obn-row-${id}`}>
                <span className={styles.cardTop}>
                  <span><strong>{shortOperatorName(row.operatorName, row.operatorId)}</strong> <span className={styles.sub}>{id}</span></span>
                  <strong className={styles.total} data-negative={row.total < 0 || undefined}>{t('obn.sum', { amount: money(row.total) })}</strong>
                </span>
                <span className={styles.sub}>{t('obn.card.stats', { sales: row.sales, upsells: row.upsells })}</span>
                <span className={styles.cardBottom}>
                  <span>{t('obn.card.bonus', { sale: money(row.salesBonusEarned), upsell: money(row.upsellBonusEarned) })}</span>
                  {row.cancelled ? <span data-danger>{t('obn.card.cancelled', { amount: minusMoney(row.cancelled) })}</span> : null}
                  <ChevronRight aria-hidden />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className={styles.cardTotals} data-testid="obn-totals">
        <span>{t('obn.totals', { count: items.length })}</span>
        <strong data-testid="obn-total">{t('obn.sum', { amount: money(totals.total) })}</strong>
      </p>
    </>
  );
}
