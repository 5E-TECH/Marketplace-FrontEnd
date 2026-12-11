import { ChevronRight, ReceiptText, ShoppingBag, Undo2 } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { dayLabel } from '../../../features/wholesalerCabinet/lib/panelStats';
import { signedMoney } from '../../../features/wholesalerCabinet/lib/moneyView';
import type { MoneyMovement } from '../../../features/wholesalerCabinet/model/paymentTypes';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Dialog, DialogCancel } from '../../../shared/ui/Dialog/Dialog';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import styles from '../WholesalerPaymentsPage.module.css';

const ORDERS_PATH = '/wholesaler/orders';
const SHOWN_ORDERS = 2;

/** «11.01» — teskari yozuv bosqichida Elchi o'tkazgan kun (holatlar 1). */
const shortDay = (value: string) => dayLabel(value.slice(0, 10)).slice(0, 5);

/**
 * Pul harakati qatori oynasi (optovik-tolovlar holatlar 1): kun × mahsulot yozuvi — yetkazilgan kun, summa formulasi,
 * Elchi o'tkazmasi va sverka, aktga kirishi, birinchi buyurtmalar. Teskari yozuv — uch bosqich va summaga ta'siri.
 */
export function MovementDialog({ movement, onClose }: { movement: MoneyMovement | null; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const state = movement ? t(`wp.mov.state.${movement.state}`) : '';
  const reversal = movement?.reversal ?? null;

  if (movement && reversal) {
    const before = t(`wp.mov.state.${reversal.stateBefore}`);
    const original = Math.abs(movement.amount);
    return (
      <Dialog
        open
        title={t('wp.rev.title', { order: reversal.orderNumber })}
        description={t('wp.rev.sub', { product: movement.productName, qty: formatMoney(Math.abs(movement.quantity)), state })}
        icon={<Undo2 size={20} />}
        tone="danger"
        onClose={onClose}
        testId="money-reversal-dialog"
        footer={
          <>
            <DialogCancel onClick={() => void navigate(ORDERS_PATH)}><ShoppingBag size={16} aria-hidden />{t('wp.rev.openOrders')}</DialogCancel>
            <DialogCancel onClick={onClose}>{t('wp.rec.close')}</DialogCancel>
          </>
        }
      >
        <div className={styles.dialogStack}>
          <ol className={styles.revSteps}>
            <li>
              <span className={styles.revMarker} aria-hidden>1</span>
              <span className={styles.revText}>
                <span>{t('wp.rev.step1', { amount: signedMoney(original) })}</span>
                <span>
                  {reversal.elchiPaidAt
                    ? t('wp.rev.step1Sub', { when: tashkentDateTime(reversal.deliveredAt), elchi: shortDay(reversal.elchiPaidAt), state: before })
                    : t('wp.rev.step1SubWaiting', { when: tashkentDateTime(reversal.deliveredAt) })}
                </span>
              </span>
            </li>
            <li>
              <span className={styles.revMarker} aria-hidden>2</span>
              <span className={styles.revText}>
                <span>{t('wp.rev.step2', { amount: signedMoney(-original) })}</span>
                <span>{t('wp.rev.step2Sub', { when: tashkentDateTime(reversal.reversedAt) })}</span>
              </span>
            </li>
            <li>
              <span className={styles.revMarker} aria-hidden>3</span>
              <span className={styles.revText}>
                <span>{t('wp.rev.step3')}</span>
                <span>{t('wp.rev.step3Sub')}</span>
              </span>
            </li>
          </ol>
          <p className={styles.infoBox}>
            {reversal.inSettlement
              ? t('wp.rev.inAct', { amount: formatMoney(original) })
              : t('wp.rev.notInAct', { state: before.toLowerCase(), amount: formatMoney(original) })}
          </p>
        </div>
      </Dialog>
    );
  }

  const elchi = () => {
    if (!movement?.elchiPaidAt) return t('wp.rec.elchiWaiting');
    const when = tashkentDateTime(movement.elchiPaidAt);
    if (movement.reconciliation === 'MATCHED') return t('wp.rec.matched', { when });
    if (movement.reconciliation === 'MISMATCH') return t('wp.rec.mismatch', { when });
    return when;
  };
  const inAct = () => {
    if (!movement) return '';
    if (movement.state === 'PAID') return movement.settlementNumber ? `${t('wp.rec.inActNumber', { number: movement.settlementNumber })} · ${t('wp.rec.paidOut')}` : t('wp.rec.paidOut');
    return movement.settlementNumber ? t('wp.rec.inActNumber', { number: movement.settlementNumber }) : t('wp.rec.inActAfter');
  };
  const rest = movement ? Math.max(0, movement.entries - Math.min(SHOWN_ORDERS, movement.orders.length)) : 0;

  return (
    <Dialog
      open={movement !== null}
      title={movement ? t('wp.rec.title', { date: dayLabel(movement.day), product: movement.productName }) : ''}
      description={movement ? t('wp.rec.sub', { state, qty: formatMoney(movement.quantity) }) : undefined}
      icon={<ReceiptText size={20} />}
      onClose={onClose}
      testId="money-record-dialog"
      footer={<DialogCancel onClick={onClose}>{t('wp.rec.close')}</DialogCancel>}
    >
      {movement ? (
        <div className={styles.dialogStack}>
          <div className={styles.sunken}>
            <dl className={styles.facts}>
              <div><dt>{t('wp.rec.delivered')}</dt><dd>{t('wp.rec.deliveredValue', { date: dayLabel(movement.day), count: formatMoney(movement.entries) })}</dd></div>
              <div>
                <dt>{t('wp.rec.amount')}</dt>
                <dd>{t('wp.rec.amountValue', { qty: formatMoney(movement.quantity), price: formatMoney(movement.unitPrice), total: formatMoney(movement.amount) })}</dd>
              </div>
              <div><dt>{t('wp.rec.elchi')}</dt><dd>{elchi()}</dd></div>
              <div><dt>{t('wp.rec.inAct')}</dt><dd>{inAct()}</dd></div>
            </dl>
          </div>
          {movement.orders.length ? (
            <div>
              <ul className={styles.orders} data-testid="money-record-orders">
                {movement.orders.slice(0, SHOWN_ORDERS).map((order) => (
                  <li key={order.orderId}>
                    <span>
                      <Link className={styles.orderNumber} to={ORDERS_PATH}>{order.orderNumber}</Link>
                      <span className={styles.orderSub}>{t('wp.rec.order', { when: tashkentDateTime(order.deliveredAt) })}</span>
                    </span>
                    <span className={styles.strong}>{t('wp.sum', { amount: signedMoney(order.amount) })}</span>
                  </li>
                ))}
              </ul>
              {rest > 0 ? (
                <p className={styles.ordersMore}>
                  {movement.state === 'HELD' || (movement.state === 'PAYABLE' && !movement.settlementNumber)
                    ? t('wp.rec.more', { count: formatMoney(rest) })
                    : t('wp.rec.moreShort', { count: formatMoney(rest) })}
                </p>
              ) : null}
            </div>
          ) : null}
          <div>
            <Link className={cabinet.link} to={ORDERS_PATH}>{t('wp.rec.ordersLink')}<ChevronRight aria-hidden /></Link>
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}
