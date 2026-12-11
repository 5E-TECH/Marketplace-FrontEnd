import { CalendarClock, PackageX, Truck, Undo2 } from 'lucide-react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { ddmmyyyy } from '../lib/period';
import { num } from '../lib/format';
import type { WarehouseSnapshot } from '../model/warehouseSnapshot';
import { KpiCard, LoadingLine, MoreLink, SectionCard } from './MetricsParts';
import { KpiRow } from './ReportParts';
import styles from './metrics.module.css';

/** Ombor plitkalari: Omborda · Band · Sotuvga mavjud · Qabulda · Brak (admin-panel, admin-hisobot-ombor). */
export function StockTiles({ snapshot, asKpi = false }: { snapshot: WarehouseSnapshot; asKpi?: boolean }) {
  const { t } = useTranslation();
  const { totals } = snapshot;
  const empty = totals.onHand === 0 && !snapshot.rows.length;
  const tiles = [
    { key: 'onHand', label: t('dsh.stock.onHand'), value: totals.onHand, sub: totals.skus ? t('dsh.stock.onHand.sub', { skus: totals.skus, count: snapshot.wholesalers.length || 1 }) : t('dsh.stock.onHand.none') },
    { key: 'reserved', label: t('dsh.stock.reserved'), value: totals.reserved, sub: empty ? '—' : t('dsh.stock.reserved.sub') },
    { key: 'available', label: t('dsh.stock.available'), value: totals.available, sub: empty ? '—' : snapshot.outOfStock.length ? t('dsh.stock.available.sub', { count: snapshot.outOfStock.length }) : t('dsh.stock.available.ok') },
    { key: 'inbound', label: t('dsh.stock.inbound'), value: snapshot.inboundTotal, sub: snapshot.inboundShipments ? t('dsh.stock.inbound.sub', { count: snapshot.inboundShipments }) : t('dsh.stock.inbound.none') },
    { key: 'defect', label: t('dsh.stock.defect'), value: totals.defect, sub: empty ? '—' : t('dsh.stock.defect.sub') },
  ];
  // «Ombor» hisobotida — oq KPI kartalar qatori (admin-hisobot-ombor), panelda — kulrang plitkalar.
  if (asKpi) {
    return (
      <KpiRow testId="warehouse-kpi">
        {tiles.map((tile) => (
          <KpiCard key={tile.key} testId={`stock-${tile.key}`} label={tile.label} value={num(tile.value)} unit={t('dsh.unit.pcs')} sub={tile.sub} />
        ))}
      </KpiRow>
    );
  }
  return (
    <div className={styles.tiles}>
      {tiles.map((tile) => (
        <div key={tile.key} className={styles.tile} data-testid={`stock-${tile.key}`}>
          <span className={styles.tileLabel}>{tile.label}</span>
          <span className={styles.tileValue}>{num(tile.value)}<span className={styles.tileUnit}>{' '}{t('dsh.unit.pcs')}</span></span>
          <span className={styles.tileSub}>{tile.sub}</span>
        </div>
      ))}
    </div>
  );
}

interface StockBlockProps {
  snapshot: WarehouseSnapshot | null;
  pending: boolean;
  reportLink: string;
  className?: string;
}

/** Admin-panel «Omborda 206 dona — 1 mahsulot sotuvga qolmadi»: plitkalar va 4 eslatma (qoldiq, to'lqin, qaytganlar, muddat). */
export function StockBlock({ snapshot, pending, reportLink, className }: StockBlockProps) {
  const { t } = useTranslation();
  const link = <MoreLink to={reportLink}>{t('dsh.link.warehouse')}</MoreLink>;
  if (!snapshot) {
    return (
      <SectionCard id="stock-title" title={t('dsh.stock.titleEmpty')} action={link} className={className} testId="stock-block">
        {pending ? <LoadingLine /> : null}
      </SectionCard>
    );
  }
  const { totals, outOfStock, wave } = snapshot;
  const empty = totals.onHand === 0 && !snapshot.rows.length;
  const time = snapshot.updatedAt ? tashkentClock(snapshot.updatedAt) : '';
  const title = empty
    ? t('dsh.stock.titleEmpty')
    : outOfStock.length
      ? t('dsh.stock.titleOut', { count: num(totals.onHand), out: outOfStock.length })
      : t('dsh.stock.title', { count: num(totals.onHand) });
  const sub = empty
    ? t('dsh.stock.subEmpty')
    : t('dsh.stock.sub', { skus: totals.skus, wholesalers: snapshot.wholesalers.join(', ') || '—', time });
  const firstOut = outOfStock[0];
  const inboundOut = firstOut ? snapshot.inbound.get(firstOut.variantId) : undefined;
  const lot = snapshot.attention[0];

  return (
    <SectionCard id="stock-title" title={title} sub={sub} action={link} className={className} testId="stock-block">
      <StockTiles snapshot={snapshot} />
      {empty ? null : (
        <ul className={styles.notes}>
          {firstOut ? (
            <li>
              <span className={styles.noteIcon} data-tone="warning" aria-hidden><PackageX /></span>
              <span className={styles.noteText}>
                <span className={styles.noteTitle}>{t('dsh.stock.outTitle', { name: firstOut.name })}</span>
                <span className={styles.noteSub}>
                  {t('dsh.stock.outText', { onHand: num(firstOut.onHand) })}
                  {inboundOut ? t('dsh.stock.outInbound', { code: inboundOut.shipment.number, count: num(inboundOut.quantity) }) : null}
                </span>
              </span>
            </li>
          ) : null}
          <li>
            <span className={styles.noteIcon} data-tone="info" aria-hidden><Truck /></span>
            <span className={styles.noteText}>
              <span className={styles.noteTitle}>{t('dsh.stock.waveTitle', { count: wave.total })}</span>
              <span className={styles.noteSub}>
                {t('dsh.stock.waveText', { packed: wave.packed, picking: wave.picking, queued: wave.queued })}
                {snapshot.tomorrow ? t('dsh.stock.waveTomorrow', { count: snapshot.tomorrow }) : null}
              </span>
            </span>
          </li>
          <li>
            <span className={styles.noteIcon} data-tone={snapshot.returnsWaiting ? 'warning' : undefined} aria-hidden><Undo2 /></span>
            <span className={styles.noteText}>
              <span className={styles.noteTitle}>
                {/* Bugun qaytgan yo'q, lekin oldingi kunlardan saralanmagan bor — «bugun 0» yozilmaydi. */}
                {snapshot.returnsToday.length
                  ? t('dsh.stock.returnsTitle', { count: snapshot.returnsToday.length, unsorted: snapshot.returnsWaiting })
                  : snapshot.returnsWaiting ? t('dsh.stock.returnsWaiting', { unsorted: snapshot.returnsWaiting }) : t('dsh.stock.returnsNone')}
              </span>
              <span className={styles.noteSub}>{t('dsh.stock.returnsText')}</span>
            </span>
          </li>
          <li>
            <span className={styles.noteIcon} aria-hidden><CalendarClock /></span>
            <span className={styles.noteText}>
              <span className={styles.noteTitle}>{t('dsh.stock.expiryTitle')}</span>
              <span className={styles.noteSub}>
                {lot ? t('dsh.stock.expiryText', { count: snapshot.attention.length, name: lot.productName, date: ddmmyyyy(lot.expiryDate) }) : t('dsh.stock.expiryOk')}
              </span>
            </span>
          </li>
        </ul>
      )}
    </SectionCard>
  );
}
