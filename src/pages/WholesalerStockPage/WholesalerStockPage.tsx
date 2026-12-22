import { Download, PackagePlus, RefreshCw, Warehouse } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { inheritedFlag } from '../../features/adminProducts/model/productForm';
import { usePublicCategoriesQuery } from '../../features/categories/api/categoryQueries';
import type { Category } from '../../features/categories/model/categoryTypes';
import {
  useAllCabinetShipmentsQuery,
  useCabinetDashboardQuery,
  useCabinetProductsQuery,
  useCabinetProfileQuery,
  useStockLotsQuery,
} from '../../features/wholesalerCabinet/api/cabinetQueries';
import {
  useStockDefectsQuery, useStockInProgressQuery, useStockMovementsQuery,
} from '../../features/wholesalerCabinet/api/stockQueries';
import { canDeclareShipments } from '../../features/wholesalerCabinet/lib/cabinetGate';
import { stockSectionOf } from '../../features/wholesalerCabinet/lib/cabinetPaths';
import { httpStatus } from '../../features/wholesalerCabinet/lib/httpStatus';
import { EMPTY_TOTALS } from '../../features/wholesalerCabinet/lib/panelStats';
import type { StockLotView, StockMovement } from '../../features/wholesalerCabinet/model/stockTypes';
import cabinet from '../../features/wholesalerCabinet/ui/cabinet.module.css';
import { LotReturnRequestDialog } from '../../features/wholesalerCabinet/ui/LotReturnRequestDialog';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDate } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { LoadError } from '../../shared/ui/LoadError/LoadError';
import { PageActionBar } from '../../shared/ui/PageActionBar/PageActionBar';
import { usePageBack } from '../../shared/ui/PageHeader/pageTitle';
import { DefectsSection } from './components/DefectsSection';
import { LotsSection } from './components/LotsSection';
import { MovementsSection, type MovementFilters } from './components/MovementsSection';
import { SkuSection } from './components/SkuSection';
import { StockBanners } from './components/StockBanners';
import { SlowStock } from './components/SlowStock';
import { CsvDialog, LotDialog, SourceDialog } from './components/StockDialogs';
import { Kpis, SectionHead, type KpiView } from './components/StockParts';
import { StockSections } from './components/StockSections';
import {
  barcodeOf, incomingSummary, isEmptyStock, lotRows, movementRange, returningSummary, skuRows, type LotRow, type SkuChip,
} from './model/stockView';
import styles from './WholesalerStockPage.module.css';

const SHIP_PATH = '/wholesaler/shipments/new';
/** Taklif endpointi backendda yo'q — blok yashiriladi (sahifa yiqilmaydi). */
const MISSING = new Set([404, 405, 501]);
const missing = (query: { isError: boolean; error: unknown }) => query.isError && MISSING.has(httpStatus(query.error) ?? 0);
const flatCategories = (items: readonly Category[]): Category[] => items.flatMap((item) => [item, ...flatCategories(item.children)]);

/**
 * «Qoldiq» sahifasi: ikki bo'lim — umumiy ko'rinish (`/wholesaler/stock`) va «Sekin sotilayotgan»
 * (`/wholesaler/stock/stale-lots`, optovik-sekin №253); tepada bo'lim tablari.
 */
export default function WholesalerStockPage() {
  const section = stockSectionOf(useLocation().pathname);
  // Tab — ichki sahifa emas: sarlavhada «‹ Qoldiq» chiqmaydi (FE-41 bo'lim tablari kabi).
  usePageBack(section === 'stock' ? null : 'none');
  if (section === 'slow') {
    return (
      <div className={cabinet.page} data-testid="stock-slow-page">
        <StockSections section="slow" />
        <SlowStock />
      </div>
    );
  }
  return <StockOverview />;
}

/**
 * Optovik qoldig'i (optovik-qoldiq, sahifalar-royxati №241, BE-30 TC2 «panel = ombor»): `GET /wholesaler/dashboard`
 * (SKU qoldig'i), postavkalar (omborga kelmoqda), taklif §8 partiyalar va §9 harakatlar jurnali, brak, jarayondagi
 * qaytish/qabul. Taklif endpointlari 404 bo'lsa — tegishli blok yashiriladi yoki «—».
 */
function StockOverview() {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const dashboard = useCabinetDashboardQuery();
  const shipments = useAllCabinetShipmentsQuery();
  const products = useCabinetProductsQuery();
  const profile = useCabinetProfileQuery();
  const categories = usePublicCategoriesQuery();
  const lots = useStockLotsQuery();
  const inProgress = useStockInProgressQuery();
  const defects = useStockDefectsQuery();

  const [filters, setFilters] = useState<MovementFilters>({ type: '', productId: '', period: 'today' });
  const today = tashkentDate();
  const range = useMemo(() => movementRange(filters.period, today), [filters.period, today]);
  const movements = useStockMovementsQuery(range);

  const [skuProduct, setSkuProduct] = useState('');
  const [chip, setChip] = useState<SkuChip | null>(null);
  const [lotOpen, setLotOpen] = useState<LotRow | null>(null);
  const [moveOpen, setMoveOpen] = useState<StockMovement | null>(null);
  const [csvOpen, setCsvOpen] = useState(false);
  const [requestLot, setRequestLot] = useState<StockLotView | null>(null);
  const retry = useCallback(() => void dashboard.refetch(), [dashboard]);

  // «Real vaqtda · 14:37»: oxirgi javob vaqti; yuklanish/xatoda — sahifa ochilgan vaqt (holatlar 1.6 / 1.7).
  const [openedAt] = useState(() => Date.now());
  const asOf = tashkentClock(dashboard.dataUpdatedAt || dashboard.errorUpdatedAt || openedAt);
  const shipmentList = shipments.data?.items ?? [];
  const progress = inProgress.data ?? null;
  const defectData = defects.data ?? null;
  const lotList: StockLotView[] = lots.data ?? [];
  const rows = skuRows(dashboard.data?.stock ?? [], shipmentList, progress, defectData);
  const totals = dashboard.data?.stockTotals ?? EMPTY_TOTALS;
  const approved = products.data ? products.data.some((product) => product.status === 'ACTIVE') : true;
  const canRequest = (!profile.data || canDeclareShipments(profile.data)) && approved;

  // Mahsulot rasmi, toifa nomi va muddat kuzatilishi (BAD, kosmetika, oziq-ovqat — toifadan).
  const productInfo = useMemo(() => {
    const tree = categories.data ?? [];
    const names = new Map(flatCategories(tree).map((item) => [item.id, item.name]));
    return new Map((products.data ?? []).map((product) => [product.id, {
      image: product.imageUrl ?? product.images[0] ?? null,
      category: product.categoryId ? names.get(product.categoryId) ?? null : null,
      tracked: product.categoryId && tree.length ? inheritedFlag(tree, product.categoryId, 'expiryTracked').value : null,
    }]));
  }, [categories.data, products.data]);
  const images = useMemo(() => new Map([...productInfo.entries()].map(([id, info]) => [id, info.image])), [productInfo]);
  const tracked = (productId: string) => productInfo.get(productId)?.tracked ?? lotList.some((lot) => lot.productId === productId && lot.expiryDate !== null);
  const untracked = rows.filter((row) => !tracked(row.productId)).length;

  const topRow = (
    <div className={styles.topRow}>
      <span className={styles.live}><RefreshCw aria-hidden />{t('wc.stock.live')}<span>{asOf}</span></span>
      <span className={styles.topActions}>
        <button
          type="button"
          className={cabinet.button}
          onClick={() => { if (dashboard.data) setCsvOpen(true); }}
          aria-disabled={!dashboard.data || undefined}
          data-testid="stock-csv"
        >
          <Download aria-hidden />{t(phone ? 'wc.stock.csvShort' : 'wc.stock.csv')}
        </button>
        {phone || !canRequest ? null : <Link className={cabinet.primary} to={SHIP_PATH}><PackagePlus aria-hidden />{t('wc.stock.ship')}</Link>}
      </span>
    </div>
  );
  const actionBar = canRequest ? (
    <PageActionBar>
      <Link className={cabinet.barPrimary} to={SHIP_PATH}><PackagePlus aria-hidden />{t('wc.stock.ship')}</Link>
    </PageActionBar>
  ) : null;

  // ── Yuklanish (holatlar 1.6 / 3.4): sarlavhalar va amallar joyida, sonlar va qatorlar skelet. ──
  if (dashboard.isPending) {
    return (
      <div className={cabinet.page} aria-busy data-testid="stock-loading">
        <StockSections section="stock" />
        {topRow}
        <Kpis items={null} />
        <LoadingSection
          id="stock-load-sku"
          title={t('wc.stock.loadingSku')}
          columns={[t('wc.stock.sku.product'), t('wc.stock.col.onHand'), t('wc.stock.col.reservedShort'), t('wc.stock.col.available'), t('wc.stock.col.returning'), t('wc.stock.col.defect')]}
          endFrom={1}
          rows={4}
          phone={phone}
        />
        <LoadingSection
          id="stock-load-moves"
          title={t('wc.stock.loadingMoves')}
          columns={[t('wc.stock.moves.time'), t('wc.stock.moves.action'), t('wc.stock.moves.product'), t('wc.stock.moves.quantity')]}
          endFrom={3}
          rows={3}
          phone={phone}
        />
      </div>
    );
  }

  // ── Xato (holatlar 1.7 / 3.5): 60 soniyadan keyin o'zi qayta urinadi. ──
  if (dashboard.isError && !dashboard.data) {
    return (
      <div className={cabinet.page} data-testid="stock-error">
        <StockSections section="stock" />
        {topRow}
        <div className={styles.stateCard}>
          <LoadError error={dashboard.error} onRetry={retry} heading={t('wc.stock.error.title')} body={t('wc.stock.error.text')} />
        </div>
      </div>
    );
  }

  const incoming = incomingSummary(shipmentList);
  const returning = returningSummary(progress);
  const kpis: KpiView[] = [
    {
      label: t('wc.stock.kpi.onHand'), value: totals.onHand,
      sub: totals.onHand > 0 ? t('wc.stock.kpi.onHandSub', { available: totals.available, reserved: totals.reserved }) : t('wc.stock.kpi.onHandEmpty'),
    },
    {
      label: t('wc.stock.kpi.incoming'), value: totals.inTransit,
      sub: incoming.numbers.length ? t('wc.stock.kpi.incomingSub', { count: incoming.numbers.length, numbers: incoming.numbers.join(', ') }) : t('wc.stock.kpi.incomingEmpty'),
    },
    {
      label: t('wc.stock.kpi.returning'),
      value: returning ? returning.sorting + returning.atCourier : missing(inProgress) ? null : 0,
      sub: returning && returning.sorting + returning.atCourier > 0
        ? t('wc.stock.kpi.returningSub', { sorting: returning.sorting, courier: returning.atCourier })
        : missing(inProgress) ? t('wc.stock.kpi.returningUnknown') : t('wc.stock.dash'),
    },
    {
      label: t('wc.stock.kpi.defect'), value: totals.defective,
      sub: totals.defective > 0
        ? defectData?.returnAct ? t('wc.stock.kpi.defectSub', { act: defectData.returnAct.number }) : t('wc.stock.kpi.defectSubNoAct')
        : t('wc.stock.dash'),
    },
  ];

  // ── Bo'sh (holatlar 1.1 / 3.3): omborda ham, yo'lda ham tovar yo'q. ──
  if (isEmptyStock(totals, rows)) {
    return (
      <div className={cabinet.page} data-testid="stock-empty">
        <StockSections section="stock" />
        {phone ? null : <Kpis items={kpis} />}
        <div className={styles.stateCard}>
          <div className={styles.emptyState}>
            <span className={styles.emptyIcon} aria-hidden><Warehouse /></span>
            <p>{t('wc.stock.empty.title')}</p>
            <p>{t(phone ? 'wc.stock.empty.textShort' : 'wc.stock.empty.text')}</p>
            {phone || !canRequest ? null : (
              <div><Link className={cabinet.primary} to={SHIP_PATH}><PackagePlus aria-hidden />{t('wc.stock.ship')}</Link></div>
            )}
          </div>
        </div>
        {actionBar}
      </div>
    );
  }

  const lotTable = lotRows(lotList, progress?.receiving ?? [], today);
  const openLot = lotOpen;
  const openRow = openLot ? rows.find((row) => row.productId === openLot.productId) : undefined;
  const productOptions = rows.map((row) => ({ value: row.productId, label: row.name }));

  return (
    <div className={cabinet.page} data-testid="stock-page">
      <StockSections section="stock" />
      {topRow}
      <Kpis items={kpis} />
      <StockBanners rows={rows} shipments={shipmentList} inProgress={progress} lots={lotList} onReturnRequest={setRequestLot} />
      <SkuSection
        rows={rows}
        lots={lotList}
        images={images}
        asOf={asOf}
        phone={phone}
        productId={skuProduct}
        chip={chip}
        onProduct={setSkuProduct}
        onChip={setChip}
      />
      {missing(lots) ? null : <LotsSection rows={lotTable} untracked={untracked} phone={phone} onOpen={setLotOpen} />}
      {defectData && defectData.items.length ? <DefectsSection defects={defectData} /> : null}
      {missing(movements) ? null : (
        <MovementsSection
          page={movements.data}
          loading={movements.isPending}
          filters={filters}
          products={productOptions}
          phone={phone}
          onFilters={setFilters}
          onOpen={setMoveOpen}
        />
      )}
      {actionBar}

      <LotDialog
        row={openLot}
        shipment={openLot ? shipmentList.find((item) => item.id === openLot.shipmentId) ?? null : null}
        barcode={openLot ? barcodeOf(openLot.productId, shipmentList) : null}
        category={openLot ? productInfo.get(openLot.productId)?.category ?? null : null}
        reserved={openRow?.reserved ?? 0}
        lots={lotList}
        onClose={() => setLotOpen(null)}
      />
      <SourceDialog movement={moveOpen} returnAct={defectData?.returnAct?.number ?? null} onClose={() => setMoveOpen(null)} />
      <CsvDialog open={csvOpen} rows={rows} asOf={asOf} movesAvailable={!missing(movements)} period={filters.period} onClose={() => setCsvOpen(false)} />
      <LotReturnRequestDialog lot={requestLot} onClose={() => setRequestLot(null)} />
    </div>
  );
}

interface LoadingSectionProps {
  id: string;
  title: string;
  columns: readonly string[];
  /** Shu ustundan boshlab sarlavha o'ngga tekislanadi (raqamli ustunlar). */
  endFrom: number;
  rows: number;
  phone: boolean;
}

/** Yuklanayotgan bo'lim (holatlar 1.6 / 3.4): sarlavha, «Yuklanmoqda…» va skelet qatorlar (telefonda — faqat yozuv). */
function LoadingSection({ id, title, columns, endFrom, rows, phone }: LoadingSectionProps) {
  const { t } = useTranslation();
  return (
    <section className={cabinet.card} aria-labelledby={id}>
      <SectionHead id={id} title={title} />
      <p className={styles.loading}><span className={styles.spinner} aria-hidden />{t('wc.stock.loading')}</p>
      {phone ? (
        <ul className={styles.skeletonList} aria-hidden>
          {[0, 1, 2].map((row) => (
            <li key={row}>
              <span><span className={styles.bar} style={{ width: 150, height: 14 }} /><span className={styles.bar} data-pill /></span>
              <span className={styles.bar} style={{ width: 200 }} />
            </li>
          ))}
        </ul>
      ) : (
        <div className={cabinet.tableWrap} aria-hidden>
          <table className={`${cabinet.table} ${styles.grid}`}>
            <caption className={cabinet.visuallyHidden}>{t('wc.stock.loadingCaption', { title })}</caption>
            <thead>
              <tr>{columns.map((column, index) => <th key={column} scope="col" data-end={index >= endFrom || undefined}>{column}</th>)}</tr>
            </thead>
            <tbody>
              {Array.from({ length: rows }, (_, row) => (
                <tr key={row}>
                  {columns.map((column, index) => (
                    <td key={column}><span className={styles.bar} style={{ width: index === 0 ? 150 : 90 }} /></td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
