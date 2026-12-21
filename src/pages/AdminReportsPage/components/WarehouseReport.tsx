import { ArrowDownToLine, ArrowLeftRight, CircleCheck, CircleX, Clock, Info, Lock, PackageX, Truck, Undo2, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { buildCsv, csvFileName } from '../../../shared/lib/csv';
import { toApiDateRange } from '../../../shared/lib/date';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { addDays, tashkentClock } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { useAdminStockMovementsQuery } from '../../../features/adminInventory/api/adminInventoryQueries';
import { stockMovementTypes, type AdminStockMovement, type StockMovementType } from '../../../features/adminInventory/model/adminInventoryTypes';
import type { WarehouseStockRow } from '../../../features/inbound/model/inboundTypes';
import { arrivalKind } from '../../WarehouseTodayPage/model/todayView';
import { DASH, num } from '../../../features/adminMetrics/lib/format';
import { ddmmyyyy, isSingleDay, type Period } from '../../../features/adminMetrics/lib/period';
import { useWarehouseSnapshot } from '../../../features/adminMetrics/model/warehouseSnapshot';
import { LoadingLine, MetricsError, MoreLink, SectionCard } from '../../../features/adminMetrics/ui/MetricsParts';
import { ReportEmpty, ReportLoading, type ToolbarInfo } from '../../../features/adminMetrics/ui/ReportParts';
import { StockTiles } from '../../../features/adminMetrics/ui/StockBlock';
import shared from '../../../features/adminMetrics/ui/metrics.module.css';
import reports from '../../../features/adminMetrics/ui/reports.module.css';
import styles from '../AdminReportsPage.module.css';

const MOVE_ICON: Record<StockMovementType, { icon: LucideIcon; tone?: string }> = {
  INBOUND: { icon: ArrowDownToLine },
  RESERVE: { icon: Lock, tone: 'warning' },
  RELEASE: { icon: Undo2, tone: 'success' },
  COMMIT: { icon: Truck },
  OUTBOUND: { icon: Truck },
  ADJUST: { icon: PackageX, tone: 'danger' },
  TRANSFER: { icon: ArrowLeftRight },
  RETURN: { icon: Undo2 },
  DEFECT: { icon: CircleX, tone: 'danger' },
  WRITE_OFF: { icon: PackageX, tone: 'danger' },
  RETURN_TO_SUPPLIER: { icon: Truck, tone: 'warning' },
};

const signedQty = (value: number) => (value > 0 ? `+${num(value)}` : value < 0 ? `−${num(Math.abs(value))}` : '0');

/**
 * Ombor hisoboti (admin-hisobot-ombor): qoldiq hozirgi holat (davrga bog'liq emas) — `/admin/inventory/stock`,
 * postavkalar, to'lqin (`/warehouse/pick-list`), akt, qaytganlar (`/warehouse/returns`), partiyalar; davr faqat
 * harakatlar jurnaliga (`/admin/inventory/movements`) ta'sir qiladi. Buyurtmalar ro'yxati so'ralmaydi.
 */
export function WarehouseReport({ period, today, periodShort, toolbar }: { period: Period; today: string; periodShort: string; toolbar: (info: ToolbarInfo) => ReactNode }) {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const { snapshot, isPending, isError, error, refetch } = useWarehouseSnapshot(today);
  const movements = useAdminStockMovementsQuery({ page: 1, limit: 6, ...toApiDateRange(period.from, period.to) });
  const tomorrow = addDays(today, 1);
  const time = snapshot?.updatedAt ? tashkentClock(snapshot.updatedAt) : DASH;

  const exporter = snapshot ? {
    name: t('rep.w.stock.title'),
    count: snapshot.rows.length,
    fileName: csvFileName('ombor-qoldiq', today, today),
    build: () => buildCsv([
      { header: t('rep.w.col.product'), value: (row: WarehouseStockRow) => row.name },
      { header: t('rep.csv.sku'), value: (row: WarehouseStockRow) => row.sku },
      { header: t('rep.csv.cell'), value: (row: WarehouseStockRow) => row.cell },
      { header: t('rep.w.col.onHand'), value: (row: WarehouseStockRow) => row.onHand },
      { header: t('rep.w.col.reserved'), value: (row: WarehouseStockRow) => row.reserved },
      { header: t('rep.w.col.available'), value: (row: WarehouseStockRow) => row.available },
      { header: t('rep.w.col.inbound'), value: (row: WarehouseStockRow) => snapshot.inbound.get(row.variantId)?.quantity ?? 0 },
      { header: t('dsh.stock.defect'), value: (row: WarehouseStockRow) => row.defect },
    ], snapshot.rows),
  } : null;

  const labels = [t('dsh.stock.onHand'), t('dsh.stock.reserved'), t('dsh.stock.available'), t('dsh.stock.inbound'), t('dsh.stock.defect')];
  const toolbarNode = toolbar({ updatedAt: snapshot?.updatedAt ?? 0, stale: false, exporter });

  if (isError && !snapshot) {
    return <>{toolbarNode}<MetricsError error={error} onRetry={refetch} title={t('rep.error.title')} text={t('rep.error.text')} /></>;
  }
  if (!snapshot) return <>{toolbarNode}{isPending ? <ReportLoading labels={labels} /> : null}</>;

  const { totals, wave, act } = snapshot;
  const empty = totals.onHand === 0 && !snapshot.rows.length;
  const wholesalers = snapshot.wholesalers.join(', ') || DASH;
  const moveLabel = (type: string) => (stockMovementTypes.includes(type as StockMovementType) ? t(`rep.w.mov.type.${type}` as TranslationKey) : type);
  const moveSub = (move: AdminStockMovement) => [move.referenceId, move.productName, tashkentClock(Date.parse(move.createdAt))].filter(Boolean).join(' · ');

  const inboundText = (row: WarehouseStockRow) => {
    const inbound = snapshot.inbound.get(row.variantId);
    if (!inbound) return null;
    const kind = arrivalKind(inbound.shipment, today, tomorrow, false);
    return { quantity: inbound.quantity, sub: t('rep.w.inboundSub', { code: inbound.shipment.number, when: kind === 'later' ? ddmmyyyy(inbound.shipment.expectedAt) : t(`rep.w.inbound.${kind}` as TranslationKey) }) };
  };

  // Telefon: har mahsulot karta, o'ngda sotuvga mavjud (admin-hisobot-ombor.mobil).
  const stockCards = (
    <ul className={reports.cards} data-testid="warehouse-stock-cards">
      {snapshot.rows.map((row) => {
        const inbound = inboundText(row);
        return (
          <li key={row.variantId} data-testid="warehouse-stock-row">
            <div className={reports.cardHead}>
              <span className={reports.cardName}>
                <span className={shared.nameMain}>{row.name}</span>
                <span className={shared.nameSub}>{t('rep.w.col.available').toLowerCase()}</span>
              </span>
              <span className={`${reports.cardAmount} ${row.available <= 0 ? reports.zero : ''}`.trim()}>{t('dsh.unit.pcsCount', { count: num(row.available) })}</span>
            </div>
            {row.available <= 0 ? <span><Badge tone="danger" icon={CircleX}>{t('rep.f.stockOut')}</Badge></span> : null}
            <dl className={reports.facts}>
              <div><dt>{t('rep.w.col.onHand')}</dt><dd>{num(row.onHand)}</dd></div>
              <div><dt>{t('rep.w.col.reserved')}</dt><dd>{num(row.reserved)}</dd></div>
              <div><dt>{t('rep.w.col.inbound')}</dt><dd>{inbound ? `${num(inbound.quantity)} · ${inbound.sub}` : DASH}</dd></div>
              <div><dt>{t('rep.csv.cell')}</dt><dd>{row.cell || DASH}</dd></div>
            </dl>
          </li>
        );
      })}
    </ul>
  );

  const stockTable = (
    <div className={shared.tableWrap}>
      <table className={`${shared.table} ${reports.sticky}`} data-testid="warehouse-stock-table">
        <caption>{t('rep.w.stock.caption')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('rep.w.col.product')}</th>
            <th scope="col" data-num>{t('rep.w.col.onHand')}</th>
            <th scope="col" data-num>{t('rep.w.col.reserved')}</th>
            <th scope="col" data-num>{t('rep.w.col.available')}</th>
            <th scope="col" data-num>{t('rep.w.col.inbound')}</th>
          </tr>
        </thead>
        <tbody>
          {snapshot.rows.map((row) => {
            const inbound = inboundText(row);
            return (
              <tr key={row.variantId} data-testid="warehouse-stock-row">
                <td>
                  <span className={shared.nameCell}>
                    <span className={shared.nameMain}>{row.name}</span>
                    {row.cell ? <span className={shared.nameSub}>{t('rep.w.cell', { cell: row.cell })}</span> : null}
                    {row.available <= 0 ? <span className={shared.nameChip}><Badge tone="danger" icon={CircleX}>{t('rep.f.stockOut')}</Badge></span> : null}
                  </span>
                </td>
                <td data-num>{num(row.onHand)}</td>
                <td data-num>{num(row.reserved)}</td>
                <td data-num><strong className={row.available <= 0 ? reports.zero : undefined}>{num(row.available)}</strong></td>
                <td data-num>
                  {inbound ? (
                    <span className={shared.ratio}>
                      <span className={shared.ratioMain}>{num(inbound.quantity)}</span>
                      <span className={shared.ratioSub}>{inbound.sub}</span>
                    </span>
                  ) : DASH}
                </td>
              </tr>
            );
          })}
          <tr data-total>
            <td>{t('rep.w.total', { count: totals.skus })}</td>
            <td data-num>{num(totals.onHand)}</td>
            <td data-num>{num(totals.reserved)}</td>
            <td data-num>{num(totals.available)}</td>
            <td data-num>{num(snapshot.inboundTotal)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );

  return (
    <>
      {toolbarNode}
      <StockTiles snapshot={snapshot} asKpi />
      {empty ? (
        <SectionCard id="warehouse-empty" title={t('rep.w.empty.title')} testId="warehouse-empty">
          <ReportEmpty title={t('rep.w.empty.title')} text={t('rep.w.empty.text')} />
          <MoreLink to="/admin/wholesalers?tab=shipments">{t('dsh.zero.step2.link')}</MoreLink>
        </SectionCard>
      ) : (
        <>
          <div className={reports.grid2wide}>
            <SectionCard id="warehouse-stock" testId="warehouse-stock" title={t('rep.w.stock.title')} sub={t('rep.w.stock.sub', { wholesalers, time })} className={phone ? reports.flat : undefined}>
              {phone ? stockCards : stockTable}
              <p className={`${shared.foot} ${styles.parcel}`}>{t('rep.w.stock.foot')}</p>
            </SectionCard>
            <SectionCard id="warehouse-ship" testId="warehouse-ship" title={t('rep.w.ship.title')} sub={t('rep.w.ship.sub')}>
              <div className={styles.variantTarget}>
                <div className={styles.shipHead}>
                  <span className={shared.muted}>{t('rep.w.ship.wave', { time })}</span>
                  <span className={styles.shipCount}>{`${num(wave.packed)} / ${num(wave.total)}`}</span>
                </div>
                <div className={styles.segBar} role="img" aria-label={`${t('rep.w.ship.packed', { count: wave.packed })}, ${t('rep.w.ship.picking', { count: wave.picking })}, ${t('rep.w.ship.queued', { count: wave.queued })}`}>
                  {wave.packed ? <span data-tone="success" style={{ flexGrow: wave.packed }} /> : null}
                  {wave.picking ? <span data-tone="warning" style={{ flexGrow: wave.picking }} /> : null}
                  {wave.queued ? <span data-tone="light" style={{ flexGrow: wave.queued }} /> : null}
                </div>
                <div className={styles.legendRow}>
                  <span className={styles.legendItem}><span className={styles.legendDot} data-tone="success" aria-hidden />{t('rep.w.ship.packed', { count: wave.packed })}</span>
                  <span className={styles.legendItem}><span className={styles.legendDot} data-tone="warning" aria-hidden />{wave.pickingOrder ? t('rep.w.ship.pickingOrder', { count: wave.picking, order: wave.pickingOrder }) : t('rep.w.ship.picking', { count: wave.picking })}</span>
                  <span className={styles.legendItem}><span className={styles.legendDot} data-tone="light" aria-hidden />{t('rep.w.ship.queued', { count: wave.queued })}</span>
                </div>
              </div>
              <dl className={styles.shipList}>
                <div><dt>{t('rep.w.ship.today')}</dt><dd>{t('rep.w.ship.todayValue', { count: num(wave.total) })}</dd></div>
                <div data-inline><dt>{t('rep.w.ship.act')}</dt><dd>{act ? t('rep.w.ship.actValue', { code: act.code, scanned: act.scanned, total: act.total }) : t('rep.w.ship.actNone')}</dd></div>
                <div><dt>{t('rep.w.ship.tomorrow', { date: ddmmyyyy(tomorrow) })}</dt><dd>{t('rep.w.ship.tomorrowValue', { count: num(snapshot.tomorrow) })}</dd></div>
              </dl>
              <p className={styles.note}><Info aria-hidden />{t('rep.w.ship.foot')}</p>
            </SectionCard>
          </div>

          <div className={reports.grid2even}>
            <SectionCard
              id="warehouse-returns"
              testId="warehouse-returns"
              title={snapshot.returnsWaiting ? t('rep.w.ret.titleWaiting', { count: snapshot.returnsWaiting }) : t('rep.w.ret.titleNone')}
              sub={t('rep.w.ret.sub')}
            >
              {snapshot.returnsWaiting ? (
                <ul className={styles.list}>
                  {snapshot.returns.slice(0, 6).map((item) => (
                    <li key={item.orderId}>
                      <span className={styles.itemText}>
                        <span className={styles.itemTitle}>
                          <Link className={styles.lead} to={`/admin/orders/${encodeURIComponent(item.orderId)}`}>{leadNumber(item.orderId)}</Link>
                          {item.items[0] ? ` · ${item.items[0].productName}` : null}
                        </span>
                        <span className={styles.itemSub}>{t('rep.w.ret.arrived', { time: tashkentClock(Date.parse(item.updatedAt)) })}</span>
                      </span>
                      <Badge tone="warning" icon={Clock}>{t('rep.w.ret.unsorted')}</Badge>
                    </li>
                  ))}
                </ul>
              ) : <p className={shared.muted}>{t('rep.w.ret.none')}</p>}
              <p className={`${shared.foot} ${styles.parcel}`}>{t('rep.w.ret.foot')}</p>
            </SectionCard>

            <SectionCard id="warehouse-moves" testId="warehouse-moves" title={t('rep.w.mov.title', { period: periodShort })} sub={t('rep.w.mov.sub')}>
              {movements.isPending ? <LoadingLine /> : movements.isError ? (
                <p className={shared.muted}>{t('rep.w.mov.error')}</p>
              ) : !movements.data?.items.length ? (
                <p className={shared.muted}>{t('rep.w.mov.empty')}</p>
              ) : (
                <ul className={styles.list}>
                  {movements.data.items.map((move) => {
                    const meta = MOVE_ICON[move.type as StockMovementType] ?? { icon: ArrowLeftRight };
                    const Icon = meta.icon;
                    return (
                      <li key={move.id} data-testid="warehouse-move">
                        <span className={styles.move}>
                          <span className={styles.moveIcon} data-tone={meta.tone} aria-hidden><Icon /></span>
                          <span className={styles.itemText}>
                            <span className={styles.itemTitle}>{moveLabel(move.type)}</span>
                            <span className={styles.itemSub}>{moveSub(move)}</span>
                          </span>
                        </span>
                        <span className={styles.itemValue}>{t('rep.w.mov.qty', { count: signedQty(move.quantity) })}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
              <MoreLink to="/admin/inventory?tab=movements">{t('rep.w.mov.journal')}</MoreLink>
            </SectionCard>
          </div>

          <div className={reports.grid2even}>
            <SectionCard id="warehouse-defects" testId="warehouse-defects" title={totals.defect ? t('rep.w.def.title', { count: num(totals.defect) }) : t('rep.w.def.titleNone')} sub={t('rep.w.def.sub', { wholesalers })}>
              {snapshot.defects.length ? (
                <dl className={shared.dl}>
                  {snapshot.defects.map((row) => (
                    <div key={row.variantId} className={shared.dlRow}>
                      <dt>{row.name}</dt>
                      <dd><strong>{t('rep.w.def.row', { count: num(row.defect) })}</strong></dd>
                    </div>
                  ))}
                </dl>
              ) : <p className={shared.muted}>{t('rep.w.def.none')}</p>}
            </SectionCard>
            <SectionCard
              id="warehouse-expiry"
              testId="warehouse-expiry"
              title={snapshot.attention.length ? t('rep.w.exp.title', { count: snapshot.attention.length }) : t('rep.w.exp.titleOk')}
              sub={t('rep.w.exp.sub')}
            >
              {snapshot.attention.length ? (
                <ul className={styles.list}>
                  {snapshot.attention.slice(0, 5).map((lot) => (
                    <li key={lot.id}>
                      <span className={styles.itemText}>
                        <span className={styles.itemTitle}>{t('rep.w.exp.row', { name: lot.productName, lot: lot.batch ?? lot.id, date: ddmmyyyy(lot.expiryDate) })}</span>
                        <span className={styles.itemSub}>{t('dsh.unit.pcsCount', { count: num(lot.quantity) })}</span>
                      </span>
                      <Badge tone="danger" icon={CircleX}>{t(lot.blocked ? 'rep.w.exp.blocked' : 'rep.w.exp.expired')}</Badge>
                    </li>
                  ))}
                </ul>
              ) : <p className={styles.text}>{t('rep.w.exp.text')}</p>}
              <MoreLink to="/admin/inventory">{t('rep.w.exp.link')}</MoreLink>
            </SectionCard>
          </div>
        </>
      )}
      {isSingleDay(period) ? null : <p className={styles.note}><CircleCheck aria-hidden />{t('rep.w.periodNote')}</p>}
    </>
  );
}
