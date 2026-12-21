import { useLocation, useParams } from 'react-router-dom';
import { useWholesalerOrderQuery } from '../../features/wholesalerCabinet/api/ordersQueries';
import { ORDER_SECTIONS } from '../../features/wholesalerCabinet/lib/cabinetPaths';
import type { WholesalerOrderRow } from '../../features/wholesalerCabinet/model/orderTypes';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { usePageBack, usePageTitle } from '../../shared/ui/PageHeader/pageTitle';
import { StatusBadge } from '../../shared/ui/StatusBadge/StatusBadge';
import { OrderDetailsBody } from '../WholesalerOrdersPage/components/OrderDetails';
import { orderHead, orderSubtitle } from '../WholesalerOrdersPage/model/orderText';
import styles from '../WholesalerOrdersPage/components/OrderDetails.module.css';

/**
 * Buyurtma — telefonda alohida sahifa (optovik-buyurtmalar.holatlar 3.1, R8): sarlavha «Buyurtma L-…» karkasda,
 * «‹ Buyurtmalar» — ro'yxatga (filtrlari bilan). Holat tarixi va pul yozuvlari — taklif §2.
 */
export default function WholesalerOrderPage() {
  const { orderId = '' } = useParams();
  const { t } = useTranslation();
  const location = useLocation();
  const query = useWholesalerOrderQuery(orderId);
  // Ro'yxatdan kelganda qator (holat va summa) — server tafsilotni bermasa ham ko'rinadi.
  const stateRow = (location.state as { row?: WholesalerOrderRow } | null)?.row ?? null;
  const row = stateRow && stateRow.orderId === orderId ? stateRow : null;
  const shown = orderHead(query.data, row);
  const back = (location.state as { from?: string } | null)?.from ?? ORDER_SECTIONS.orders;
  usePageTitle(shown ? t('wo.dialog.title', { number: shown.number }) : t('wo.section.orders'));
  usePageBack({ path: back, label: t('wo.section.orders') });

  return (
    <div className={styles.page} data-testid="order-page">
      {shown ? (
        <div className={styles.pageHead}>
          <StatusBadge family="order" code={shown.status} />
          <p>{orderSubtitle(shown, t)}</p>
        </div>
      ) : null}
      <div className={styles.pageCard}>
        <OrderDetailsBody row={row} query={query} />
      </div>
    </div>
  );
}
