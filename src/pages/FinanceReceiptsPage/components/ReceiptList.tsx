import { Dropdown, Tooltip } from 'antd';
import { Ellipsis, Eye, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import type { FiscalReceipt } from '../../../features/financeReceipts/model/receiptTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import rowMenu from '../../../shared/ui/RowMenu/RowMenu.module.css';
import { ReceiptBadge } from './ReceiptBadge';
import { amountSub, money, orderSub, receiptName, receiptSub, shownAmount, statusNote } from './receiptText';
import styles from '../FinanceReceiptsPage.module.css';

export type ReceiptAction = 'view' | 'mismatch';

/**
 * «⋯» menyusi: «Chekni ko‘rish» (summa farqida — farq tafsiloti). «Qayta yuborish» — dizayn bandi o'z joyida, lekin
 * yopiq: chekni Elchi kuryeri chiqaradi (EQ-09), moliya uchun faqat o'qish (qabul mezoni 4) — sababi maslahatda.
 */
function RowMenu({ item, onAction }: { item: FiscalReceipt; onAction: (action: ReceiptAction, item: FiscalReceipt) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const label = t('fck.row.menu', { name: receiptName(item, t), order: item.orderNumber });
  const items = [
    { key: item.status === 'AMOUNT_MISMATCH' ? 'mismatch' : 'view', icon: <Eye aria-hidden />, label: item.status === 'AMOUNT_MISMATCH' ? t('fck.menu.mismatch') : t('fck.menu.view') },
    ...(item.status === 'ERROR' ? [{
      key: 'resend',
      icon: <RefreshCw aria-hidden />,
      disabled: true,
      label: <Tooltip title={t('fck.resend.why')} placement="left">{t('fck.resend')}</Tooltip>,
    }] : []),
  ];
  return (
    <Dropdown
      trigger={['click']}
      placement="bottomRight"
      rootClassName={rowMenu.root}
      open={open}
      onOpenChange={setOpen}
      menu={{
        items,
        onClick: ({ key, domEvent }) => {
          domEvent.stopPropagation();
          setOpen(false);
          window.setTimeout(() => onAction(key as ReceiptAction, item));
        },
      }}
    >
      <button type="button" className={styles.iconButton} aria-label={label} title={label} aria-expanded={open} onClick={(event) => event.stopPropagation()}>
        <Ellipsis aria-hidden />
      </button>
    </Dropdown>
  );
}

interface ListProps {
  items: readonly FiscalReceipt[];
  caption: string;
  /** Hamma kun tanlangan — vaqt oldida sana ham. */
  withDay: boolean;
  onAction: (action: ReceiptAction, item: FiscalReceipt) => void;
}

const actionOf = (item: FiscalReceipt): ReceiptAction => (item.status === 'AMOUNT_MISMATCH' ? 'mismatch' : 'view');

/**
 * Jadval (moliya-cheklar): Chek (raqam, vaqt · chiqaruvchi), Buyurtma (L-raqam, tovar · yetkazish), Summa (chekdagi, tovar +
 * yetkazish), Optovik · STIR, Holat (belgi va izoh), «⋯». Planshetda «Optovik · STIR» yashiriladi (chek ko'rinishida bor).
 */
export function ReceiptTable({ items, caption, withDay, onAction }: ListProps) {
  const { t } = useTranslation();
  return (
    <div className={ui.tableWrap}>
      <table className={`${ui.table} ${styles.table}`} data-testid="fck-table">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{t('fck.col.receipt')}</th>
            <th scope="col">{t('fck.col.order')}</th>
            <th scope="col" data-num>{t('fck.col.amount')}</th>
            <th scope="col" data-wide>{t('fck.col.wholesaler')}</th>
            <th scope="col">{t('fck.col.status')}</th>
            <th scope="col" className={styles.menuCell}><span className={ui.visuallyHidden}>{t('fck.col.actions')}</span></th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const note = statusNote(item, t);
            return (
              <tr key={item.id} onClick={() => onAction(actionOf(item), item)} data-status={item.status} data-testid={`fck-row-${item.orderNumber}`}>
                <td>
                  <span className={styles.stack}>
                    <span className={styles.main} data-none={item.number ? undefined : true}>{receiptName(item, t)}</span>
                    <span className={styles.sub}>{receiptSub(item, t, withDay)}</span>
                  </span>
                </td>
                <td>
                  <span className={styles.stack}>
                    <span className={styles.main}><span className={styles.orderLink}>{item.orderNumber}</span></span>
                    <span className={styles.sub}>{orderSub(item, t)}</span>
                  </span>
                </td>
                <td data-num>
                  <span className={styles.stackEnd}>
                    <strong>{money(shownAmount(item))}</strong>
                    <span className={styles.sub}>{amountSub(item, t)}</span>
                  </span>
                </td>
                <td data-wide>
                  <span className={styles.stack}>
                    <span className={styles.main}>{item.wholesalerName ?? '—'}</span>
                    <span className={styles.sub}>{item.wholesalerTin ? t('fck.tin', { tin: item.wholesalerTin }) : '—'}</span>
                  </span>
                </td>
                <td data-wrap>
                  <span className={styles.stateCell}>
                    <ReceiptBadge status={item.status} t={t} />
                    {note ? <span className={styles.sub} data-danger={item.status === 'AMOUNT_MISMATCH' || item.status === 'NO_RECEIPT' || undefined}>{note}</span> : null}
                  </span>
                </td>
                <td className={styles.menuCell}><RowMenu item={item} onAction={onAction} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Telefon (moliya-cheklar.mobil): kartalar — chek raqami va holat, buyurtma va tovar, vaqt · chiqaruvchi va summa, izoh. */
export function ReceiptCards({ items, withDay, onAction }: Omit<ListProps, 'caption'>) {
  const { t } = useTranslation();
  return (
    <ul className={styles.rows} data-testid="fck-cards">
      {items.map((item) => {
        const note = statusNote(item, t);
        return (
          <li key={item.id}>
            <button type="button" className={styles.rowCard} onClick={() => onAction(actionOf(item), item)} data-status={item.status} data-testid={`fck-row-${item.orderNumber}`}>
              <span className={styles.rowTop}>
                <strong data-none={item.number ? undefined : true}>{receiptName(item, t)}</strong>
                <ReceiptBadge status={item.status} t={t} />
              </span>
              <span className={styles.rowOrder}><strong>{item.orderNumber}</strong> · {orderSub(item, t)}</span>
              <span className={styles.rowMid}>
                <span className={styles.sub}>{receiptSub(item, t, withDay)}</span>
                <span className={styles.rowMoney}>
                  <strong>{t('fck.sum', { amount: money(shownAmount(item)) })}</strong>
                  <span>{amountSub(item, t)}</span>
                </span>
              </span>
              {note ? <span className={styles.sub} data-danger={item.status === 'AMOUNT_MISMATCH' || item.status === 'NO_RECEIPT' || undefined}>{note}</span> : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
