import { Drawer } from 'antd';
import { Check, ChevronRight, Info, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useWholesalerOrderQuery } from '../../../features/wholesalerCabinet/api/ordersQueries';
import { PAYMENT_SECTIONS } from '../../../features/wholesalerCabinet/lib/cabinetPaths';
import { errorCodeOf, httpStatus } from '../../../features/wholesalerCabinet/lib/httpStatus';
import { signedMoney } from '../../../features/wholesalerCabinet/lib/moneyView';
import { detailMoneyState, historySteps, moneyCell, type HistoryStepView } from '../../../features/wholesalerCabinet/lib/ordersView';
import { dayLabel, nextSettlementDay } from '../../../features/wholesalerCabinet/lib/panelStats';
import type { WholesalerOrderDetail, WholesalerOrderRow } from '../../../features/wholesalerCabinet/model/orderTypes';
import { MoneyStateBadge } from '../../../features/wholesalerCabinet/ui/settlement/MoneyStateBadge';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import { ORDER_NOT_FOUND, orderHead, orderSubtitle } from '../model/orderText';
import styles from './OrderDetails.module.css';

/** «13.01, 12:41» — zanjirdagi vaqt (dizayn: kun va soat, yilsiz). */
const stepTime = (value: string) => `${tashkentDay(value).slice(0, 5)}, ${tashkentClock(Date.parse(value))}`;

function Chain({ steps }: { steps: HistoryStepView[] }) {
  const { t } = useTranslation();
  const label = (step: HistoryStepView) => (step.status === 'WAITING' || step.status === 'BACK' || step.status === 'GRADING' ? t(`wo.step.${step.status}`) : t(`status.order.${step.status}`));
  return (
    <ol className={styles.chain} aria-label={t('wo.dialog.history')} data-testid="order-history">
      {steps.map((step, index) => (
        <li
          key={`${step.status}-${index}`}
          data-state={step.state}
          data-tone={step.state === 'current' && step.status === 'RETURN_REQUESTED' ? 'warning' : undefined}
          aria-current={step.state === 'current' ? 'step' : undefined}
        >
          {index < steps.length - 1 ? <span className={styles.line} data-done={step.state === 'done' || undefined} aria-hidden /> : null}
          <span className={styles.dotWrap}><span className={styles.dot} aria-hidden>{step.state === 'done' ? <Check /> : null}</span></span>
          <span className={styles.step}>
            <span>{label(step)}</span>
            <span>{step.at ? stepTime(step.at) : step.hint ? t('wo.step.whenRemitted') : ''}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Izoh: pul holati bo'yicha (dizayn 2.1 — ushlab turilgan, 2.2 — teskari yozildi); holat — yozuvlardan. */
function infoText(detail: WholesalerOrderDetail, t: ReturnType<typeof useTranslation>['t']): string {
  const next = dayLabel(detail.nextSettlementDate ?? nextSettlementDay());
  const window = detail.returnWindowDays ? ` ${t('wo.info.window', { days: detail.returnWindowDays })}` : '';
  const line = detail.lines[0];
  switch (detailMoneyState(detail)) {
    case 'HELD':
      return detail.orderStatus === 'RETURN_REQUESTED' ? t('wo.info.REQUESTED') : t('wo.info.HELD', { date: next });
    case 'PAYABLE':
      return detail.orderStatus === 'RETURN_REQUESTED' ? t('wo.info.REQUESTED') : t('wo.info.PAYABLE', { date: next });
    case 'PAID':
      return t('wo.info.PAID');
    case 'REVERSED':
      return `${t('wo.info.REVERSED')}${window}`;
    case 'PENDING':
      return line ? t('wo.info.PENDING', { qty: formatMoney(line.quantity), price: formatMoney(line.unitPrice), amount: formatMoney(line.quantity * line.unitPrice) }) : '';
    default:
      return t('wo.info.NONE');
  }
}

interface BodyProps {
  row: WholesalerOrderRow | null;
  query: ReturnType<typeof useWholesalerOrderQuery>;
}

/** Holat tarixi va pul yozuvlari: server bermasa (404) — izoh, ro'yxatdagi holat va summa qoladi. */
export function OrderDetailsBody({ row, query }: BodyProps) {
  const { t } = useTranslation();
  const detail = query.data;
  if (query.isPending) {
    return <div className={styles.body}><p className={styles.loading} role="status"><span className={styles.spinner} aria-hidden />{t('wo.dialog.loading')}</p></div>;
  }
  if (!detail) {
    // Taklif §2: begona yoki yo'q buyurtma — 404 `ORDER_NOT_FOUND`; boshqa 404 — yo'l hali yo'q («Cannot GET»).
    const status = httpStatus(query.error);
    if (status === 404 && errorCodeOf(query.error) === ORDER_NOT_FOUND) {
      return <div className={styles.body}><div className={styles.banner} role="status" data-testid="order-detail-not-found"><Info aria-hidden /><div><p>{t('wo.dialog.notFound')}</p><p>{t('wo.dialog.notFoundText')}</p></div></div></div>;
    }
    if (status === 404) {
      // Ro'yxat qatoridagi «Sizga» (BE-61 `amount` va yorliq) — server tafsilotsiz ham.
      const cell = row ? moneyCell(row) : null;
      return (
        <div className={styles.body}>
          <div className={styles.banner} role="status" data-testid="order-detail-unsupported">
            <Info aria-hidden />
            <div><p>{t('wo.dialog.unsupported')}</p><p>{t(row ? 'wo.dialog.unsupportedText' : 'wo.dialog.unsupportedPage')}</p></div>
          </div>
          {cell ? (
            <p className={styles.muted} data-testid="order-row-money">
              {t('wo.col.money')}: {cell.amount === null ? t('wo.dash') : t('wo.sum', { amount: signedMoney(cell.amount) })} · {t(`wo.money.${cell.note}`)}
            </p>
          ) : null}
        </div>
      );
    }
    return <div className={styles.body}><LoadError error={query.error} onRetry={() => void query.refetch()} heading={t('wo.dialog.error')} body={t('wo.errorText')} /></div>;
  }
  return (
    <div className={styles.body} data-testid="order-detail">
      <p className={styles.title}>{t('wo.dialog.history')}</p>
      <Chain steps={historySteps(detail)} />
      <div className={styles.divider} aria-hidden />
      <p className={styles.title}>{t('wo.dialog.money')}</p>
      {detail.entries.length ? (
        <ul className={styles.entries} aria-label={t('wo.dialog.money')} data-testid="order-entries">
          {detail.entries.map((entry) => (
            <li key={entry.id}>
              <span className={styles.entryMain}>
                <span className={styles.entryAmount} data-tone={entry.amount < 0 ? 'danger' : undefined}>{t('wo.sum', { amount: signedMoney(entry.amount) })}</span>
                <span>
                  {entry.kind === 'REVERSAL' ? t('wo.entry.REVERSAL') : t('wo.entry.SALE', { qty: formatMoney(Math.abs(entry.quantity)), price: formatMoney(entry.unitPrice) })}
                  {entry.settlementNumber ? ` · ${t('wo.entry.settlement', { number: entry.settlementNumber })}` : ''}
                </span>
              </span>
              <span className={styles.entryAside}>
                <MoneyStateBadge state={entry.state} />
                <span>{tashkentDateTime(entry.at)}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : <p className={styles.muted}>{t('wo.entries.none')}</p>}
      <p className={styles.info}><Info aria-hidden /><span>{infoText(detail, t)}</span></p>
      <Link to={PAYMENT_SECTIONS.payments} className={styles.link}>{t('wo.dialog.payments')}<ChevronRight aria-hidden /></Link>
    </div>
  );
}

/** O'ng panel 560 (desktop va planshet): qator bosilganda. */
export function OrderDrawer({ row, onClose }: { row: WholesalerOrderRow | null; onClose: () => void }) {
  const { t } = useTranslation();
  const query = useWholesalerOrderQuery(row?.orderId ?? null);
  const shown = orderHead(query.data, row);
  return (
    <Drawer
      open={row !== null}
      onClose={onClose}
      placement="right"
      size="min(560px, 100vw)"
      closable={false}
      rootClassName={styles.root}
      destroyOnHidden
      aria-labelledby="wo-order-title"
    >
      {shown ? (
        <div className={styles.panel} data-testid="order-panel">
          <div className={styles.head}>
            <div className={styles.headText}>
              <h3 id="wo-order-title">{t('wo.dialog.title', { number: shown.number })}</h3>
              <p>{orderSubtitle(shown, t)}</p>
              <StatusBadge family="order" code={shown.status} />
            </div>
            <button type="button" className={styles.close} aria-label={t('wo.dialog.close')} title={t('wo.dialog.close')} onClick={onClose}><X aria-hidden /></button>
          </div>
          <OrderDetailsBody row={row} query={query} />
        </div>
      ) : null}
    </Drawer>
  );
}
