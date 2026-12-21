import { App } from 'antd';
import {
  ChevronDown, CircleMinus, CircleX, Download, FileSpreadsheet, Info, Package, PackageCheck, ShoppingBag, Truck, Undo2, type LucideIcon,
} from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { downloadCabinetShipmentAct } from '../../../features/wholesalerCabinet/api/cabinetApi';
import { downloadStockAct } from '../../../features/wholesalerCabinet/api/stockApi';
import { useStockMovementsQuery } from '../../../features/wholesalerCabinet/api/stockQueries';
import type { CabinetShipment } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import type { StockMovement } from '../../../features/wholesalerCabinet/model/stockTypes';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { saveCsv } from '../../../shared/api/download';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { buildCsv, csvFileName } from '../../../shared/lib/csv';
import { tashkentDate, tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import dialogStyles from '../../../shared/ui/Dialog/Dialog.module.css';
import { shipmentPath } from '../../../features/wholesalerCabinet/lib/cabinetPaths';
import { hasAct, useShipmentActDownload } from '../../../features/wholesalerCabinet/lib/shipmentView';
import { lotDay, lotReserved, MOVEMENT_PERIODS, movementKind, movementRange, signed, type LotRow, type MovementKind, type MovementPeriod, type SkuRow } from '../model/stockView';
import styles from '../WholesalerStockPage.module.css';
import { useMovementText, usePeriodLabel } from './useMovementText';

const day = (iso: string) => tashkentDay(`${lotDay(iso)}T12:00:00+05:00`);

// ── Partiya (holatlar 2.1, telefonda varaq 3.1) ───────────────────────────

interface LotDialogProps {
  row: LotRow | null;
  shipment: CabinetShipment | null;
  barcode: string | null;
  /** Mahsulot toifasi — «kuzatilmaydi» ostida. */
  category: string | null;
  /** Mahsulotning hozirgi bandi va boshqa partiyalari — «shundan 8 tasi bandda». */
  reserved: number;
  lots: Parameters<typeof lotReserved>[1];
  onClose: () => void;
}

export function LotDialog({ row, shipment, barcode, category, reserved, lots, onClose }: LotDialogProps) {
  const { t } = useTranslation();
  const act = useShipmentActDownload();
  const lot = row?.lot ?? null;
  const held = lot ? lotReserved(lot, lots, reserved) : null;
  return (
    <Dialog
      open={row !== null}
      title={row ? t('wc.stock.lot.title', { number: row.number }) : ''}
      description={row ? t('wc.stock.lot.sub', { number: row.number }) : undefined}
      icon={<Package size={20} />}
      width={480}
      onClose={onClose}
      testId="stock-lot-dialog"
      footer={row ? (
        <>
          <DialogCancel onClick={onClose}>{t('wc.stock.lot.close')}</DialogCancel>
          <Link className={`${dialogStyles.button} ${dialogStyles.primary}`} to={shipmentPath(row.shipmentId)}>{t('wc.stock.lot.open')}</Link>
        </>
      ) : null}
    >
      {row ? (
        <div className={styles.dialogBody}>
          <dl className={styles.facts}>
            <div>
              <dt>{t('wc.stock.lot.product')}</dt>
              <dd>{row.productName}{barcode ? <span>{barcode}</span> : null}</dd>
            </div>
            <div><dt>{t('wc.stock.lot.received')}</dt><dd>{day(row.receivedAt)}</dd></div>
            <div>
              <dt>{t(row.counting ? 'wc.stock.lot.countsCounting' : 'wc.stock.lot.counts')}</dt>
              <dd>{`${row.declared} · ${row.accepted} · ${row.defective}`}</dd>
            </div>
            <div>
              <dt>{t('wc.stock.lot.left')}</dt>
              <dd>
                {row.onHand === null ? t('wc.stock.dash') : t('wc.stock.lot.leftValue', { count: row.onHand })}
                {held ? <span>{t('wc.stock.lot.reservedSub', { count: held })}</span> : null}
              </dd>
            </div>
            <div>
              <dt>{t('wc.stock.lot.expiry')}</dt>
              <dd>
                {lot?.expiryDate ? day(lot.expiryDate) : t('wc.stock.lots.notTracked')}
                {lot?.expiryDate && lot.daysLeft !== null ? <span>{t('wc.stock.lot.expiryDays', { days: lot.daysLeft })}</span>
                  : category ? <span>{category}</span> : null}
              </dd>
            </div>
          </dl>
          {shipment && hasAct(shipment) ? (
            <button type="button" className={styles.textLink} onClick={() => act.download(shipment)} disabled={act.busy === shipment.id}>
              {t('wc.stock.lot.act')}<Download aria-hidden />
            </button>
          ) : null}
        </div>
      ) : null}
    </Dialog>
  );
}

// ── Harakat manbasi (holatlar 2.2) ─────────────────────────────────────────

const SOURCE_ICON: Record<MovementKind, LucideIcon> = {
  RECEIVED: PackageCheck, RESERVED: ShoppingBag, RELEASED: Undo2, SHIPPED: Truck, RETURNED: Undo2, DEFECT: CircleX, WRITTEN_OFF: CircleMinus,
  TO_WHOLESALER: Truck,
};
const SOURCE_TONE: Record<MovementKind, 'success' | 'action' | 'neutral' | 'warning' | 'danger'> = {
  RECEIVED: 'success', RESERVED: 'action', RELEASED: 'neutral', SHIPPED: 'warning', RETURNED: 'neutral', DEFECT: 'danger', WRITTEN_OFF: 'danger',
  TO_WHOLESALER: 'warning',
};

export function SourceDialog({ movement, returnAct, onClose }: { movement: StockMovement | null; returnAct: string | null; onClose: () => void }) {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const text = useMovementText();
  const [busy, setBusy] = useState(false);
  // Noma'lum harakat turi (backend yangi tur qo'shsa) — umumiy ikonka, oyna yiqilmaydi.
  const kind = movement ? movementKind(movement) : null;
  const Icon = (kind ? SOURCE_ICON[kind] : undefined) ?? Info;
  const act = movement?.act ?? null;
  const defect = movement?.type === 'DEFECT';
  // Optovikka topshirish (OT-…): manba va hujjat — optovikka topshirish akti, Elchi'ga topshirish (T-…) emas.
  const toWholesaler = kind === 'TO_WHOLESALER';
  const sourceNote = movement
    ? defect ? t(movement.source.kind === 'SHIPMENT' ? 'wc.stock.sourceNote.defectReceiving' : 'wc.stock.sourceNote.defectReturn') : t(`wc.stock.sourceNote.${kind}` as TranslationKey)
    : '';
  const actLabel = act
    ? toWholesaler ? 'wc.stock.source.openWholesalerAct' : act.kind === 'DEFECT' ? 'wc.stock.source.openDefectAct' : act.kind === 'HANDOVER' ? 'wc.stock.source.openHandoverAct' : 'wc.stock.source.openReceivingAct'
    : null;
  const sourceText = movement
    ? toWholesaler ? t('wc.stock.sourceKind.TO_WHOLESALER', { number: movement.source.number }) : t(`wc.stock.sourceKind.${movement.source.kind}` as TranslationKey, { number: movement.source.number })
    : '';

  const openAct = () => {
    if (!act) return;
    setBusy(true);
    const request = act.kind === 'RECEIVING' ? downloadCabinetShipmentAct(act.id, `${act.number}-akt.pdf`) : downloadStockAct(act.id, `${act.number}.pdf`);
    request
      .catch((error: unknown) => void message.error(`${t('wc.stock.source.actFailed')}: ${getApiErrorMessage(error)}`))
      .finally(() => setBusy(false));
  };

  return (
    <Dialog
      open={movement !== null}
      title={t('wc.stock.source.title')}
      description={movement ? t('wc.stock.source.sub', { type: text.labelOf(movement), product: movement.productName, time: tashkentDateTime(movement.at).slice(-5) }) : undefined}
      icon={<Icon size={20} />}
      tone={kind ? SOURCE_TONE[kind] : 'action'}
      width={480}
      onClose={onClose}
      testId="stock-source-dialog"
      footer={
        actLabel ? (
          <>
            <DialogCancel onClick={onClose}>{t('wc.stock.lot.close')}</DialogCancel>
            <DialogPrimary shortcut={false} icon={<Download aria-hidden />} saving={busy} savingLabel={t('wc.stock.csvDialog.downloading')} onClick={openAct}>{t(actLabel)}</DialogPrimary>
          </>
        ) : <DialogPrimary shortcut={false} onClick={onClose}>{t('wc.stock.lot.close')}</DialogPrimary>
      }
    >
      {movement ? (
        <div className={styles.dialogBody}>
          <dl className={styles.facts}>
            <div><dt>{t('wc.stock.source.time')}</dt><dd>{tashkentDateTime(movement.at)}</dd></div>
            <div>
              <dt>{t('wc.stock.source.action')}</dt>
              <dd>{`${text.labelOf(movement)} · ${signed(movement.quantity)}`}<span>{t(`wc.stock.effect.${kind}` as TranslationKey)}</span></dd>
            </div>
            <div>
              <dt>{t('wc.stock.source.product')}</dt>
              <dd>{movement.productName}{movement.lotNumber ? <span>{t('wc.stock.source.lot', { number: movement.lotNumber })}</span> : null}</dd>
            </div>
            <div>
              <dt>{t('wc.stock.source.source')}</dt>
              <dd>{sourceText}<span>{sourceNote}</span></dd>
            </div>
            {act ? (
              <div><dt>{t('wc.stock.source.document')}</dt><dd>{toWholesaler ? t('wc.stock.actKind.TO_WHOLESALER', { number: act.number }) : t(`wc.stock.actKind.${act.kind}` as TranslationKey, { number: act.number })}</dd></div>
            ) : null}
          </dl>
          {defect ? (
            <p className={styles.info}>
              <Info aria-hidden />
              <span>{returnAct ? t('wc.stock.source.noteDefect', { act: returnAct }) : t('wc.stock.source.noteDefectNoAct')}</span>
            </p>
          ) : null}
        </div>
      ) : null}
    </Dialog>
  );
}

// ── CSV eksport (holatlar 2.3) ─────────────────────────────────────────────

type CsvKind = 'sku' | 'moves';

interface CsvDialogProps {
  open: boolean;
  rows: readonly SkuRow[];
  asOf: string;
  /** Harakatlar jurnali mavjud emas (taklif 404) — ikkinchi variant o'chiq. */
  movesAvailable: boolean;
  period: MovementPeriod;
  onClose: () => void;
}

export function CsvDialog({ open, rows, asOf, movesAvailable, period: initialPeriod, onClose }: CsvDialogProps) {
  return open ? <CsvDialogBody rows={rows} asOf={asOf} movesAvailable={movesAvailable} initialPeriod={initialPeriod} onClose={onClose} /> : null;
}

function CsvDialogBody({ rows, asOf, movesAvailable, initialPeriod, onClose }: Omit<CsvDialogProps, 'open' | 'period'> & { initialPeriod: MovementPeriod }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const text = useMovementText();
  const periodLabel = usePeriodLabel();
  const ids = { name: useId(), period: useId() };
  const [kind, setKind] = useState<CsvKind>('sku');
  const [period, setPeriod] = useState<MovementPeriod>(initialPeriod);
  const today = tashkentDate();
  const range = movementRange(period, today);
  const moves = useStockMovementsQuery(range, movesAvailable);
  const items = moves.data?.items ?? [];
  const dash = t('wc.stock.dash');

  const download = () => {
    if (kind === 'sku') {
      const csv = buildCsv<SkuRow>([
        { header: t('wc.stock.csvCol.product'), value: (row) => row.name },
        { header: t('wc.stock.csvCol.barcode'), value: (row) => row.barcode },
        { header: t('wc.stock.col.onHand'), value: (row) => row.onHand },
        { header: t('wc.stock.col.reserved'), value: (row) => row.reserved },
        { header: t('wc.stock.col.available'), value: (row) => row.available },
        { header: t('wc.stock.col.incoming'), value: (row) => row.inTransit },
        { header: t('wc.stock.col.returning'), value: (row) => row.returning },
        { header: t('wc.stock.col.defect'), value: (row) => row.defective },
      ], rows);
      const name = csvFileName('qoldiq', today, today);
      saveCsv(csv, name);
      notification.success({ title: t('wc.stock.csvDialog.saved'), description: t('wc.stock.csvDialog.savedText', { name, count: rows.length }), placement: 'bottomRight', duration: 4 });
      onClose();
      return;
    }
    const list = items;
    const csv = buildCsv<StockMovement>([
      { header: t('wc.stock.csvCol.time'), value: (item) => tashkentDateTime(item.at) },
      { header: t('wc.stock.csvCol.type'), value: (item) => text.labelOf(item) },
      { header: t('wc.stock.csvCol.product'), value: (item) => item.productName },
      { header: t('wc.stock.csvCol.quantity'), value: (item) => item.quantity },
      { header: t('wc.stock.csvCol.onHand'), value: (item) => item.onHand },
      { header: t('wc.stock.csvCol.reserved'), value: (item) => item.reserved },
      { header: t('wc.stock.csvCol.lot'), value: (item) => item.lotNumber },
      { header: t('wc.stock.csvCol.source'), value: (item) => `${text.docNumber(item)} · ${text.reason(item)}` },
      { header: t('wc.stock.csvCol.act'), value: (item) => item.act?.number ?? null },
    ], list);
    const name = csvFileName('harakatlar', range.from, range.to);
    saveCsv(csv, name);
    notification.success({ title: t('wc.stock.csvDialog.saved'), description: t('wc.stock.csvDialog.savedText', { name, count: list.length }), placement: 'bottomRight', duration: 4 });
    onClose();
  };

  const waiting = kind === 'moves' && (moves.isPending || moves.isFetching) && !moves.data;
  return (
    <Dialog
      open
      title={t('wc.stock.csvDialog.title')}
      description={t('wc.stock.csvDialog.sub')}
      icon={<FileSpreadsheet size={20} />}
      width={480}
      onClose={onClose}
      testId="stock-csv-dialog"
      footer={
        <>
          <DialogCancel onClick={onClose}>{t('wc.stock.csvDialog.cancel')}</DialogCancel>
          <DialogPrimary
            shortcut={false}
            icon={<Download aria-hidden />}
            saving={waiting}
            savingLabel={t('wc.stock.csvDialog.downloading')}
            disabled={kind === 'moves' && moves.isError}
            onClick={download}
          >
            {t('wc.stock.csvDialog.download')}
          </DialogPrimary>
        </>
      }
    >
      <div className={styles.dialogBody} data-gap="14">
        <fieldset className={styles.choices}>
          <legend>{t('wc.stock.csvDialog.what')}</legend>
          <label className={styles.choice}>
            <input type="radio" name={ids.name} checked={kind === 'sku'} onChange={() => setKind('sku')} />
            <span>
              <span>{t('wc.stock.csvDialog.sku')}</span>
              <span>{t('wc.stock.csvDialog.skuSub', { time: asOf, count: rows.length })}</span>
            </span>
          </label>
          <label className={styles.choice}>
            <input type="radio" name={ids.name} checked={kind === 'moves'} disabled={!movesAvailable} onChange={() => setKind('moves')} />
            <span>
              <span>{t('wc.stock.csvDialog.moves')}</span>
              <span>
                {!movesAvailable ? t('wc.stock.csvDialog.movesUnavailable')
                  : moves.data ? t('wc.stock.csvDialog.movesSub', { period: t(`wc.stock.periodShort.${period}`), count: items.length })
                    : t('wc.stock.csvDialog.movesSubPlain')}
              </span>
            </span>
          </label>
        </fieldset>
        <div>
          <label className={styles.fieldLabel} htmlFor={ids.period}>{t('wc.stock.csvDialog.period')}</label>
          <div className={styles.select}>
            <select id={ids.period} value={period} disabled={!movesAvailable} onChange={(event) => setPeriod(event.target.value as MovementPeriod)}>
              {MOVEMENT_PERIODS.map((value) => <option key={value} value={value}>{periodLabel(value, today)}</option>)}
            </select>
            <ChevronDown aria-hidden />
          </div>
        </div>
        <p className={styles.info}><Info aria-hidden /><span>{t('wc.stock.csvDialog.utf')}</span></p>
        {kind === 'moves' && moves.isError ? <p className={styles.info}>{dash} {t('wc.stock.moves.failed')}</p> : null}
      </div>
    </Dialog>
  );
}
