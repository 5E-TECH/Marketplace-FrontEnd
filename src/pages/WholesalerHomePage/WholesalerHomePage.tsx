import { CircleX, PackagePlus, RefreshCw } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { usePublicCategoryNames } from '../../features/categories/api/categoryQueries';
import {
  useAllCabinetShipmentsQuery,
  useCabinetDashboardQuery,
  useCabinetProductsQuery,
  useCabinetProfileQuery,
  useCabinetSettlementsQuery,
} from '../../features/wholesalerCabinet/api/cabinetQueries';
import { canDeclareShipments } from '../../features/wholesalerCabinet/lib/cabinetGate';
import { dayLabel, EMPTY_TOTALS, hasMovement, isIncoming, stockByProduct } from '../../features/wholesalerCabinet/lib/panelStats';
import { hasAct } from '../../features/wholesalerCabinet/lib/shipmentView';
import cabinet from '../../features/wholesalerCabinet/ui/cabinet.module.css';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { tashkentClock, tashkentDate } from '../../shared/lib/tashkentTime';
import { PageActionBar } from '../../shared/ui/PageActionBar/PageActionBar';
import { usePageStatus } from '../../shared/ui/PageHeader/pageTitle';
import { FirstSteps } from './components/FirstSteps';
import { ActBanner, OutOfStockBanners } from './components/HomeBanners';
import { MoneyCard } from './components/MoneyCard';
import { ProductsCard, type ProductStockRow } from './components/ProductsCard';
import { ShipmentsCard } from './components/ShipmentsCard';
import { StockCard } from './components/StockCard';
import styles from './WholesalerHomePage.module.css';

const RECENT_SHIPMENTS = 5;

/**
 * Optovik «Bosh sahifa» (optovik-bosh, OPT-3/OPT-4): akt banneri, «Birinchi qadamlar» (birinchi qabulgacha),
 * tovar holati va pul (`GET /wholesaler/dashboard` — bitta so'rov, jonli 60 s), mahsulotlar bo'yicha qoldiq va
 * oxirgi postavkalar. Bloklar alohida yuklanadi: panel yiqilsa ham postavkalar ko'rinadi.
 */
export default function WholesalerHomePage() {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const compact = useMediaQuery('(max-width: 1023.98px)');
  const profile = useCabinetProfileQuery();
  const dashboard = useCabinetDashboardQuery();
  const products = useCabinetProductsQuery();
  const shipments = useAllCabinetShipmentsQuery();
  const settlements = useCabinetSettlementsQuery();
  const categories = usePublicCategoryNames();
  const asOf = dashboard.dataUpdatedAt ? tashkentClock(dashboard.dataUpdatedAt) : null;
  usePageStatus(t('wc.panel.live'), asOf);

  const shipmentList = useMemo(() => shipments.data?.items ?? null, [shipments.data]);
  const rows = useMemo<ProductStockRow[] | null>(() => {
    if (!dashboard.data || !products.data) return null;
    const stock = stockByProduct(dashboard.data.stock);
    const names = new Map(dashboard.data.stock.map((row) => [row.productId, row.productName]));
    // Sotuvdagi mahsulotlar va harakati bor (qoldig'i, sotuvi…) boshqalari; qolganlari pastda «sotuvda emas».
    const listed = products.data.filter((product) => product.status === 'ACTIVE' || hasMovement(stock.get(product.id)));
    const result: ProductStockRow[] = listed.map((product) => ({ id: product.id, name: product.name, product, stock: stock.get(product.id) ?? { ...EMPTY_TOTALS } }));
    // Ro'yxatda yo'q, lekin omborda bor (masalan, arxivlangan) — panel raqamlari jami bilan mos kelsin.
    for (const [id, totals] of stock) if (hasMovement(totals) && !listed.some((product) => product.id === id)) result.push({ id, name: names.get(id) ?? id, product: null, stock: totals });
    return result.sort((a, b) => b.stock.onHand - a.stock.onHand || b.stock.sold - a.stock.sold || a.name.localeCompare(b.name));
  }, [dashboard.data, products.data]);
  const others = useMemo(
    () => (products.data && rows ? products.data.filter((product) => product.status !== 'ARCHIVED' && !rows.some((row) => row.id === product.id)) : []),
    [products.data, rows],
  );

  const soldAmount = rows && rows.every((row) => row.stock.sold === 0 || row.product?.basePrice)
    ? rows.reduce((sum, row) => sum + row.stock.sold * (row.product?.basePrice ?? 0), 0)
    : null;
  const incomingNumbers = (shipmentList ?? []).filter(isIncoming).map((shipment) => shipment.number).sort();
  const approved = Boolean(products.data?.some((product) => product.status === 'ACTIVE'));
  const canRequest = canDeclareShipments(profile.data) && approved;
  const recent = shipmentList ? [...shipmentList].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, RECENT_SHIPMENTS) : null;
  const readySettlement = settlements.data?.find((item) => item.status === 'READY');

  const steps = products.data && shipmentList
    ? {
        signed: true,
        proposed: products.data.length > 0,
        approved,
        requested: shipmentList.some((shipment) => shipment.status !== 'CANCELLED'),
        received: shipmentList.some(hasAct),
      }
    : null;
  const showSteps = steps ? !Object.values(steps).every(Boolean) : false;
  const openedAt = profile.data?.cabinet?.openedAt ?? profile.data?.contractAcceptedAt ?? null;

  return (
    <div className={cabinet.page}>
      <ActBanner settlement={readySettlement} />
      {showSteps && steps ? (
        <FirstSteps state={steps} openedAt={openedAt ? dayLabel(tashkentDate(Date.parse(openedAt))) : null} contractVersion={profile.data?.contractVersion ?? null} />
      ) : null}

      {dashboard.isError && !dashboard.data ? (
        <section className={cabinet.card} aria-labelledby="wc-home-error">
          <h2 id="wc-home-error" className={styles.failTitle}>{t('wc.home.error.title')}</h2>
          <div className={styles.failRow} role="alert">
            <span className={styles.failIcon} aria-hidden><CircleX /></span>
            <span className={styles.failText}>
              <span>{t('wc.home.error.heading')}</span>
              <span>{t('wc.home.error.text')}</span>
            </span>
            <button type="button" className={cabinet.smallButton} onClick={() => void dashboard.refetch()}>
              <RefreshCw aria-hidden />
              {t('loadError.retry')}
            </button>
          </div>
        </section>
      ) : (
        <div className={styles.row}>
          <div className={styles.left}>
            <StockCard totals={dashboard.data?.stockTotals ?? null} asOf={asOf} soldAmount={soldAmount} incomingNumbers={incomingNumbers} />
            {rows ? <OutOfStockBanners rows={rows} shipments={shipmentList ?? []} canRequest={canRequest} /> : null}
          </div>
          <div className={styles.right}>
            <MoneyCard
              money={dashboard.data?.money ?? null}
              hasSales={(dashboard.data?.stockTotals.sold ?? 0) > 0}
              bankAccount={profile.data?.bankAccount}
              settlements={settlements.data ?? []}
            />
          </div>
        </div>
      )}

      {dashboard.isError && !dashboard.data ? null : (
        <ProductsCard rows={rows} others={others} categories={categories} asOf={asOf} phone={phone} canRequest={canRequest} />
      )}
      <ShipmentsCard shipments={recent} failed={shipments.isError} phone={phone} compact={compact && !phone} canRequest={canRequest} />

      {canRequest ? (
        <PageActionBar>
          <Link to="/wholesaler/shipments/new" className={cabinet.barPrimary}>
            <PackagePlus aria-hidden />
            {t('wc.home.products.request')}
          </Link>
        </PageActionBar>
      ) : null}
    </div>
  );
}
