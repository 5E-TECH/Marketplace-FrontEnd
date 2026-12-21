import { App } from 'antd';
import { ArrowLeftRight, Info, Pencil, Printer, ScanLine, Send } from 'lucide-react';
import { useMemo, useState, type KeyboardEvent } from 'react';
import { useCurrentUserQuery } from '../../../features/auth/api/useCurrentUserQuery';
import { useAdjustRequestMutation, useMoveSkuMutation, useSkuBatches } from '../../../features/skuCells/api/skuCellsQueries';
import { normalizeCell, parseCell } from '../../../features/skuCells/lib/cellAddress';
import { skuLabelDocument } from '../../../features/skuCells/lib/labelDocument';
import { findCell, freeLabelledCells, isCellOccupied, skuCodeOf } from '../../../features/skuCells/lib/skuView';
import type { AdjustKind, CellsDirectory, SkuBatch, SkuRow } from '../../../features/skuCells/model/skuCellsTypes';
import { BarcodeSvg } from '../../../features/skuCells/ui/BarcodeSvg';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { printHtmlDocument } from '../../../shared/lib/printText';
import { tashkentClock, tashkentDay } from '../../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { dayOf, useActionError, useCellDescription } from './hooks';
import styles from './Dialogs.module.css';

const isValidAddress = (value: string) => /^[A-Za-z0-9][A-Za-z0-9-]{0,31}$/.test(value);

/** «Yacheykani o'zgartirish» (ombor-sku 3-bo'lim): skan yoki bo'sh (yorlig'i chop etilgan) yacheyka; hamma dona ko'chadi. */
export function MoveDialog({ row, directory, onClose }: { row: SkuRow; directory: CellsDirectory | undefined; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const describe = useCellDescription();
  const actionError = useActionError();
  const move = useMoveSkuMutation();
  const [typed, setTyped] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [serverError, setServerError] = useState<string | null>(null);
  const free = freeLabelledCells(directory, row.cell);
  const unlabelled = directory?.source === 'server' ? directory.items.filter((cell) => !cell.labelPrintedAt && !isCellOccupied(cell)).map((cell) => cell.code) : [];
  const current = row.cell ? parseCell(row.cell) : null;
  const target = typed.trim() ? normalizeCell(typed) : picked;

  const clientError = useMemo(() => {
    if (!target) return null;
    if (!isValidAddress(target)) return t('skc.move.unknownCell', { code: target });
    if (row.cell && normalizeCell(row.cell) === target) return t('skc.move.sameCell', { code: target });
    if (directory?.source !== 'server') return null;
    const cell = findCell(directory, target);
    if (!cell) return t('skc.move.unknownCell', { code: target });
    const other = cell.skus.find((sku) => sku.variantId !== row.variantId);
    return other ? t('skc.move.occupied', { code: target, name: other.productName }) : null;
  }, [target, row, directory, t]);
  const targetCell = target ? findCell(directory, target) : null;
  const noLabel = directory?.source === 'server' && targetCell && !targetCell.labelPrintedAt;

  const submit = () => {
    if (!target || clientError) return;
    setServerError(null);
    move.mutate({ variantId: row.variantId, toCell: target, comment: comment.trim() || undefined }, {
      onSuccess: () => {
        notification.success({ title: t('skc.move.done', { name: row.name, code: target }), placement: phone ? 'top' : 'bottomRight', duration: 4 });
        onClose();
      },
      onError: (error) => setServerError(actionError(error)),
    });
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      submit();
    }
  };

  return (
    <Dialog
      open
      title={t('skc.move.title')}
      description={`${row.name} · ${skuCodeOf(row)}`}
      icon={<ArrowLeftRight />}
      locked={move.isPending}
      onClose={onClose}
      testId="move-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={move.isPending}>{t('skc.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} disabled={!target || Boolean(clientError)} saving={move.isPending} savingLabel={t('skc.move.saving')} shortcut={false}>
            {target && !clientError ? t('skc.move.submit', { code: target }) : t('skc.move.submitPlain')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={styles.form}>
        <div className={styles.facts}>
          <div><span>{t('skc.move.current')}</span><strong>{row.cell ?? '—'}</strong></div>
          <div><span>{t('skc.move.moving')}</span><strong>{t('skc.move.movingValue', { count: row.onHand })}</strong></div>
          {row.reserved > 0 ? <div><span>{t('skc.move.reserved')}</span><strong>{t('skc.move.reservedValue', { count: row.reserved })}</strong></div> : null}
        </div>
        <label className={styles.field}>
          <span className={styles.label}>{t('skc.move.newCell')}</span>
          <span className={styles.scanInput}>
            <ScanLine aria-hidden />
            <input
              className={styles.input}
              type="text"
              autoComplete="off"
              maxLength={32}
              placeholder={t('skc.move.scanPlaceholder')}
              value={typed}
              aria-invalid={Boolean(typed && clientError) || undefined}
              onChange={(event) => { setTyped(event.target.value.toUpperCase()); setPicked(null); setServerError(null); }}
              onKeyDown={onKeyDown}
              data-autofocus
            />
          </span>
        </label>
        {directory?.source === 'server' ? (
          <fieldset className={styles.options} aria-label={t('skc.move.freeAria')}>
            <span className={styles.label}>{t('skc.move.orPick')}</span>
            {free.length ? free.map((cell) => {
              const parts = parseCell(cell.code);
              const sameRack = Boolean(current && parts && current.zone === parts.zone && current.rack === parts.rack);
              return (
                <label key={cell.code} className={styles.option}>
                  <input type="radio" name="skc-move-cell" checked={!typed && picked === cell.code} onChange={() => { setPicked(cell.code); setTyped(''); setServerError(null); }} />
                  <span className={styles.optionText}>
                    <strong>{cell.code}</strong>
                    <span>{(describe(cell.code) ?? '') + (sameRack ? t('skc.move.sameRack') : '')}</span>
                  </span>
                </label>
              );
            }) : <p className={styles.note}>{t('skc.move.noFree')}</p>}
          </fieldset>
        ) : null}
        {unlabelled.length ? <p className={styles.note}>{t('skc.move.unlabelledNote', { codes: unlabelled.join(', ') })}</p> : null}
        <label className={styles.field}>
          <span className={styles.label}>{t('skc.move.comment')}</span>
          <textarea className={styles.textarea} maxLength={500} placeholder={t('skc.move.commentPlaceholder')} value={comment} onChange={(event) => setComment(event.target.value)} />
        </label>
        {target && clientError ? <p className={styles.error} role="alert">{clientError}</p> : null}
        {noLabel && !clientError ? <p className={styles.note}>{t('skc.move.noLabelWarn', { code: target ?? '' })}</p> : null}
        {serverError ? <p className={styles.error} role="alert" data-testid="move-error">{serverError}</p> : null}
      </div>
    </Dialog>
  );
}

const batchDate = (batch: SkuBatch) => dayOf(batch.receivedAt ?? batch.expiryDate);
const MAX_LABELS = 210;

/** «Yorliq chop etish» — SKU yorlig'i (hujjat-shtrix-kod 1-bet): A4 stiker varag'i, 63.5 × 38.1 mm, varaqda 21 ta. */
export function SkuLabelDialog({ row, onClose }: { row: SkuRow; onClose: () => void }) {
  const { t } = useTranslation();
  const user = useCurrentUserQuery().data;
  const batches = useSkuBatches(row.variantId);
  const options = (batches.data?.items ?? []).filter((batch) => batch.state !== 'RECEIVING' && batch.batch);
  const fallback = options.filter((batch) => batch.quantity > 0).at(-1) ?? null;
  const [chosen, setChosen] = useState<string | null>(null);
  const batchKey = chosen ?? (fallback ? fallback.batch : '');
  const batch = options.find((item) => item.batch === batchKey) ?? null;
  const [count, setCount] = useState('1');
  const amount = Number(count);
  const countError = !/^\d+$/.test(count) || amount < 1 || amount > MAX_LABELS;
  const code = skuCodeOf(row);
  const batchLine = batch ? t('skc.label.batchLine', { batch: batch.batch, date: batchDate(batch) }) : null;

  const print = () => {
    if (countError) return;
    const doc = skuLabelDocument({
      name: row.name,
      wholesaler: row.wholesalerName,
      code,
      batchLine,
      count: amount,
      title: t('skc.label.docTitle', { name: row.name }),
      sheetTitle: (sheet, total) => (batch
        ? t('skc.label.sheetTitle', { batch: batch.batch, name: row.name, count: amount, sheet, total })
        : t('skc.label.sheetTitleNoBatch', { name: row.name, count: amount, sheet, total })),
      printedLine: t('skc.label.printed', { date: tashkentDay(), time: tashkentClock(), user: user?.name ?? '—' }),
    });
    printHtmlDocument(doc.title, doc.body, doc.css);
    onClose();
  };

  return (
    <Dialog
      open
      title={t('skc.label.title')}
      description={`${row.name} · ${code}`}
      icon={<Printer />}
      onClose={onClose}
      testId="sku-label-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose}>{t('skc.cancel')}</DialogCancel>
          <DialogPrimary onClick={print} disabled={countError} icon={<Printer />} shortcut={false}>{t('skc.label.print')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.form}>
        <div className={styles.row}>
          <label className={styles.field}>
            <span className={styles.label}>{t('skc.label.batch')}</span>
            <select className={styles.selectInput} value={batchKey} onChange={(event) => setChosen(event.target.value)}>
              <option value="">{t('skc.label.noBatch')}</option>
              {options.map((item) => <option key={item.batch} value={item.batch}>{t('skc.label.batchOption', { batch: item.batch, date: batchDate(item) })}</option>)}
            </select>
          </label>
          <label className={styles.field}>
            <span className={styles.label}>{t('skc.label.count')}</span>
            <span className={styles.unitInput}>
              <input className={styles.input} inputMode="numeric" value={count} aria-invalid={countError || undefined} onChange={(event) => setCount(event.target.value.replace(/\D/g, '').slice(0, 3))} />
              <span>{t('skc.label.unit')}</span>
            </span>
            {countError ? <span className={styles.error}>{t('skc.label.countError')}</span> : null}
          </label>
        </div>
        <fieldset className={styles.options}>
          <span className={styles.label}>{t('skc.label.format')}</span>
          <label className={styles.option}>
            <input type="radio" name="skc-label-format" checked readOnly />
            <span className={styles.optionText}><strong>{t('skc.label.a4Sticker')}</strong><span>{t('skc.label.a4StickerNote')}</span></span>
          </label>
          <label className={styles.option}>
            <input type="radio" name="skc-label-format" disabled />
            <span className={styles.optionText}><strong>{t('skc.label.thermal')}</strong><span>{t('skc.label.thermalNote')}</span></span>
          </label>
        </fieldset>
        <div className={styles.field}>
          <span className={styles.label}>{t('skc.label.preview')}</span>
          <div className={styles.preview}>
            <div className={styles.skuLabel} data-testid="sku-label-preview">
              <strong>{row.name}</strong>
              {row.wholesalerName ? <span>{row.wholesalerName}</span> : null}
              <BarcodeSvg value={code} barHeight={22} testId="sku-label-barcode" />
              {batchLine ? <em>{batchLine}</em> : null}
            </div>
          </div>
        </div>
        <p className={styles.note}>{t('skc.label.note')}</p>
      </div>
    </Dialog>
  );
}

/**
 * «Tuzatish yoki hisobdan chiqarish» (ombor-sku 3-bo'lim): omborchi qoldiqni o'zi o'zgartirmaydi — so'rov adminga
 * (taklif §8), tasdiqlangach qoldiq o'zgaradi. Ko'rinish: omborda / mavjud o'zgarishi, band o'zgarmaydi.
 */
export function AdjustDialog({ row, onClose }: { row: SkuRow; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const actionError = useActionError();
  const request = useAdjustRequestMutation();
  const batches = useSkuBatches(row.variantId);
  const options = (batches.data?.items ?? []).filter((batch) => batch.state === 'IN_STOCK' && batch.quantity > 0 && batch.batch);
  const [kind, setKind] = useState<AdjustKind>('CORRECTION');
  const [chosen, setChosen] = useState<string | null>(null);
  const batchKey = chosen ?? options.at(-1)?.batch ?? '';
  const batch = options.find((item) => item.batch === batchKey) ?? null;
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const amount = Number(value);
  const writeOffMax = Math.max(0, row.onHand - row.reserved);

  let error: string | null = null;
  if (!/^\d+$/.test(value)) error = t('skc.adjust.errNumber');
  else if (kind === 'CORRECTION' && amount === row.onHand) error = t('skc.adjust.errSame');
  else if (kind === 'CORRECTION' && amount < row.reserved) error = t('skc.adjust.errReserved', { count: row.reserved });
  else if (kind === 'WRITE_OFF' && (amount < 1 || amount > writeOffMax)) error = t('skc.adjust.errWriteOff', { max: writeOffMax });
  const reasonError = reason.trim().length < 3 ? t('skc.adjust.errReason') : null;
  const nextOnHand = error ? null : kind === 'CORRECTION' ? amount : row.onHand - amount;
  const nextAvailable = nextOnHand === null ? null : Math.max(0, row.available + (nextOnHand - row.onHand));

  const submit = () => {
    setTouched(true);
    if (error || reasonError) return;
    setServerError(null);
    request.mutate({ variantId: row.variantId, kind, quantity: amount, batch: batch?.batch ?? null, lotId: batch?.lotId ?? null, reason: reason.trim() }, {
      onSuccess: () => {
        notification.success({ title: t('skc.adjust.done'), placement: phone ? 'top' : 'bottomRight', duration: 4 });
        onClose();
      },
      onError: (failure) => setServerError(actionError(failure)),
    });
  };

  return (
    <Dialog
      open
      title={t('skc.adjust.title')}
      description={[row.name, row.cell].filter(Boolean).join(' · ')}
      icon={<Pencil />}
      tone="warning"
      locked={request.isPending}
      onClose={onClose}
      testId="adjust-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={request.isPending}>{t('skc.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} saving={request.isPending} savingLabel={t('skc.adjust.saving')} icon={<Send />} shortcut={false}>{t('skc.adjust.submit')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.form}>
        <fieldset className={styles.options}>
          <span className={styles.label}>{t('skc.adjust.kind')}</span>
          {(['CORRECTION', 'WRITE_OFF'] as const).map((item) => (
            <label key={item} className={styles.option}>
              <input type="radio" name="skc-adjust-kind" checked={kind === item} onChange={() => { setKind(item); setServerError(null); }} />
              <span className={styles.optionText}>
                <strong>{t(item === 'CORRECTION' ? 'skc.adjust.correction' : 'skc.adjust.writeOff')}</strong>
                <span>{t(item === 'CORRECTION' ? 'skc.adjust.correctionNote' : 'skc.adjust.writeOffNote')}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div className={styles.row}>
          <label className={styles.field}>
            <span className={styles.label}>{t('skc.adjust.batch')}</span>
            <select className={styles.selectInput} value={batchKey} onChange={(event) => setChosen(event.target.value)}>
              <option value="">{t('skc.label.noBatch')}</option>
              {options.map((item) => <option key={item.batch} value={item.batch}>{t('skc.adjust.batchOption', { batch: item.batch, count: item.quantity })}</option>)}
            </select>
          </label>
          <label className={styles.field}>
            <span className={styles.label}>{t(kind === 'CORRECTION' ? 'skc.adjust.actual' : 'skc.adjust.writeOffQty')}</span>
            <span className={styles.unitInput}>
              <input className={styles.input} inputMode="numeric" value={value} aria-invalid={(touched && Boolean(error)) || undefined} onChange={(event) => { setValue(event.target.value.replace(/\D/g, '').slice(0, 7)); setServerError(null); }} />
              <span>{t('skc.label.unit')}</span>
            </span>
          </label>
        </div>
        {value && error ? <p className={styles.error} role="alert">{error}</p> : null}
        <div className={styles.facts} data-testid="adjust-preview">
          <div><span>{t('skc.adjust.onHand')}</span><strong>{nextOnHand === null ? row.onHand : t('skc.adjust.change', { from: row.onHand, to: nextOnHand })}</strong></div>
          <div><span>{t('skc.adjust.available')}</span><strong>{nextAvailable === null ? row.available : t('skc.adjust.change', { from: row.available, to: nextAvailable })}</strong></div>
          <div><span>{t('skc.adjust.reserved')}</span><strong>{t('skc.adjust.unchanged', { count: row.reserved })}</strong></div>
        </div>
        <label className={styles.field}>
          <span className={styles.label}>{t('skc.adjust.reason')} <em>*</em></span>
          <textarea className={styles.textarea} maxLength={500} placeholder={t('skc.adjust.reasonPlaceholder')} value={reason} aria-invalid={(touched && Boolean(reasonError)) || undefined} onChange={(event) => setReason(event.target.value)} />
          {touched && reasonError ? <span className={styles.error}>{reasonError}</span> : null}
        </label>
        <div className={styles.callout}>
          <Info aria-hidden />
          <div>
            <p className={styles.calloutTitle}>{t('skc.adjust.infoTitle')}</p>
            <p>{t('skc.adjust.infoText')}</p>
          </div>
        </div>
        {serverError ? <p className={styles.error} role="alert" data-testid="adjust-error">{serverError}</p> : null}
      </div>
    </Dialog>
  );
}
