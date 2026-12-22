import { useCallback, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useCabinetProductsQuery } from '../../features/wholesalerCabinet/api/cabinetQueries';
import { useWholesalerOrdersQuery } from '../../features/wholesalerCabinet/api/ordersQueries';
import { ORDER_SECTIONS, orderSectionOf, type OrderSection } from '../../features/wholesalerCabinet/lib/cabinetPaths';
import type { CabinetProduct } from '../../features/wholesalerCabinet/model/cabinetTypes';
import cabinet from '../../features/wholesalerCabinet/ui/cabinet.module.css';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { loadingCountText } from '../../shared/lib/countText';
import { tashkentDate } from '../../shared/lib/tashkentTime';
import { usePageBack } from '../../shared/ui/PageHeader/pageTitle';
import { OrdersSection } from './components/OrdersSection';
import { SalesAnalytics } from './components/SalesAnalytics';
import { SalesReport } from './components/SalesReport';
import { DEFAULT_PERIOD, listRange, useOrderFilters, writeFilters } from './model/filters';
import { useSales, type SalesState } from './model/sales';
import styles from './WholesalerOrdersPage.module.css';

/** Sotuvga chiqqan (tasdiqlangan) mahsulotlar — sotuvi bo'lishi mumkin bo'lganlari: KPI, filtr va hisobot shular. */
const SOLD_STATUSES = new Set<CabinetProduct['status']>(['ACTIVE', 'OUT_OF_STOCK', 'ARCHIVED']);

/**
 * «Buyurtmalar» (FE-41, optovik-buyurtmalar №242): bo'lim tablari «Buyurtmalar N | Sotuv hisoboti | Tahlil» — alohida
 * manzil (`/wholesaler/orders`, `/wholesaler/orders/report`, `/wholesaler/orders/analytics` — FE-76, №252). Mijoz ismi,
 * telefoni va manzili hech qayerda yo'q (OPT-3).
 */
export default function WholesalerOrdersPage() {
  const { t } = useTranslation();
  const section = orderSectionOf(useLocation().pathname);
  usePageBack(section === 'orders' ? null : 'none');
  const { filters, update } = useOrderFilters();
  const today = tashkentDate();
  const productsQuery = useCabinetProductsQuery();
  const products = productsQuery.data;
  const sold = useMemo(() => (products ?? []).filter((item) => SOLD_STATUSES.has(item.status)), [products]);
  const soldIds = useMemo(() => sold.map((item) => item.id), [sold]);
  const kpiIds = useMemo(() => (filters.productId ? [filters.productId] : soldIds), [filters.productId, soldIds]);
  const options = useMemo(() => sold.map((item) => ({ value: item.id, label: item.name })), [sold]);

  const productsFailed = productsQuery.isError && !products;
  const withProducts = (sales: SalesState): SalesState =>
    productsFailed ? { ...sales, pending: false, error: productsQuery.error, refetch: () => void productsQuery.refetch() } : sales;
  const kpiSales = withProducts(useSales(products, kpiIds, filters.period, today, section === 'orders'));
  const reportSales = withProducts(useSales(products, soldIds, filters.period, today, section === 'report'));

  // «Buyurtmalar N»: ro'yxat bo'limida — joriy filtrdagi jami (bo'lim o'zi beradi); hisobot va tahlilda — davrdagi jami.
  const [total, setTotal] = useState<{ value: number | null; failed: boolean }>({ value: null, failed: false });
  const onTotal = useCallback((value: number | null, failed: boolean) => setTotal({ value, failed }), []);
  const reportCount = useWholesalerOrdersQuery(
    { status: 'ALL', productId: '', ...listRange(filters.period, today), page: 1, limit: 1 },
    section !== 'orders',
  );
  const count = section === 'orders' ? total : { value: reportCount.data?.counts.ALL ?? null, failed: reportCount.isError };

  // Davr bo'limlar orasida saqlanadi (boshqa filtrlar faqat ro'yxatniki).
  const periodSearch = filters.period === DEFAULT_PERIOD ? '' : `?${writeFilters({ ...filters, tab: 'ALL', productId: '', regionCode: '', search: '', page: 1 }).toString()}`;

  return (
    <div className={cabinet.page}>
      <nav className={styles.sections} aria-label={t('wo.sections')}>
        {(Object.keys(ORDER_SECTIONS) as OrderSection[]).map((key) => (
          <Link
            key={key}
            to={`${ORDER_SECTIONS[key]}${key === section || key === 'analytics' ? '' : periodSearch}`}
            className={styles.tab}
            aria-current={section === key ? 'page' : undefined}
            data-count={key === 'orders' ? true : undefined}
            replace
          >
            {t(`wo.section.${key}`)}
            {key === 'orders' ? <span className={styles.count}>{loadingCountText(count.value, count.failed)}</span> : null}
          </Link>
        ))}
      </nav>
      {section === 'orders' ? <OrdersSection products={options} sales={kpiSales} onTotal={onTotal} /> : null}
      {section === 'report' ? (
        <SalesReport
          products={products}
          reportProducts={sold}
          sales={reportSales}
          period={filters.period}
          today={today}
          onPeriod={(period) => update({ period })}
          productsFailed={productsFailed}
          retryProducts={() => void productsQuery.refetch()}
        />
      ) : null}
      {section === 'analytics' ? <SalesAnalytics products={products ? sold : undefined} productsFailed={productsFailed} today={today} /> : null}
    </div>
  );
}
