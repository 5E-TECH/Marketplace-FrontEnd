import { ChevronDown, ChevronRight, CircleAlert, CircleCheck, CircleMinus, CircleX, Clock4, Info, TriangleAlert, Undo2, type LucideIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { deliveryModeOf } from '../../../features/wholesalerCabinet/lib/deliveryMode';
import type { CabinetPricing, CabinetShipment, ProductReturn, ProductSales, StockLot } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { PricingBreakdown } from '../../../features/wholesalerCabinet/ui/PricingBreakdown';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDate, tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import { Badge, type BadgeTone } from '../../../shared/ui/Badge/Badge';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import { STATUS_FAMILIES, statusKey } from '../../../shared/ui/StatusBadge/statusConfig';
import type { CardStock, SalesPeriod } from '../model/cardModel';
import { periodLabel, periodRange, SALES_PERIODS } from '../model/cardModel';
import styles from '../WholesalerProductPage.module.css';

/** Karta bo'limi: sarlavha, izoh, o'ngda yorliq yoki tanlov; `order` — planshet/telefonda bitta ustun tartibi. */
export function CardSection({ title, sub, aside, order, testId, children }: { title: string; sub?: ReactNode; aside?: ReactNode; order: string; testId?: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className={cabinet.card} aria-labelledby={id} data-order={order} data-testid={testId}>
      <div className={cabinet.cardHead}>
        <div className={cabinet.cardTitle}>
          <h2 id={id}>{title}</h2>
          {sub ? <span className={cabinet.cardSub}>{sub}</span> : null}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function SectionLoading({ lines = 3 }: { lines?: number }) {
  const { t } = useTranslation();
  const widths = ['50%', '80%', '60%', '70%'];
  return (
    <>
      <p className={styles.loading}><span className={styles.spinner} aria-hidden />{t('wc.card.loading')}</p>
      <div className={styles.skelStack} aria-hidden>
        {widths.slice(0, lines).map((width, index) => <span key={width} className={`${cabinet.skeleton} ${styles.bar} ${index === 0 ? styles.barTall : ''}`} style={{ width }} />)}
      </div>
    </>
  );
}

const sum = (t: ReturnType<typeof useTranslation>['t'], amount: number) => t('wc.panel.sum', { amount: formatMoney(amount) });

// ── Narx va taqsimot ────────────────────────────────────────────────────────

export type PriceView =
  | { kind: 'loading' }
  | { kind: 'none' }
  | { kind: 'failed'; retry: () => void }
  | { kind: 'ready'; pricing: CabinetPricing };

const PRICE_ICON: Record<keyof typeof STATUS_FAMILIES.price, LucideIcon> = { GREEN: CircleCheck, YELLOW: CircleAlert, ORANGE: TriangleAlert, RED: CircleX };

/**
 * «Narx va taqsimot» (NRX-2, TC4): tasdiqlangan bo'lsa — «Tasdiqlangan narx», sana va narx holati; aks holda tizim
 * tavsiyasi «Tasdiqlanmagan» yorlig'i bilan. Raqamlar admin kalkulyatori (FE-13) bilan bir xil, tahrirsiz.
 */
export function PriceSection({ view, approvedAt, maxSalePrice }: { view: PriceView; approvedAt: string | null; maxSalePrice: number | null }) {
  const { t } = useTranslation();
  const pricing = view.kind === 'ready' ? view.pricing : null;
  const approved = pricing !== null && pricing.approvedPrice !== null;
  const mode = pricing ? t(`products.mode.${deliveryModeOf(pricing.calculation)}` as TranslationKey) : '';
  const status = pricing?.priceStatus ?? pricing?.evaluation?.status ?? null;
  const tone = status ? (STATUS_FAMILIES.price[status].tone as BadgeTone) : 'neutral';
  const sub = !pricing ? undefined : approved
    ? approvedAt ? t('wc.card.price.approvedSub', { date: tashkentDay(approvedAt), mode }) : t('wc.card.price.approvedSubNoDate', { mode })
    : t('wc.card.price.systemSub');
  const aside = !pricing ? null : approved
    ? status ? <Badge tone={tone} icon={PRICE_ICON[status]}>{t('wc.card.price.badge', { status: t(statusKey('price', status)) })}</Badge> : null
    : <Badge tone="warning" icon={Clock4}>{t('wc.card.price.unapproved')}</Badge>;
  return (
    <CardSection title={t(view.kind === 'loading' ? 'wc.card.price' : 'wc.card.price.title')} sub={sub} aside={aside} order="price" testId="card-price">
      {view.kind === 'loading' ? <SectionLoading lines={4} /> : null}
      {view.kind === 'none' ? <p className={styles.empty}>{t('wc.card.price.none')}</p> : null}
      {view.kind === 'failed' ? (
        <div className={cabinet.errorBlock} role="alert">
          <strong>{t('wc.card.price.failed')}</strong>
          <button type="button" className={cabinet.smallButton} onClick={view.retry}>{t('loadError.retry')}</button>
        </div>
      ) : null}
      {pricing ? (
        <div className={styles.stack12}>
          <PricingBreakdown pricing={pricing} approved={approved} compactOnPhone />
          <p className={styles.info}>
            <Info aria-hidden />
            <span>
              {approved
                ? [t('wc.card.price.note'), maxSalePrice ? t('wc.card.price.noteMax', { amount: formatMoney(maxSalePrice) }) : null].filter(Boolean).join(' ')
                : t('wc.card.price.noteSystem')}
            </span>
          </p>
        </div>
      ) : null}
    </CardSection>
  );
}

// ── Qoldiq ──────────────────────────────────────────────────────────────────

/**
 * «Qoldiq» (panel `WholesalerStockRowDto`): sotuvda bor, omborda, bandda, omborga kelmoqda (eng yaqin postavka), qaytmoqda
 * (taklif §7), brak va faol partiya (taklif §8). Tovar hali kelmagan bo'lsa — izoh.
 */
export function StockSection({ stock, updatedAt, awaiting, returning, lot, defectLot, emptyText, loading }: {
  stock: CardStock;
  updatedAt: number;
  awaiting: CabinetShipment | null;
  returning: { warehouse: number; courier: number } | null;
  lot: StockLot | null;
  defectLot: StockLot | null;
  emptyText: string | null;
  loading: boolean;
}) {
  const { t } = useTranslation();
  const today = tashkentDate();
  if (loading) return <CardSection title={t('wc.card.stock.title')} order="stock"><SectionLoading /></CardSection>;
  if (emptyText) return <CardSection title={t('wc.card.stock.title')} order="stock" testId="card-stock"><p className={styles.empty}>{emptyText}</p></CardSection>;
  const rows: { label: string; value: string; sub?: string }[] = [
    { label: t('wc.card.stock.onHand'), value: String(stock.onHand) },
    { label: t('wc.card.stock.reserved'), value: String(stock.reserved) },
    {
      label: t('wc.card.stock.inTransit'),
      value: String(stock.inTransit),
      sub: awaiting ? t('wc.card.stockStep.coming', { number: awaiting.number, when: awaiting.expectedAt === today ? t('wc.card.stock.today') : t('wc.card.stock.on', { date: tashkentDay(`${awaiting.expectedAt}T12:00:00+05:00`) }) }) : undefined,
    },
    ...(returning ? [{
      label: t('wc.card.stock.returning'),
      value: String(returning.warehouse + returning.courier),
      sub: returning.warehouse + returning.courier ? t('wc.card.stock.returningSub', { warehouse: returning.warehouse, courier: returning.courier }) : undefined,
    }] : []),
    { label: t('wc.card.stock.defective'), value: String(stock.defective), sub: stock.defective && defectLot ? t('wc.card.stock.defectiveSub', { number: defectLot.number }) : undefined },
    ...(lot ? [{ label: t('wc.card.stock.lot'), value: lot.number, sub: t('wc.card.stock.lotSub', { date: tashkentDay(lot.receivedAt), count: lot.onHand }) }] : []),
  ];
  return (
    <CardSection title={t('wc.card.stock.title')} sub={updatedAt ? t('wc.card.stock.sub', { time: tashkentClock(updatedAt) }) : undefined} order="stock" testId="card-stock">
      <div className={styles.stack12} style={{ gap: 8 }}>
        <p className={styles.big}><span>{stock.available}</span><span>{t('wc.card.stock.available')}</span></p>
        <dl className={styles.facts}>
          {rows.map((row) => (
            <div key={row.label}>
              <dt>{row.label}</dt>
              <dd>{row.value}{row.sub ? <span>{row.sub}</span> : null}</dd>
            </div>
          ))}
        </dl>
        <Link className={cabinet.link} to="/wholesaler/stock">{t('wc.card.stock.link')}<ChevronRight aria-hidden /></Link>
      </div>
    </CardSection>
  );
}

// ── Sotuv ───────────────────────────────────────────────────────────────────

export type SalesView =
  | { kind: 'loading' }
  | { kind: 'ready'; sales: ProductSales }
  /** Taklif §7 backendda yo'q (404) — panel raqamlari (pilotdan yetkazilgan, mijozga yo'lda). */
  | { kind: 'panel'; sold: number; outForDelivery: number; basePrice: number | null }
  | { kind: 'failed'; retry: () => void }
  | { kind: 'empty' };

export function SalesSection({ view, period, onPeriod }: { view: SalesView; period: SalesPeriod; onPeriod: (period: SalesPeriod) => void }) {
  const { t } = useTranslation();
  const selectId = useId();
  const today = tashkentDate();
  const showPeriod = view.kind === 'ready' || (view.kind === 'loading' && period !== SALES_PERIODS[0]);
  const aside = showPeriod ? (
    <div className={styles.period}>
      <label htmlFor={selectId}>{t('wc.card.sales.period')}</label>
      <select id={selectId} value={period} onChange={(event) => onPeriod(Number(event.target.value) as SalesPeriod)}>
        {SALES_PERIODS.map((days) => <option key={days} value={days}>{periodLabel(periodRange(days, today))}</option>)}
      </select>
      <ChevronDown aria-hidden />
    </div>
  ) : null;
  const title = t('wc.card.sales.title');
  if (view.kind === 'loading') return <CardSection title={title} aside={aside} order="sales"><SectionLoading lines={2} /></CardSection>;
  if (view.kind === 'empty') return <CardSection title={title} order="sales" testId="card-sales"><p className={styles.empty}>{t('wc.card.sales.empty')}</p></CardSection>;
  if (view.kind === 'failed') {
    return (
      <CardSection title={title} order="sales" testId="card-sales">
        <div className={cabinet.errorBlock} role="alert">
          <strong>{t('wc.card.sales.failed')}</strong>
          <button type="button" className={cabinet.smallButton} onClick={view.retry}>{t('loadError.retry')}</button>
        </div>
      </CardSection>
    );
  }
  if (view.kind === 'panel') {
    return (
      <CardSection title={title} sub={t('wc.card.sales.sub')} order="sales" testId="card-sales">
        <dl className={styles.facts}>
          <div>
            <dt>{t('wc.card.sales.lifetime')}</dt>
            <dd>{t('wc.card.sales.units', { count: view.sold })}{view.basePrice ? <span>{sum(t, view.sold * view.basePrice)}</span> : null}</dd>
          </div>
          <div>
            <dt>{t('wc.card.sales.outForDelivery')}</dt>
            <dd>{t('wc.card.sales.units', { count: view.outForDelivery })}</dd>
          </div>
        </dl>
        <p className={styles.info}><Info aria-hidden /><span>{t('wc.card.sales.panel')}</span></p>
      </CardSection>
    );
  }
  const { sales } = view;
  const kpis = [
    { label: t('wc.card.sales.orders'), value: String(sales.orders), sub: t('wc.card.sales.ordersSub') },
    { label: t('wc.card.sales.delivered'), value: String(sales.delivered), sub: t('wc.card.sales.deliveredSub') },
    { label: t('wc.card.sales.refused'), value: String(sales.refused), sub: t('wc.card.sales.refusedSub') },
    { label: t('wc.card.sales.rate'), value: sales.saleRate === null ? '—' : `${sales.saleRate}%`, sub: t('wc.card.sales.rateSub') },
  ];
  const reversed = sales.credited.reversedOrders;
  const progress = sales.inProgress.warehouse + sales.inProgress.transit;
  return (
    <CardSection title={title} sub={t('wc.card.sales.sub')} aside={aside} order="sales" testId="card-sales">
      <div className={styles.stack12}>
        <div className={styles.kpis}>
          {kpis.map((kpi) => (
            <div key={kpi.label} className={styles.kpi}>
              <span>{kpi.label}</span>
              <span>{kpi.value}</span>
              <span>{kpi.sub}</span>
            </div>
          ))}
        </div>
        <p className={styles.progress}>{t('wc.card.sales.progress', { count: progress, warehouse: sales.inProgress.warehouse, transit: sales.inProgress.transit, cancelled: sales.cancelled })}</p>
        <dl className={styles.facts}>
          <div>
            <dt>{t('wc.card.sales.credited')}</dt>
            <dd>
              {sum(t, sales.credited.amount)}
              <span>
                {[
                  t('wc.card.sales.creditedSub', { units: sales.credited.units, price: formatMoney(sales.credited.unitPrice) }),
                  reversed.length ? t('wc.card.sales.reversed', { count: reversed.length, orders: reversed.join(', ') }) : null,
                ].filter(Boolean).join(' · ')}
              </span>
            </dd>
          </div>
          <div>
            <dt>{t('wc.card.sales.lifetime')}</dt>
            <dd>{t('wc.card.sales.units', { count: sales.lifetime.units })}<span>{sum(t, sales.lifetime.amount)}</span></dd>
          </div>
        </dl>
        <Link className={cabinet.link} to="/wholesaler/orders">{t('wc.card.sales.link')}<ChevronRight aria-hidden /></Link>
      </div>
    </CardSection>
  );
}

// ── Qaytganlar ──────────────────────────────────────────────────────────────

const RETURN_TONE: Record<ProductReturn['state'], BadgeTone> = { RESTOCKED: 'neutral', SORTING: 'danger', AT_COURIER: 'danger', REFUNDED: 'warning' };
const RETURN_ICON: Record<ProductReturn['state'], LucideIcon> = { RESTOCKED: CircleMinus, SORTING: CircleX, AT_COURIER: CircleX, REFUNDED: Undo2 };

/** «Qaytganlar» (taklif §7): hozirgi holat — qaytib keldi, omborda saralanmoqda, Elchi'da, mijoz qaytardi (teskari yozuv). */
export function ReturnsSection({ items, defective }: { items: readonly ProductReturn[]; defective: number }) {
  const { t } = useTranslation();
  const text = (item: ProductReturn) => {
    if (item.state === 'RESTOCKED') return t('wc.card.returns.restocked', { time: shortTime(item.at), count: item.quantity });
    if (item.state === 'SORTING') return t('wc.card.returns.sorting', { time: tashkentClock(Date.parse(item.at)) });
    if (item.state === 'AT_COURIER') return t('wc.card.returns.courier', { date: tashkentDay(item.at).slice(0, 5) });
    return t('wc.card.returns.refunded', { time: shortTime(item.at), amount: formatMoney(item.amount ?? 0) });
  };
  return (
    <CardSection title={t('wc.card.returns.title')} sub={t('wc.card.returns.sub', { count: defective })} order="returns" testId="card-returns">
      <div className={styles.stack12} style={{ gap: 10 }}>
        {items.length ? (
          <ul className={styles.returns}>
            {items.map((item) => (
              <li key={`${item.state}-${item.orders.join()}`}>
                <Badge tone={RETURN_TONE[item.state]} icon={RETURN_ICON[item.state]}>{t(`wc.card.returns.${item.state}` as TranslationKey)}</Badge>
                <span className={styles.returnOrders}>{item.orders.join(', ')}</span>
                <span className={styles.returnText}>{text(item)}</span>
              </li>
            ))}
          </ul>
        ) : <p className={styles.empty}>{t('wc.card.returns.empty')}</p>}
        <p className={styles.info}><Info aria-hidden /><span>{t('wc.card.returns.note')}</span></p>
        <Link className={cabinet.link} to="/wholesaler/returns">{t('wc.card.returns.link')}<ChevronRight aria-hidden /></Link>
      </div>
    </CardSection>
  );
}

/** «14.01, 10:21» — yilsiz qisqa vaqt. */
function shortTime(iso: string): string {
  const full = tashkentDateTime(iso);
  return full === '—' ? full : `${full.slice(0, 5)}${full.slice(10)}`;
}
