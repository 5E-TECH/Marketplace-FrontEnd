import { ArrowLeftRight, CalendarClock, ChevronRight, CircleMinus, Info, MapPin, Pencil, Printer, TriangleAlert, CircleCheck, Ban } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useMovementsQuery, useSkuBatches, useSkuDetail } from '../../../features/skuCells/api/skuCellsQueries';
import { isEan13 } from '../../../features/skuCells/lib/barcode';
import { isBatchBlocked, skuChip, skuCodeOf, stockedCells, type IncomingShipment } from '../../../features/skuCells/lib/skuView';
import type { SkuBatch, SkuRow, StockMovement } from '../../../features/skuCells/model/skuCellsTypes';
import { BarcodeSvg } from '../../../features/skuCells/ui/BarcodeSvg';
import { daysBetween } from '../../../features/inbound/lib/expiry';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import styles from '../WarehouseSkuPage.module.css';
import { Skeleton } from './common';
import { dayOf, useArrival, useCellDescription } from './hooks';
import { dayEndIso, dayStartIso, useMovementText } from './movementText';

interface SkuCardProps {
  row: SkuRow;
  today: string;
  incoming: IncomingShipment[];
  phone: boolean;
  movesOpen: boolean;
  onMove: () => void;
  onPrint: () => void;
  onAdjust: () => void;
  onToggleMoves: () => void;
}


/**
 * SKU kartasi (ombor-sku): shtrix-kod, yacheyka, qoldiq (band / mavjud / sotuvdan chiqarilgan), amallar, kirim yoki
 * «mavjud 0» izohi, partiyalar va bugungi harakatlar. Hamma son — serverdan.
 */
export function SkuCard({ row, today, incoming, phone, movesOpen, onMove, onPrint, onAdjust, onToggleMoves }: SkuCardProps) {
  const { t } = useTranslation();
  const describe = useCellDescription();
  const arrival = useArrival();
  const batches = useSkuBatches(row);
  // BE-59 kod skani: yig'ish ro'yxatidagi yacheyka (asosiyda dona bo'lmasa — eng ko'p dona turgani) va boshqa yacheykalar.
  const detail = useSkuDetail(row).data ?? undefined;
  const cell = detail ? detail.cell : row.cell;
  const others = stockedCells(detail, row).filter((item) => item.code !== cell);
  // Qabul tovarni asosiy yacheykaga yozadi (qoldiqdagi `cell`) — ko'chirilgan dona boshqa joyda tursa ham.
  const receiveCell = detail?.cells.find((item) => item.primary)?.code ?? row.cell;
  const items = batches.data?.items;
  const chip = skuChip(row, items, today);
  const code = skuCodeOf(row);
  const caption = row.barcode ? (isEan13(row.barcode) ? t('skc.sku.barcodeEan') : t('skc.sku.barcodeCode128')) : t('skc.sku.barcodeSkuOnly');
  const meta = [row.wholesalerName, row.categoryName, row.weightKg !== null ? t('skc.sku.weight', { kg: row.weightKg }) : null].filter(Boolean).join(' · ');
  const incomingTotal = incoming.reduce((sum, item) => sum + item.quantity, 0);
  const firstIncoming = incoming[0] ?? null;
  const blockedBatch = items?.find((batch) => batch.quantity > 0 && isBatchBlocked(batch, today)) ?? null;
  const lastBatch = items?.filter((batch) => batch.state === 'IN_STOCK' && batch.quantity > 0).at(-1) ?? null;
  const zero = row.available <= 0;
  const barAria = row.blocked > 0
    ? t('skc.sku.barAriaBlocked', { onHand: row.onHand, reserved: row.reserved, available: row.available, blocked: row.blocked })
    : t('skc.sku.barAria', { onHand: row.onHand, reserved: row.reserved, available: row.available });
  const zeroText = row.onHand <= 0 ? t('skc.zero.textEmpty') : row.reserved >= row.onHand ? t('skc.zero.textReserved', { onHand: row.onHand }) : t('skc.zero.textBlocked', { onHand: row.onHand });
  const receivingLink = firstIncoming ? `/warehouse?shipment=${encodeURIComponent(firstIncoming.id)}` : '/warehouse';

  return (
    <section className={styles.card} data-gap="18" aria-labelledby="skc-sku-title" data-testid="sku-card" data-variant-id={row.variantId}>
      <div className={styles.cardHead}>
        <div className={styles.cardTitle}>
          <h2 id="skc-sku-title">{row.name}</h2>
          {meta ? <span className={styles.sub}>{meta}</span> : null}
        </div>
        {chip ? (
          <span className={styles.badge} data-tone={chip === 'zero' ? undefined : chip === 'expirySoon' ? 'warning' : undefined} data-testid="sku-chip">
            {chip === 'expirySoon' ? <CalendarClock aria-hidden /> : <CircleMinus aria-hidden />}
            {t(chip === 'zero' ? 'skc.chip.zero' : chip === 'expirySoon' ? 'skc.chip.expirySoon' : 'skc.chip.noExpiry')}
          </span>
        ) : null}
      </div>

      <div className={styles.panels}>
        <div className={styles.panel} data-kind="barcode">
          <p className={styles.panelLabel}>{t('skc.sku.barcode')}</p>
          <div className={styles.barcodeBox}>
            {isEan13(code)
              ? <BarcodeSvg value={code} className={styles.barcodeSvg} barHeight={19} testId="sku-barcode" />
              : (
                <span className={styles.barcodeStack}>
                  <BarcodeSvg value={code} className={styles.barcodeSvg} barRatio={0.19} showText={false} testId="sku-barcode" />
                  <span className={styles.barcodeText}>{code}</span>
                </span>
              )}
          </div>
          <p className={styles.panelNote}>{caption}</p>
        </div>
        <div className={styles.panel}>
          <p className={styles.panelLabel}>{t('skc.sku.cell')}</p>
          <div className={styles.cellLine}>
            <MapPin aria-hidden />
            <span className={styles.cellCode} data-empty={cell ? undefined : ''} data-testid="sku-cell">{cell ?? t('skc.sku.noCell')}</span>
          </div>
          <p className={styles.panelSub} data-testid={others.length ? 'sku-other-cells' : undefined}>
            {others.length
              ? t('skc.sku.otherCells', { list: others.map((item) => t('skc.sku.otherCell', { code: item.code, count: item.quantity })).join(', ') })
              : cell ? describe(cell) ?? '\u00a0' : t('skc.sku.noCellHint')}
          </p>
          <div className={styles.panelAction}>
            <button type="button" className={styles.secondary} onClick={onMove}><ArrowLeftRight aria-hidden />{t('skc.sku.moveCell')}</button>
          </div>
        </div>
        <div className={styles.panel} data-kind="stock">
          <p className={styles.panelLabel}>{t('skc.sku.stock')}</p>
          <span className={styles.big} data-testid="sku-onhand">{row.onHand}<span>{'\u00a0'}{t('skc.sku.onHandUnit')}</span></span>
          <div className={styles.bar} role="img" aria-label={barAria}>
            {row.reserved > 0 ? <span className={styles.reservedColor} style={{ flex: `${row.reserved} 1 0px` }} /> : null}
            {row.available > 0 ? <span className={styles.availableColor} style={{ flex: `${row.available} 1 0px` }} /> : null}
            {row.blocked > 0 ? <span className={styles.blockedColor} style={{ flex: `${row.blocked} 1 0px` }} /> : null}
            {row.onHand <= 0 ? <span className={styles.freeColor} style={{ flex: '1 1 0px' }} /> : null}
          </div>
          <div className={styles.legend}>
            <span data-testid="sku-reserved"><span className={`${styles.swatch} ${styles.reservedColor}`} aria-hidden />{t('skc.legend.reserved')} <strong>{row.reserved}</strong>{t(row.reserved > 0 ? 'skc.legend.reservedNote' : 'skc.legend.reservedNone')}</span>
            <span data-testid="sku-available"><span className={`${styles.swatch} ${styles.availableColor}`} aria-hidden />{t('skc.legend.available')} <strong>{row.available}</strong>{t(row.available > 0 ? 'skc.legend.availableNote' : 'skc.legend.availableNone')}</span>
            {row.blocked > 0 ? <span><span className={`${styles.swatch} ${styles.blockedColor}`} aria-hidden />{t('skc.legend.blocked')} <strong>{row.blocked}</strong>{t('skc.legend.blockedNote')}</span> : null}
          </div>
        </div>
      </div>

      <div className={styles.actions}>
        <button type="button" className={styles.secondary} onClick={onPrint}><Printer aria-hidden />{t('skc.sku.printLabel')}</button>
        <button type="button" className={styles.secondary} onClick={onAdjust}><Pencil aria-hidden />{t('skc.sku.adjust')}</button>
      </div>

      {zero ? (
        <div className={styles.alertRow} data-tone="neutral" role="note" data-testid="sku-zero">
          <div className={styles.alert} data-tone="neutral">
            <Info aria-hidden />
            <div className={styles.alertBody}>
              <p className={styles.alertTitle}>{t('skc.zero.title')}</p>
              <p>{zeroText}</p>
            </div>
          </div>
          <Link className={styles.link} to={receivingLink}>{t('skc.incoming.link')}<ChevronRight aria-hidden /></Link>
        </div>
      ) : firstIncoming ? (
        <div className={styles.alertRow} role="note" data-testid="sku-incoming">
          <div className={styles.alert} data-tone="info">
            <Info aria-hidden />
            <div className={styles.alertBody}>
              <p className={styles.alertTitle}>{t('skc.incoming.title', { count: incomingTotal })}</p>
              <p>{receiveCell ? t('skc.incoming.text', { number: firstIncoming.number, cell: receiveCell }) : t('skc.incoming.textNoCell', { number: firstIncoming.number })}</p>
            </div>
          </div>
          <Link className={styles.link} to={receivingLink}>{t('skc.incoming.link')}<ChevronRight aria-hidden /></Link>
        </div>
      ) : null}
      {zero && (firstIncoming || lastBatch) ? (
        <div className={styles.facts}>
          {firstIncoming ? <div><span>{t('skc.zero.transit')}</span><strong>{t('skc.zero.transitValue', { number: firstIncoming.number, count: firstIncoming.quantity, when: arrival(firstIncoming.expectedAt, today) })}</strong></div> : null}
          {lastBatch ? <div><span>{t('skc.zero.batch')}</span><strong>{t('skc.zero.batchValue', { batch: lastBatch.batch || t('skc.batches.unnamed'), date: dayOf(lastBatch.receivedAt ?? lastBatch.expiryDate), count: lastBatch.quantity })}</strong></div> : null}
        </div>
      ) : null}
      <div className={styles.columns}>
        <div className={styles.column} data-testid="sku-batches">
          <p className={styles.columnTitle}>{t('skc.batches.title')}</p>
          <Batches query={batches} today={today} phone={phone} />
          {blockedBatch ? (
            <div className={styles.alertRow} data-tone="warning" role="note" data-testid="sku-expiry">
              <div className={styles.alert}>
                <TriangleAlert aria-hidden />
                <div className={styles.alertBody}>
                  <p className={styles.alertTitle}>{t('skc.expiry.warnTitle', { batch: blockedBatch.batch || t('skc.batches.unnamed') })}</p>
                  <p>{t('skc.expiry.warnText')}</p>
                </div>
              </div>
              <Link className={styles.link} to="/warehouse/stock?tab=expiry">{t('skc.expiry.link')}<ChevronRight aria-hidden /></Link>
            </div>
          ) : null}

        </div>
        <div className={styles.column} data-testid="sku-today-moves">
          <p className={styles.columnTitle}>{t('skc.moves.today')}</p>
          <TodayMoves variantId={row.variantId} today={today} phone={phone} />
          <button type="button" className={styles.link} aria-expanded={movesOpen} onClick={onToggleMoves}>{t('skc.moves.all')}<ChevronRight aria-hidden /></button>
        </div>
      </div>
    </section>
  );
}

function Batches({ query, today, phone }: { query: ReturnType<typeof useSkuBatches>; today: string; phone: boolean }) {
  const { t } = useTranslation();
  if (query.isPending && !query.data) return <Skeleton rows={3} label={t('skc.loading')} />;
  if (query.isError && !query.data) return <LoadError variant="row" error={query.error} onRetry={() => void query.refetch()} title={t('skc.batches.title')} />;
  const data = query.data;
  if (!data) return null;
  if (data.source === 'none') return <p className={styles.columnNote} data-testid="batches-unavailable">{t('skc.batches.unavailable')}</p>;
  const note = data.source === 'lots' ? <p className={styles.columnNote}>{t('skc.batches.lotsOnly')}</p> : null;
  if (!data.items.length) return <p className={styles.columnNote}>{t('skc.batches.none')}</p>;
  const expiry = data.items.some((batch) => batch.expiryDate);
  const name = (batch: SkuBatch) => batch.batch || t('skc.batches.unnamed');
  const state = (batch: SkuBatch) => (batch.state === 'RECEIVING' ? t('skc.batches.receiving') : batch.state === 'EMPTY' || batch.quantity <= 0 ? t('skc.batches.empty') : null);
  const shelf = (batch: SkuBatch, long = false) => {
    if (!batch.expiryDate) return t('skc.batches.noExpiry');
    const days = daysBetween(today, batch.expiryDate);
    if (days < 0) return t('skc.batches.expired', { date: dayOf(batch.expiryDate) });
    return t(long ? 'skc.batches.daysLeft' : 'skc.batches.days', { date: dayOf(batch.expiryDate), days });
  };
  const saleBadge = (batch: SkuBatch) => (isBatchBlocked(batch, today)
    ? <span className={styles.badge} data-tone="danger"><Ban aria-hidden />{t('skc.batches.blocked')}</span>
    : <span className={styles.badge} data-tone="success"><CircleCheck aria-hidden />{t('skc.batches.selling')}</span>);

  if (phone) {
    return (
      <>
        <ul className={styles.list} aria-label={t('skc.batches.title')}>
          {data.items.map((batch, index) => (
            <li key={`${batch.batch}-${index}`}>
              <div className={styles.stack}>
                <span className={styles.strong}>{[name(batch), state(batch)].filter(Boolean).join(' · ')}</span>
                <span className={styles.small}>{expiry ? shelf(batch, true) : t(batch.state === 'RECEIVING' ? 'skc.batches.expectedOn' : 'skc.batches.receivedOn', { date: dayOf(batch.receivedAt) })}</span>
              </div>
              <div className={styles.stack} style={{ alignItems: 'flex-end' }}>
                <span className={batch.quantity > 0 ? styles.strong : styles.muted}>{t('skc.pcs', { count: batch.quantity })}</span>
                {expiry && batch.expiryDate ? saleBadge(batch) : null}
              </div>
            </li>
          ))}
        </ul>
        {note}
      </>
    );
  }
  return (
    <>
      <div className={styles.scroll}>
        <table className={styles.table}>
          <caption className={styles.visuallyHidden}>{t('skc.batches.title')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('skc.batches.colBatch')}</th>
              <th scope="col">{t(expiry ? 'skc.batches.colShelf' : 'skc.batches.colReceived')}</th>
              <th scope="col" className={styles.num}>{t('skc.batches.colQty')}</th>
              <th scope="col">{t(expiry ? 'skc.batches.colSale' : 'skc.batches.colExpiry')}</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((batch, index) => {
              const muted = batch.state === 'EMPTY' || batch.quantity <= 0;
              const sub = state(batch);
              const blocked = isBatchBlocked(batch, today);
              return (
                <tr key={`${batch.batch}-${index}`} data-state={batch.state}>
                  <td className={muted ? styles.muted : undefined}>
                    {sub ? <span className={styles.stack}><span className={styles.strong}>{name(batch)}</span><span className={styles.small}>{sub}</span></span> : <strong className={styles.strong}>{name(batch)}</strong>}
                  </td>
                  <td className={muted ? styles.muted : undefined}>
                    {expiry ? (
                      batch.expiryDate ? (daysBetween(today, batch.expiryDate) < 0
                        ? <span className={styles.danger}>{shelf(batch)}</span>
                        : <>{dayOf(batch.expiryDate)} · <span className={blocked ? styles.danger : undefined}>{t('skc.batches.daysOnly', { days: daysBetween(today, batch.expiryDate) })}</span></>) : t('skc.batches.noExpiry')
                    ) : dayOf(batch.receivedAt)}
                  </td>
                  <td className={`${styles.num} ${muted ? styles.muted : ''}`}>{batch.quantity}</td>
                  <td className={muted ? styles.muted : undefined}>{expiry ? (batch.expiryDate ? saleBadge(batch) : t('skc.batches.noExpiry')) : batch.expiryDate ? shelf(batch) : t('skc.batches.noExpiry')}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {note}
    </>
  );
}

function TodayMoves({ variantId, today, phone }: { variantId: string; today: string; phone: boolean }) {
  const { t } = useTranslation();
  const text = useMovementText();
  const params = useMemo(() => ({ variantId, dateFrom: dayStartIso(today), dateTo: dayEndIso(today), page: 1, limit: 100 }), [variantId, today]);
  const query = useMovementsQuery(params);
  if (query.isPending) return <Skeleton rows={3} label={t('skc.loading')} />;
  if (query.isError && !query.data) return <LoadError variant="row" error={query.error} onRetry={() => void query.refetch()} title={t('skc.moves.today')} />;
  const items: StockMovement[] = query.data?.items ?? [];
  if (!items.length) return <p className={styles.columnNote}>{t('skc.moves.none')}</p>;
  if (phone) {
    return (
      <ul className={styles.list} aria-label={t('skc.moves.today')}>
        {items.map((movement) => {
          const basis = text.basis(movement);
          const note = text.note(movement);
          return (
            <li key={movement.id} style={{ justifyContent: 'flex-start' }}>
              <span className={styles.time}>{tashkentClock(Date.parse(movement.createdAt))}</span>
              <span className={`${styles.stack} ${styles.grow}`}>
                <span className={styles.strong}>{text.title(movement)}{basis ? ` · ${basis}` : ''}</span>
                {note ? <span className={styles.small}>{note}</span> : null}
              </span>
            </li>
          );
        })}
      </ul>
    );
  }
  return (
    <div className={styles.scroll}>
      <table className={styles.table}>
        <caption className={styles.visuallyHidden}>{t('skc.moves.today')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('skc.moves.colTime')}</th>
            <th scope="col">{t('skc.moves.colType')}</th>
            <th scope="col">{t('skc.moves.colNote')}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((movement) => {
            const basis = text.basis(movement);
            return (
              <tr key={movement.id} data-type={movement.rawType}>
                <td className={styles.muted}>{tashkentClock(Date.parse(movement.createdAt))}</td>
                <td>{text.title(movement)}{basis ? <> · <strong className={styles.strong}>{basis}</strong></> : null}</td>
                <td className={styles.muted}>{text.note(movement) ?? '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
