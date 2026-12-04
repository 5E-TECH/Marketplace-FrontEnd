import { App } from 'antd';
import { ChevronRight, CircleX, Package, PackagePlus, Pencil, SearchX } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { inheritedFlag } from '../../features/adminProducts/model/productForm';
import { usePublicCategoriesQuery } from '../../features/categories/api/categoryQueries';
import type { Category } from '../../features/categories/model/categoryTypes';
import {
  useAllCabinetShipmentsQuery,
  useCabinetDashboardQuery,
  useCabinetDocumentsQuery,
  useCabinetPricingQuery,
  useCabinetProductQuery,
  useProductReturnsQuery,
  useProductSalesQuery,
  useStockLotsQuery,
} from '../../features/wholesalerCabinet/api/cabinetQueries';
import { httpStatus } from '../../features/wholesalerCabinet/lib/httpStatus';
import { sentence } from '../../features/wholesalerCabinet/lib/sentence';
import type { CabinetProduct } from '../../features/wholesalerCabinet/model/cabinetTypes';
import cabinet from '../../features/wholesalerCabinet/ui/cabinet.module.css';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { tashkentDate, tashkentDateTime, tashkentDay } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { LoadError } from '../../shared/ui/LoadError/LoadError';
import { formatMoney } from '../../shared/ui/MoneyText/formatMoney';
import { PageActionBar } from '../../shared/ui/PageActionBar/PageActionBar';
import { usePageTitle } from '../../shared/ui/PageHeader/pageTitle';
import { RejectReasonDialog } from '../WholesalerProductsPage/components/ProductDialogs';
import { ShipDialog, Stage2Dialog } from './components/CardDialogs';
import { PriceSection, ReturnsSection, SalesSection, SectionLoading, StockSection, type PriceView, type SalesView } from './components/CardSections';
import { DocsSection } from './components/DocsSection';
import { ExpiryBanner, LotsTable } from './components/ExpiryBlock';
import { StatusCard, type CardStep } from './components/StatusCard';
import {
  activeLot, cardPhase, cardStock, cm, defectLot, kg, periodRange, SALES_PERIODS, shipmentFacts, soldOut, stepStates, withdrawnLot,
  type CardPhase, type SalesPeriod,
} from './model/cardModel';
import styles from './WholesalerProductPage.module.css';

const flatCategories = (items: readonly Category[]): Category[] => items.flatMap((item) => [item, ...flatCategories(item.children)]);
const newOfferPath = (id: string) => `/wholesaler/products/new?from=${encodeURIComponent(id)}`;
const NOT_FOUND = new Set([403, 404]);

/** Yuklanish (holatlar 1.8): sarlavhalar darhol, bloklar skelet. */
function CardSkeleton() {
  const { t } = useTranslation();
  return (
    <div className={styles.page} aria-busy data-testid="product-card-loading">
      <section className={cabinet.card}>
        <div className={cabinet.cardTitle}><h2>{t('wc.card.product')}</h2></div>
        <p className={styles.loading}><span className={styles.spinner} aria-hidden />{t('wc.card.loading')}</p>
        <div className={styles.skelRow} aria-hidden>
          <span className={`${cabinet.skeleton} ${styles.skelThumb}`} />
          <span className={styles.skelLines}>
            <span className={`${cabinet.skeleton} ${styles.bar}`} style={{ width: 220, height: 18 }} />
            <span className={`${cabinet.skeleton} ${styles.bar}`} style={{ width: 160 }} />
          </span>
        </div>
      </section>
      <div className={styles.columns}>
        <div className={styles.left}>
          <section className={cabinet.card} data-order="price"><div className={cabinet.cardTitle}><h2>{t('wc.card.price')}</h2></div><SectionLoading lines={4} /></section>
        </div>
        <div className={styles.right} data-narrow>
          <section className={cabinet.card} data-order="stock"><div className={cabinet.cardTitle}><h2>{t('wc.card.stock.title')}</h2></div><SectionLoading /></section>
          <section className={cabinet.card} data-order="sales"><div className={cabinet.cardTitle}><h2>{t('wc.card.sales.title')}</h2></div><SectionLoading lines={2} /></section>
        </div>
      </div>
    </div>
  );
}

/**
 * Mahsulot kartasi (optovik-mahsulot-karta, OPT-2/OPT-5): `GET /wholesaler/products/{id}` + narx hisobi (NRX-2),
 * panel qoldig'i, postavkalar va sertifikatlar; sotuv, qaytganlar va partiyalar — taklif §7–§8.
 */
export default function WholesalerProductPage() {
  const { productId = '' } = useParams();
  const { t } = useTranslation();
  const query = useCabinetProductQuery(productId);
  usePageTitle(query.data?.name ?? null);

  if (query.isPending) return <CardSkeleton />;
  if (!query.data) {
    if (NOT_FOUND.has(httpStatus(query.error) ?? 0)) {
      return (
        <section className={cabinet.card} data-testid="product-not-found">
          <div className={cabinet.empty}>
            <SearchX aria-hidden />
            <strong>{t('wc.card.notFound')}</strong>
            <p>{t('wc.card.notFoundText')}</p>
            <div className={cabinet.emptyActions}><Link className={cabinet.button} to="/wholesaler/products">{t('wc.card.backToList')}</Link></div>
          </div>
        </section>
      );
    }
    return <LoadError error={query.error} onRetry={() => void query.refetch()} heading={t('wc.card.errorTitle')} body={t('wc.card.errorText')} />;
  }
  return <ProductCard product={query.data} />;
}

function ProductCard({ product }: { product: CabinetProduct }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const navigate = useNavigate();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const phase: CardPhase = cardPhase(product);
  const open = phase === 'active' || phase === 'suspended';

  const categories = usePublicCategoriesQuery();
  const dashboard = useCabinetDashboardQuery();
  const shipments = useAllCabinetShipmentsQuery();
  const documents = useCabinetDocumentsQuery();
  const priceReady = product.basePrice !== null && product.weightGrams !== null && phase !== 'rejected';
  const pricing = useCabinetPricingQuery(product.id, undefined, priceReady);
  const [period, setPeriod] = useState<SalesPeriod>(SALES_PERIODS[0]);
  const range = useMemo(() => periodRange(period, tashkentDate()), [period]);
  const sales = useProductSalesQuery(product.id, range, open);
  const returns = useProductReturnsQuery(product.id, open);
  const lots = useStockLotsQuery(product.id, open);

  const [shipOpen, setShipOpen] = useState(false);
  const [stage2Open, setStage2Open] = useState(false);
  const [reasonOpen, setReasonOpen] = useState(false);

  const tree = categories.data ?? [];
  const category = flatCategories(tree).find((item) => item.id === product.categoryId);
  const categoryName = category?.name ?? t('wc.card.noCategory');
  const isBad = product.categoryId ? inheritedFlag(tree, product.categoryId, 'isBad').value : false;
  const expiryTracked = product.categoryId ? inheritedFlag(tree, product.categoryId, 'expiryTracked').value : false;

  const stock = cardStock(dashboard.data?.stock.find((row) => row.productId === product.id));
  const facts = shipmentFacts(shipments.data?.items ?? [], product.id);
  const everReceived = facts.first !== null;
  const isSoldOut = soldOut(phase, stock, everReceived);
  const lotList = lots.data ?? [];
  const withdrawn = withdrawnLot(lotList);
  const returnItems = returns.data?.items ?? null;
  const returning = returnItems
    ? {
      warehouse: returnItems.filter((item) => item.state === 'SORTING').reduce((total, item) => total + item.quantity, 0),
      courier: returnItems.filter((item) => item.state === 'AT_COURIER').reduce((total, item) => total + item.quantity, 0),
    }
    : null;
  const approvedAt = product.approvedPrice !== null ? product.statusChangedAt ?? null : null;
  const base = product.basePrice === null ? '—' : formatMoney(product.basePrice);

  // ── Holat kartasi ──
  const meta = phase === 'rejected'
    ? [categoryName, isBad ? t('wc.card.bad') : null]
    : [
      categoryName,
      isBad ? t('wc.card.bad') : null,
      product.weightGrams ? t('wc.card.kg', { value: kg(product.weightGrams) }) : null,
      facts.barcode ? t('wc.card.barcode', { code: facts.barcode })
        : product.lengthMm && product.widthMm && product.heightMm ? t('wc.card.dims', { l: cm(product.lengthMm), w: cm(product.widthMm), h: cm(product.heightMm) }) : null,
    ];
  const changedAt = product.statusChangedAt ?? product.updatedAt;
  const line = phase === 'review' ? t('wc.card.line.sent', { time: tashkentDateTime(product.submittedAt ?? product.createdAt), amount: base })
    : phase === 'rejected' ? t('wc.card.line.rejected', { time: tashkentDateTime(changedAt), amount: base })
      : phase === 'suspended' ? t('wc.card.line.suspended', { time: tashkentDateTime(changedAt) })
        : phase === 'draft' ? t('wc.card.line.draft', { amount: base })
          : isSoldOut ? t('wc.card.line.base', { amount: base })
            : !everReceived && stock.onHand === 0 ? t('wc.card.line.noStock')
              : t('wc.card.line.onSale', { date: tashkentDay(changedAt), amount: base });

  const states = stepStates({ phase, approvedPrice: product.approvedPrice, stock, everReceived });
  const recommended = pricing.data?.calculation.recommended;
  const dash = '—';
  const steps: CardStep[] = [
    {
      key: 'moderation', state: states.moderation,
      text: phase === 'review' ? t('wc.card.mod.review', { time: tashkentDateTime(product.submittedAt ?? product.createdAt) })
        : phase === 'rejected' ? t('wc.card.mod.rejected', { time: tashkentDateTime(changedAt) })
          : phase === 'draft' ? t('wc.card.mod.draft')
            : product.createdByRole && product.createdByRole !== 'WHOLESALER' ? t('wc.card.mod.approvedAdmin') : t('wc.card.mod.approved'),
    },
    {
      key: 'price', state: states.price,
      text: phase === 'rejected' ? dash
        : product.approvedPrice !== null
          ? approvedAt ? t('wc.card.priceStep.approved', { amount: formatMoney(product.approvedPrice), date: tashkentDay(approvedAt) }) : t('wc.panel.sum', { amount: formatMoney(product.approvedPrice) })
          : recommended ? t('wc.card.priceStep.recommended', { amount: formatMoney(recommended) }) : t('wc.card.priceStep.pending'),
    },
    {
      key: 'stock', state: states.stock,
      text: phase === 'rejected' ? dash
        : phase === 'draft' || phase === 'review' ? t('wc.card.stockStep.afterApproval')
          : phase === 'suspended' ? t('wc.card.stockStep.onHand', { count: stock.onHand })
            : facts.first ? t('wc.card.stockStep.first', { number: facts.first.number, date: tashkentDay(facts.first.receivedAt ?? facts.first.createdAt) })
              : facts.awaiting ? t('wc.card.stockStep.coming', { number: facts.awaiting.number, when: tashkentDay(`${facts.awaiting.expectedAt}T12:00:00+05:00`) })
                : t('wc.card.stockStep.send'),
    },
    {
      key: 'sale', state: states.sale,
      text: phase === 'rejected' ? dash
        : phase === 'draft' || phase === 'review' ? t('wc.card.saleStep.afterStock')
          : phase === 'suspended' ? t('wc.card.saleStep.suspended', { time: tashkentDateTime(changedAt) })
            : isSoldOut ? t('wc.card.saleStep.empty')
              : states.sale === 'current' ? t('wc.card.saleStep.onSale', { date: tashkentDay(changedAt) })
                : t('wc.card.saleStep.afterReceive'),
    },
  ];
  const status = product.isBlocked ? 'BLOCKED' : product.status === 'OUT_OF_STOCK' ? 'ACTIVE' : product.status === 'ARCHIVED' ? 'BLOCKED' : product.status;

  // ── Bo'limlar ──
  const priceView: PriceView = !priceReady ? { kind: 'none' }
    : pricing.data ? { kind: 'ready', pricing: pricing.data }
      : pricing.isError ? { kind: 'failed', retry: () => void pricing.refetch() } : { kind: 'loading' };
  const panelRow = dashboard.data?.stock.find((row) => row.productId === product.id);
  const salesView: SalesView = !open ? { kind: 'empty' }
    : sales.data ? (sales.data.orders === 0 && sales.data.lifetime.units === 0 ? { kind: 'empty' } : { kind: 'ready', sales: sales.data })
      : sales.isError
        ? httpStatus(sales.error) === 404 || httpStatus(sales.error) === 405 || httpStatus(sales.error) === 501
          ? panelRow && (panelRow.sold || panelRow.outForDelivery) ? { kind: 'panel', sold: panelRow.sold, outForDelivery: panelRow.outForDelivery, basePrice: product.basePrice } : { kind: 'empty' }
          : { kind: 'failed', retry: () => void sales.refetch() }
        : { kind: 'loading' };
  const stockEmpty = phase === 'draft' || phase === 'review' ? t('wc.card.stock.emptyPending')
    : phase === 'active' && !everReceived && stock.onHand === 0 && stock.inTransit === 0 ? t('wc.card.stock.emptyActive') : null;
  const certs = (documents.data ?? []).filter((item) => item.kind === 'CERTIFICATE' && item.productId === product.id);
  const showReturns = open && returns.data !== undefined && (returns.data.items.length > 0 || stock.defective > 0 || everReceived);
  const pendingLayout = !open;

  const onShipped = (number: string) => {
    setShipOpen(false);
    notification.success({ title: t('wc.card.shipDialog.sent', { number }), description: t('wc.card.shipDialog.sentText'), placement: phone ? 'top' : 'bottomRight', duration: 5 });
  };

  // ── Rad etilgan (holatlar 1.2, telefon 3.1): faqat holat kartasi va sabab. ──
  if (phase === 'rejected') {
    const reason = product.moderationNote ? sentence(product.moderationNote) : t('wc.products.rej.noReason');
    return (
      <div className={styles.page}>
        <StatusCard
          imageUrl={product.imageUrl ?? product.images[0] ?? null}
          meta={meta.filter(Boolean).join(' · ')}
          status="REJECTED"
          soldOut={false}
          line={line}
          steps={steps}
          actions={{ changePrice: false, ship: false, fixPath: newOfferPath(product.id) }}
          phone={phone}
          onChangePrice={() => undefined}
          onShip={() => undefined}
        />
        <div className={cabinet.banner} data-tone="danger" role="status" data-testid="rejected-banner">
          <div className={cabinet.bannerBody}>
            <CircleX aria-hidden />
            <div>
              <p className={cabinet.bannerTitle}>{t(phone ? 'wc.card.rejected.titleShort' : 'wc.card.rejected.title', { time: tashkentDateTime(changedAt) })}</p>
              <p className={cabinet.bannerText}>{phone ? t('wc.card.rejected.textShort', { reason }) : t('wc.card.rejected.text', { reason })}</p>
              {phone ? null : <button type="button" className={styles.bannerLink} onClick={() => setReasonOpen(true)}>{t('wc.card.rejected.open')}<ChevronRight aria-hidden /></button>}
            </div>
          </div>
        </div>
        <PageActionBar>
          <Link className={cabinet.barPrimary} to={newOfferPath(product.id)}><Pencil aria-hidden />{t('wc.card.fixShort')}</Link>
        </PageActionBar>
        <RejectReasonDialog product={reasonOpen ? product : null} category={categoryName} onClose={() => setReasonOpen(false)} onFix={() => void navigate(newOfferPath(product.id))} />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <StatusCard
        imageUrl={product.imageUrl ?? product.images[0] ?? null}
        meta={meta.filter(Boolean).join(' · ')}
        status={status}
        soldOut={isSoldOut}
        line={line}
        steps={steps}
        actions={{ changePrice: open, ship: phase === 'active', fixPath: null }}
        phone={phone}
        onChangePrice={() => setStage2Open(true)}
        onShip={() => setShipOpen(true)}
      />

      {phase === 'suspended' ? (
        <div className={cabinet.banner} data-tone="danger" role="status" data-testid="suspended-banner">
          <div className={cabinet.bannerBody}>
            <CircleX aria-hidden />
            <div>
              <p className={cabinet.bannerTitle}>{t('wc.card.suspended.title')}</p>
              <p className={cabinet.bannerText}>{t('wc.card.suspended.text', { time: tashkentDateTime(changedAt), reason: product.blockReason ?? t('wc.card.suspended.noReason') })}</p>
            </div>
          </div>
        </div>
      ) : null}
      {isSoldOut ? (
        <div className={cabinet.banner} data-tone="warning" role="status" data-testid="soldout-banner">
          <div className={cabinet.bannerBody}>
            <Package aria-hidden />
            <div>
              <p className={cabinet.bannerTitle}>{t('wc.card.empty.title')}</p>
              <p className={cabinet.bannerText}>
                {[
                  stock.onHand > 0 ? t('wc.card.empty.reserved', { count: stock.onHand }) : t('wc.card.empty.none'),
                  facts.awaiting ? t('wc.card.empty.coming', { number: facts.awaiting.number, count: stock.inTransit }) : t('wc.card.empty.send'),
                ].join(' ')}
              </p>
              {facts.awaiting ? (
                <Link className={styles.bannerLink} to={`/wholesaler/shipments/${encodeURIComponent(facts.awaiting.id)}`}>{t('wc.card.empty.open', { number: facts.awaiting.number })}<ChevronRight aria-hidden /></Link>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
      {withdrawn ? <ExpiryBanner lot={withdrawn} /> : null}

      <div className={styles.columns}>
        <div className={styles.left}>
          <PriceSection view={priceView} approvedAt={approvedAt} maxSalePrice={product.maxSalePrice ?? null} />
          {pendingLayout ? null : <SalesSection view={salesView} period={period} onPeriod={setPeriod} />}
          {showReturns && returns.data ? <ReturnsSection items={returns.data.items} defective={returns.data.defective || stock.defective} /> : null}
        </div>
        <div className={styles.right} data-narrow={pendingLayout || undefined}>
          {expiryTracked && lotList.some((lot) => lot.expiryDate) ? <LotsTable lots={lotList} /> : null}
          <StockSection
            stock={stock}
            updatedAt={dashboard.dataUpdatedAt}
            awaiting={facts.awaiting}
            returning={returning}
            lot={activeLot(lotList)}
            defectLot={defectLot(lotList)}
            emptyText={stockEmpty}
            loading={dashboard.isPending}
          />
          {pendingLayout ? <SalesSection view={{ kind: 'empty' }} period={period} onPeriod={setPeriod} /> : null}
          <DocsSection productId={product.id} productName={product.name} documents={certs} loading={documents.isPending} canAdd={phase !== 'draft'} />
        </div>
      </div>

      {phase === 'active' ? (
        <PageActionBar>
          <button type="button" className={cabinet.barPrimary} onClick={() => setShipOpen(true)}><PackagePlus aria-hidden />{t('wc.card.ship')}</button>
        </PageActionBar>
      ) : null}

      <ShipDialog
        open={shipOpen}
        product={{ id: product.id, name: product.name, barcode: facts.barcode }}
        category={categoryName}
        expiryTracked={expiryTracked}
        phone={phone}
        onClose={() => setShipOpen(false)}
        onSent={(shipment) => onShipped(shipment.number)}
      />
      <Stage2Dialog open={stage2Open} onClose={() => setStage2Open(false)} />
    </div>
  );
}

