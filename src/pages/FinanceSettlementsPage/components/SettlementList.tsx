import { FileText } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import { useStateLine } from '../../../features/financeSettlements/lib/settlementResponse';
import type { FinanceAct, FinanceSettlement } from '../../../features/financeSettlements/model/financeSettlementTypes';
import { ResponseBadge, SettlementStateBadge } from '../../../features/financeSettlements/ui/SettlementBadges';
import { periodLabel } from '../../../features/wholesalerCabinet/lib/panelStats';
import { payoutOf } from '../../../features/wholesalerCabinet/lib/settlementView';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatMoney, formatMoneyNbsp } from '../../../shared/ui/MoneyText/formatMoney';
import { actPath } from '../../../features/financeSettlements/lib/financeSettlementView';
import styles from '../FinanceSettlementsPage.module.css';

interface ListProps {
  items: readonly FinanceSettlement[];
  acts: ReadonlyMap<string, FinanceAct>;
  wholesaler: (item: FinanceSettlement) => string;
  onPdf: (item: FinanceSettlement) => void;
  caption: string;
  /** Planshet va yon menyu ochiq tor desktop: 3 ustun (akt va optovik, summa, holat va javob), PDF — akt sahifasida. */
  compact?: boolean;
}

/** Summa: o'tkaziladigan (`payoutOf`, optovik kabinetidagi bilan bir xil), ostida tovarlar jami va qarz ushlanishi. */
function Amount({ item, wrap = false }: { item: FinanceSettlement; wrap?: boolean }) {
  const { t } = useTranslation();
  return (
    <span className={styles.amount} data-wrap={wrap || undefined}>
      <strong data-testid="fws-row-payout">{formatMoney(payoutOf(item))}</strong>
      <span className={styles.sub}>
        {t('fws.row.items', { amount: formatMoneyNbsp(item.totalAmount) })}
        {item.debtDeducted ? <> · {t('fws.row.debt', { amount: formatMoneyNbsp(item.debtDeducted) })}</> : null}
      </span>
    </span>
  );
}

/** Desktop va planshet: jadval; qator bosilsa — akt sahifasi (raqam — havola, klaviatura uchun). */
export function SettlementTable({ items, acts, wholesaler, onPdf, caption, compact = false }: ListProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const stateLine = useStateLine();
  if (compact) {
    return (
      <div className={`${ui.tableWrap} ${styles.tableWrap}`}>
        <table className={`${ui.table} ${styles.table}`} data-testid="fws-table" data-compact>
          <caption>{caption}</caption>
          <thead>
            <tr>
              <th scope="col">{t('fws.col.actWholesaler')}</th>
              <th scope="col" data-num>{t('fws.col.amount')}</th>
              <th scope="col">{t('fws.col.stateResponse')}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} onClick={() => void navigate(actPath(item.id))} data-testid="fws-row" data-id={item.id}>
                <td data-wrap>
                  <span className={ui.cellStack}>
                    <Link className={styles.actLink} to={actPath(item.id)} onClick={(event) => event.stopPropagation()}>{item.number}</Link>
                    <span className={styles.wholesaler}>{wholesaler(item)}</span>
                    <span className={styles.sub}>{periodLabel(item.periodStart, item.periodEnd)}</span>
                  </span>
                </td>
                <td data-num><Amount item={item} wrap /></td>
                <td data-wrap>
                  <span className={styles.stateCell}>
                    <SettlementStateBadge status={item.status} />
                    <span className={styles.sub}>{stateLine(item)}</span>
                    <ResponseBadge act={acts.get(item.id)} compact />
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <div className={`${ui.tableWrap} ${styles.tableWrap}`}>
      <table className={`${ui.table} ${styles.table}`} data-testid="fws-table">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{t('fws.col.act')}</th>
            <th scope="col">{t('fws.col.wholesaler')}</th>
            <th scope="col" data-num>{t('fws.col.amount')}</th>
            <th scope="col">{t('fws.col.state')}</th>
            <th scope="col" className={styles.responseCol}>{t('fws.col.response')}</th>
            <th scope="col" data-num><span className={ui.visuallyHidden}>{t('fws.col.actions')}</span></th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id} onClick={() => void navigate(actPath(item.id))} data-testid="fws-row" data-id={item.id}>
              <td>
                <span className={ui.cellStack}>
                  <Link className={styles.actLink} to={actPath(item.id)} onClick={(event) => event.stopPropagation()}>{item.number}</Link>
                  <span className={styles.sub}>{periodLabel(item.periodStart, item.periodEnd)}</span>
                </span>
              </td>
              <td data-wrap><span className={styles.wholesaler}>{wholesaler(item)}</span></td>
              <td data-num><Amount item={item} /></td>
              <td>
                <span className={styles.stateCell}>
                  <SettlementStateBadge status={item.status} />
                  <span className={styles.sub}>{stateLine(item)}</span>
                </span>
              </td>
              <td data-wrap className={styles.responseCol}><ResponseBadge act={acts.get(item.id)} /></td>
              <td data-num onClick={(event) => event.stopPropagation()}>
                <button type="button" className={styles.iconButton} onClick={() => onPdf(item)} aria-label={`${t('fws.act.pdf')} ${item.number}`} title={t('fws.act.pdf')}>
                  <FileText aria-hidden />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Telefon: qator kartalari (R8) — raqam, holat, optovik, summa, javob. */
export function SettlementCards({ items, acts, wholesaler, caption }: Omit<ListProps, 'onPdf'>) {
  const stateLine = useStateLine();
  return (
    <ul className={styles.rows} aria-label={caption} data-testid="fws-cards">
      {items.map((item) => (
        <li key={item.id} data-testid="fws-row" data-id={item.id}>
          <Link className={styles.rowLink} to={actPath(item.id)}>
            <span className={styles.rowTop}>
              <strong>{item.number}</strong>
              <SettlementStateBadge status={item.status} />
            </span>
            <span className={styles.rowMid}>
              <span className={styles.rowWho}>
                <span>{wholesaler(item)}</span>
                <span className={styles.sub}>{periodLabel(item.periodStart, item.periodEnd)} · {stateLine(item)}</span>
              </span>
              <span className={styles.rowMoney}><strong data-testid="fws-row-payout">{formatMoney(payoutOf(item))}</strong></span>
            </span>
            <ResponseBadge act={acts.get(item.id)} compact />
          </Link>
        </li>
      ))}
    </ul>
  );
}
