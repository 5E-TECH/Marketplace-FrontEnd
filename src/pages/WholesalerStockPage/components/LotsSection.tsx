import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDay } from '../../../shared/lib/tashkentTime';
import { lotDay, type LotRow } from '../model/stockView';
import styles from '../WholesalerStockPage.module.css';
import { SectionHead } from './StockParts';

const day = (iso: string) => tashkentDay(`${lotDay(iso)}T12:00:00+05:00`);

interface LotsSectionProps {
  rows: readonly LotRow[];
  /** Muddati kuzatilmaydigan mahsulotlar soni (izohdagi «Sizning 4 mahsulotingizda…»); 0 — jumla chiqmaydi. */
  untracked: number;
  phone: boolean;
  onOpen: (row: LotRow) => void;
}

/**
 * «Partiyalar va yaroqlilik muddati» (taklif §8 `GET /wholesaler/stock/lots` + §9 sanalayotgan postavka): partiya =
 * postavka, eng yangisi tepada; qator yoki raqam — partiya oynasi (holatlar 2.1). Planshetda partiya va mahsulot bitta ustunda.
 */
export function LotsSection({ rows, untracked, phone, onOpen }: LotsSectionProps) {
  const { t } = useTranslation();
  const dash = t('wc.stock.dash');
  const expiry = (row: LotRow) => (row.lot?.expiryDate ? (
    <span className={styles.stack}>
      <span>{day(row.lot.expiryDate)}</span>
      {row.lot.daysLeft !== null ? <span>{t('wc.stock.expiry.daysLeft', { days: row.lot.daysLeft })}</span> : null}
    </span>
  ) : <span className={cabinet.muted}>{t('wc.stock.lots.notTracked')}</span>);
  const empty = (row: LotRow) => row.onHand === 0;

  return (
    <section className={cabinet.card} aria-labelledby="stock-lots" data-testid="stock-lots">
      <SectionHead id="stock-lots" title={t('wc.stock.lots.title')} sub={t('wc.stock.lots.sub')} />
      <div className={styles.body} data-gap="12">
        {!rows.length ? <p className={styles.empty}>{t('wc.stock.lots.none')}</p> : phone ? (
          <ul className={styles.list}>
            {rows.map((row) => (
              <li key={row.id}>
                <button type="button" className={styles.listItem} data-compact onClick={() => onOpen(row)}>
                  <span className={styles.listTop}>
                    <span className={styles.listTitle}>{row.number}</span>
                    <span className={styles.listTitle}>
                      {row.onHand === null ? dash : empty(row) ? t('wc.stock.lots.empty') : t('wc.stock.lots.phoneOnHand', { count: row.onHand })}
                    </span>
                  </span>
                  <span className={styles.listSub}>
                    {[
                      t('wc.stock.lots.phoneSub', { product: row.productName, date: day(row.receivedAt) }),
                      row.counting
                        ? t('wc.stock.lots.phoneCounting', { counted: row.accepted, declared: row.declared, defective: row.defective })
                        : t('wc.stock.lots.phoneAccepted', { accepted: row.accepted, declared: row.declared }),
                      !row.counting && row.defective > 0 ? t('wc.stock.lots.phoneDefect', { count: row.defective }) : null,
                    ].filter(Boolean).join(' · ')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className={cabinet.tableWrap}>
            <table className={`${cabinet.table} ${styles.grid}`}>
              <caption className={cabinet.visuallyHidden}>{t('wc.stock.lots.caption')}</caption>
              <thead>
                <tr>
                  <th scope="col">
                    <span className={styles.onlyDesktop}>{t('wc.stock.lots.lot')}</span>
                    <span className={styles.onlyTablet}>{t('wc.stock.lots.lotProduct')}</span>
                  </th>
                  <th scope="col" className={styles.onlyDesktop}>{t('wc.stock.lots.product')}</th>
                  <th scope="col">{t('wc.stock.lots.received')}</th>
                  <th scope="col" data-end>{t('wc.stock.lots.accepted')}</th>
                  <th scope="col" data-end>{t('wc.stock.lots.onHand')}</th>
                  <th scope="col">
                    <span className={styles.onlyDesktop}>{t('wc.stock.lots.expiry')}</span>
                    <span className={styles.onlyTablet}>{t('wc.stock.lots.expiryShort')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className={cabinet.clickRow} onClick={() => onOpen(row)} data-testid="stock-lot-row">
                    <td>
                      <span className={styles.lotCell}>
                        <button type="button" className={styles.linkButton} onClick={(event) => { event.stopPropagation(); onOpen(row); }}>{row.number}</button>
                        <span className={styles.onlyTablet}>{row.productName}</span>
                      </span>
                    </td>
                    <td className={styles.onlyDesktop} data-muted={empty(row) || undefined}>{row.productName}</td>
                    <td data-muted={empty(row) || undefined}>{day(row.receivedAt)}</td>
                    <td data-end>
                      {row.counting ? (
                        <span className={styles.stack}>
                          <span>{t('wc.stock.lots.counting')}</span>
                          <span>{t('wc.stock.lots.countingSub', { counted: row.accepted, declared: row.declared, defective: row.defective })}</span>
                        </span>
                      ) : (
                        <span className={styles.stack}>
                          <span>{t('wc.stock.lots.acceptedValue', { accepted: row.accepted, declared: row.declared })}</span>
                          {row.defective > 0 ? <span>{t('wc.stock.lots.defectSub', { count: row.defective })}</span> : null}
                        </span>
                      )}
                    </td>
                    <td data-end>
                      {row.onHand === null ? dash : empty(row) ? (
                        <span className={styles.stack}>
                          <span>0</span>
                          <span>{t('wc.stock.lots.empty')}</span>
                        </span>
                      ) : <strong className={styles.strong}>{row.onHand}</strong>}
                    </td>
                    <td>{expiry(row)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className={styles.legend}>
          {[t('wc.stock.lots.note'), untracked > 0 ? t('wc.stock.lots.noteUntracked', { count: untracked }) : null, t('wc.stock.lots.noteNotify')].filter(Boolean).join(' ')}{' '}
          <span>{t('wc.stock.tbd')}</span>.
        </p>
      </div>
    </section>
  );
}
