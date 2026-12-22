import { App } from 'antd';
import { Ban, CircleCheck, CircleX, Ellipsis, MapPin, Pencil, Plus, Printer } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useCurrentUserQuery } from '../../../features/auth/api/useCurrentUserQuery';
import { isMissingRoute } from '../../../features/skuCells/api/skuCellsApi';
import { useCreateCellsMutation, useMarkCellLabelsMutation, useUpdateCellMutation } from '../../../features/skuCells/api/skuCellsQueries';
import { cellRange, compareCells, parseCell } from '../../../features/skuCells/lib/cellAddress';
import { cellLabelDocument, CELL_LABELS_PER_PAGE } from '../../../features/skuCells/lib/labelDocument';
import { cellQuantity, findCell, isCellOccupied } from '../../../features/skuCells/lib/skuView';
import type { CellsDirectory, WarehouseCell } from '../../../features/skuCells/model/skuCellsTypes';
import { BarcodeSvg } from '../../../features/skuCells/ui/BarcodeSvg';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { printHtmlDocument } from '../../../shared/lib/printText';
import { tashkentClock, tashkentDate, tashkentDay } from '../../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import type { CellAction } from './hooks';
import { dayOf, useActionError, useCellActions, useCellDescription } from './hooks';
import styles from './Dialogs.module.css';

const ZONES = Array.from({ length: 26 }, (_, index) => String.fromCharCode(65 + index));
const toInt = (value: string) => (/^\d{1,2}$/.test(value) ? Number(value) : Number.NaN);

/** Manzil tekshiruvi: band manzil (kimda) va boshqa zonadagi shu raqamli javon. */
function useAddressCheck(directory: CellsDirectory | undefined, codes: string[], zone: string, rack: number, except?: string) {
  const { t } = useTranslation();
  return useMemo(() => {
    const items = directory?.items ?? [];
    const taken = codes.map((code) => items.find((cell) => cell.code.toUpperCase() === code && cell.code !== except)).find(Boolean) ?? null;
    if (taken) {
      const quantity = cellQuantity(taken);
      return {
        field: 'level' as const,
        title: t('skc.add.takenHead'),
        text: isCellOccupied(taken)
          ? t('skc.add.takenOccupied', { code: taken.code, name: taken.skus.map((sku) => sku.productName).join(', ') || t('skc.cells.moreSkus', { count: taken.skuCount }), count: quantity })
          : t('skc.add.takenFree', { code: taken.code }),
      };
    }
    const other = items.find((cell) => cell.code !== except && parseCell(cell.code)?.rack === rack && parseCell(cell.code)?.zone !== zone);
    if (other) return { field: 'rack' as const, title: t('skc.add.takenTitle'), text: t('skc.add.rackTaken', { rack, zone: parseCell(other.code)?.zone ?? '' }) };
    return null;
  }, [directory, codes, zone, rack, except, t]);
}

function FieldError({ text }: { text: string }) {
  return <span className={styles.fieldError}><CircleX aria-hidden />{text}</span>;
}

interface AddCellDialogProps {
  directory: CellsDirectory | undefined;
  onClose: () => void;
  onPrint: (codes: string[]) => void;
}

/**
 * «Yacheyka qo'shish» (ombor-yacheykalar 3-bo'lim): bitta yoki bir nechta (qavatlar oralig'i); band manzil — xato.
 * BE-59: har manzil — alohida `POST /warehouse/cells {code, zone}`; takror kod — 409 `CELL_EXISTS` (server xabari).
 */
export function AddCellDialog({ directory, onClose, onPrint }: AddCellDialogProps) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const describe = useCellDescription();
  const actionError = useActionError();
  const create = useCreateCellsMutation();
  const defaults = useMemo(() => {
    const parsed = (directory?.items ?? []).map((cell) => parseCell(cell.code)).filter((item): item is NonNullable<typeof item> => Boolean(item));
    const last = parsed.sort((a, b) => a.zone.localeCompare(b.zone) || a.rack - b.rack || a.level - b.level).at(-1);
    return last ? { zone: last.zone, rack: last.rack, level: Math.min(20, last.level + 1) } : { zone: 'A', rack: 1, level: 1 };
  }, [directory]);
  const [mode, setMode] = useState<'single' | 'range'>('single');
  const [zone, setZone] = useState(defaults.zone);
  const [rack, setRack] = useState(String(defaults.rack).padStart(2, '0'));
  const [level, setLevel] = useState(String(defaults.level));
  const [from, setFrom] = useState('1');
  const [to, setTo] = useState('3');
  const [printNow, setPrintNow] = useState(true);
  const [serverError, setServerError] = useState<string | null>(null);
  const rackNo = toInt(rack);
  const levelFrom = mode === 'single' ? toInt(level) : toInt(from);
  const levelTo = mode === 'single' ? toInt(level) : toInt(to);
  const codes = useMemo(() => cellRange(zone, rackNo, levelFrom, levelTo), [zone, rackNo, levelFrom, levelTo]);
  const conflict = useAddressCheck(directory, codes, zone, rackNo);
  const newRack = Number.isInteger(rackNo) && !(directory?.items ?? []).some((cell) => parseCell(cell.code)?.rack === rackNo);
  const invalid = codes.length === 0;

  const submit = () => {
    if (invalid || conflict) return;
    setServerError(null);
    create.mutate({ zone, codes }, {
      onSuccess: (created) => {
        notification.success({ title: t('skc.add.done', { count: created.length }), placement: phone ? 'top' : 'bottomRight', duration: 4 });
        onClose();
        if (printNow) onPrint(created.map((cell) => cell.code));
      },
      onError: (error) => setServerError(actionError(error)),
    });
  };

  return (
    <Dialog
      open
      title={t('skc.add.title')}
      description={t('skc.add.desc')}
      icon={<Plus />}
      locked={create.isPending}
      onClose={onClose}
      testId="add-cell-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={create.isPending}>{t('skc.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} disabled={invalid || Boolean(conflict)} saving={create.isPending} savingLabel={t('skc.add.saving')} shortcut={false}>
            {codes.length > 1 ? t('skc.add.submitMany', { count: codes.length }) : t('skc.add.submit')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={styles.form}>
        <p className={styles.note}>{t('skc.add.rule')}</p>
        <div className={styles.field}>
          <span className={styles.label}>{t('skc.add.how')}</span>
          <span className={styles.segmented}>
            <button type="button" aria-pressed={mode === 'single'} onClick={() => setMode('single')}>{t('skc.add.single')}</button>
            <button type="button" aria-pressed={mode === 'range'} onClick={() => setMode('range')}>{t('skc.add.range')}</button>
          </span>
        </div>
        <div className={mode === 'single' ? styles.row3 : styles.row}>
          <label className={styles.field}>
            <span className={styles.label}>{t('skc.add.zone')} <em>*</em></span>
            <select className={styles.selectInput} value={zone} onChange={(event) => { setZone(event.target.value); setServerError(null); }}>
              {ZONES.map((item) => <option key={item} value={item}>{t('skc.map.zone', { zone: item })}</option>)}
            </select>
          </label>
          <label className={styles.field}>
            <span className={styles.label}>{t('skc.add.rack')} <em>*</em></span>
            <input className={styles.input} inputMode="numeric" maxLength={2} value={rack} aria-invalid={conflict?.field === 'rack' || undefined} onChange={(event) => { setRack(event.target.value.replace(/\D/g, '').slice(0, 2)); setServerError(null); }} onBlur={() => rack && setRack(rack.padStart(2, '0'))} />
            {conflict?.field === 'rack' ? <FieldError text={t('skc.add.rackBusy')} /> : newRack ? <span className={styles.hint}>{t('skc.add.newRack')}</span> : null}
          </label>
          {mode === 'single' ? (
            <label className={styles.field}>
              <span className={styles.label}>{t('skc.add.level')} <em>*</em></span>
              <input className={styles.input} inputMode="numeric" maxLength={2} value={level} aria-invalid={conflict?.field === 'level' || undefined} onChange={(event) => { setLevel(event.target.value.replace(/\D/g, '').slice(0, 2)); setServerError(null); }} />
              {conflict?.field === 'level' ? <FieldError text={t('skc.add.addressBusy')} /> : null}
            </label>
          ) : null}
        </div>
        {mode === 'range' ? (
          <div className={styles.row}>
            <label className={styles.field}>
              <span className={styles.label}>{t('skc.add.levelFrom')} <em>*</em></span>
              <input className={styles.input} inputMode="numeric" maxLength={2} value={from} onChange={(event) => setFrom(event.target.value.replace(/\D/g, '').slice(0, 2))} />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>{t('skc.add.levelTo')} <em>*</em></span>
              <input className={styles.input} inputMode="numeric" maxLength={2} value={to} onChange={(event) => setTo(event.target.value.replace(/\D/g, '').slice(0, 2))} />
            </label>
          </div>
        ) : null}
        {invalid ? <p className={styles.error} role="alert">{t('skc.add.invalid')}</p> : conflict ? (
          <div className={styles.callout} data-tone="danger" role="alert" data-testid="add-cell-conflict">
            <CircleX aria-hidden />
            <div><p className={styles.calloutTitle}>{conflict.title}</p><p>{conflict.text}</p></div>
          </div>
        ) : codes.length === 1 ? (
          <div className={styles.newCell} data-testid="add-cell-preview">
            <span>{t('skc.add.previewOne')}</span>
            <strong><MapPin aria-hidden />{codes[0]}</strong>
            <span>{describe(codes[0])}</span>
          </div>
        ) : (
          <div className={styles.newCell} data-testid="add-cell-preview">
            <span>{t('skc.add.previewMany', { count: codes.length })}</span>
            <span className={styles.codes}>{codes.map((code) => <span key={code}>{code}</span>)}</span>
            <span>{t('skc.add.rangeDesc', { zone, rack: rackNo, from: levelFrom, to: levelTo })}</span>
          </div>
        )}
        <label className={styles.check}>
          <input type="checkbox" checked={printNow} onChange={(event) => setPrintNow(event.target.checked)} aria-label={t('skc.add.printNow')} />
          <span>{t('skc.add.printNow')}<small>{t('skc.add.printNowNote')}</small></span>
        </label>
        {serverError ? <p className={styles.error} role="alert" data-testid="add-cell-error">{serverError}</p> : null}
      </div>
    </Dialog>
  );
}

/** «Manzilni tahrirlash» — faqat bo'sh yacheyka (BE-59 `PATCH /warehouse/cells/{id} {code, zone}`); eski yorliq endi o'qilmaydi. */
export function EditCellDialog({ cell, directory, onClose }: { cell: WarehouseCell; directory: CellsDirectory | undefined; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const describe = useCellDescription();
  const actionError = useActionError();
  const rename = useUpdateCellMutation();
  const parts = parseCell(cell.code);
  const [zone, setZone] = useState(parts?.zone ?? 'A');
  const [rack, setRack] = useState(String(parts?.rack ?? 1).padStart(2, '0'));
  const [level, setLevel] = useState(String(parts?.level ?? 1));
  const [serverError, setServerError] = useState<string | null>(null);
  const rackNo = toInt(rack);
  const levelNo = toInt(level);
  const codes = useMemo(() => cellRange(zone, rackNo, levelNo), [zone, rackNo, levelNo]);
  const next = codes[0] ?? null;
  const conflict = useAddressCheck(directory, codes, zone, rackNo, cell.code);
  const same = next === cell.code;

  const submit = () => {
    if (!next || same || conflict || !cell.id) return;
    setServerError(null);
    rename.mutate({ id: cell.id, code: next, zone }, {
      onSuccess: () => {
        notification.success({ title: t('skc.edit.done', { code: next }), placement: phone ? 'top' : 'bottomRight', duration: 4 });
        onClose();
      },
      onError: (error) => setServerError(actionError(error)),
    });
  };
  return (
    <Dialog
      open
      title={t('skc.edit.title')}
      description={cell.code}
      icon={<Pencil />}
      locked={rename.isPending}
      onClose={onClose}
      testId="edit-cell-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={rename.isPending}>{t('skc.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} disabled={!next || same || Boolean(conflict)} saving={rename.isPending} savingLabel={t('skc.edit.saving')} shortcut={false}>{t('skc.edit.submit')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.form}>
        <p className={styles.note}>{t('skc.add.rule')}</p>
        <div className={styles.row3}>
          <label className={styles.field}>
            <span className={styles.label}>{t('skc.add.zone')} <em>*</em></span>
            <select className={styles.selectInput} value={zone} onChange={(event) => setZone(event.target.value)}>
              {ZONES.map((item) => <option key={item} value={item}>{t('skc.map.zone', { zone: item })}</option>)}
            </select>
          </label>
          <label className={styles.field}>
            <span className={styles.label}>{t('skc.add.rack')} <em>*</em></span>
            <input className={styles.input} inputMode="numeric" maxLength={2} value={rack} onChange={(event) => setRack(event.target.value.replace(/\D/g, '').slice(0, 2))} />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>{t('skc.add.level')} <em>*</em></span>
            <input className={styles.input} inputMode="numeric" maxLength={2} value={level} onChange={(event) => setLevel(event.target.value.replace(/\D/g, '').slice(0, 2))} />
          </label>
        </div>
        {!next ? <p className={styles.error} role="alert">{t('skc.add.invalid')}</p> : conflict ? (
          <div className={styles.callout} data-tone="danger" role="alert">
            <CircleX aria-hidden />
            <div><p className={styles.calloutTitle}>{conflict.title}</p><p>{conflict.text}</p></div>
          </div>
        ) : (
          <div className={styles.newCell}>
            <span>{t('skc.edit.preview')}</span>
            <strong>{next}</strong>
            <span>{describe(next)}</span>
          </div>
        )}
        <p className={styles.note}>{t('skc.edit.note')}</p>
        {serverError ? <p className={styles.error} role="alert">{serverError}</p> : null}
      </div>
    </Dialog>
  );
}

/**
 * Yacheykani nofaol qilish yoki qayta faollashtirish (BE-59 `PATCH /warehouse/cells/{id} {isActive}`): yacheyka
 * o'chirilmaydi — tarix va partiya havolalari saqlanadi; nofaol yacheykaga ko'chirish va qabul bo'lmaydi.
 */
export function CellActiveDialog({ cell, active, onClose }: { cell: WarehouseCell; active: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const actionError = useActionError();
  const update = useUpdateCellMutation();
  const [serverError, setServerError] = useState<string | null>(null);
  const submit = () => {
    if (!cell.id) return;
    setServerError(null);
    update.mutate({ id: cell.id, isActive: active }, {
      onSuccess: () => {
        notification.success({ title: t(active ? 'skc.active.doneOn' : 'skc.active.doneOff', { code: cell.code }), placement: phone ? 'top' : 'bottomRight', duration: 4 });
        onClose();
      },
      onError: (error) => setServerError(actionError(error)),
    });
  };
  return (
    <Dialog
      open
      title={t(active ? 'skc.active.titleOn' : 'skc.active.titleOff', { code: cell.code })}
      icon={active ? <CircleCheck /> : <Ban />}
      tone={active ? 'action' : 'danger'}
      locked={update.isPending}
      onClose={onClose}
      testId="cell-active-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={update.isPending}>{t('skc.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} danger={!active} saving={update.isPending} savingLabel={t('skc.edit.saving')} shortcut={false}>
            {t(active ? 'skc.active.submitOn' : 'skc.active.submitOff')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={styles.form}>
        <p className={styles.note}>{t(active ? 'skc.active.textOn' : 'skc.active.textOff')}</p>
        {serverError ? <p className={styles.error} role="alert">{serverError}</p> : null}
      </div>
    </Dialog>
  );
}

/**
 * «Yacheyka yorliqlari» (ombor-yacheykalar 3-bo'lim, hujjat-shtrix-kod 2-bet): A4, har yorliq 180 × 50 mm, Code 128
 * ichida manzil. Chop etilgach — «chop etildi» belgisi serverga (taklif §5); server bermasa — rostini aytadi.
 */
export function CellLabelsDialog({ codes, directory, onClose }: { codes: string[]; directory: CellsDirectory | undefined; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const describe = useCellDescription();
  const actionError = useActionError();
  const user = useCurrentUserQuery().data;
  const mark = useMarkCellLabelsMutation();
  const today = tashkentDate();
  const all = useMemo(() => [...(directory?.items ?? [])].sort((a, b) => compareCells(a.code, b.code)), [directory]);
  const list = codes.length
    ? codes.map((code): WarehouseCell => findCell(directory, code) ?? { id: null, code, zone: null, isActive: true, quantity: 0, skuCount: 0, createdAt: null, labelPrintedAt: null, skus: [] })
    : all;
  const unlabelledOnly = Boolean(directory?.labels) && codes.length > 0 && list.every((cell) => !cell.labelPrintedAt);
  const [checked, setChecked] = useState<Set<string>>(() => new Set(codes));
  const selected = list.filter((cell) => checked.has(cell.code));
  const preview = selected[0] ?? null;
  const created = (cell: WarehouseCell) => {
    if (!cell.createdAt) return describe(cell.code) ?? '';
    const when = tashkentDate(Date.parse(cell.createdAt)) === today ? t('skc.labels.createdToday', { time: tashkentClock(Date.parse(cell.createdAt)) }) : dayOf(cell.createdAt);
    return t('skc.labels.created', { desc: describe(cell.code) ?? cell.code, when });
  };
  const toggle = (code: string) => setChecked((current) => {
    const next = new Set(current);
    if (next.has(code)) next.delete(code);
    else next.add(code);
    return next;
  });

  const print = () => {
    if (!selected.length) return;
    const printed = selected.map((cell) => cell.code);
    const doc = cellLabelDocument({
      cells: selected.map((cell) => ({ code: cell.code, description: describe(cell.code) })),
      title: t('skc.labels.docHeading'),
      kicker: t('skc.labels.kicker'),
      docKicker: t('skc.labels.docKicker'),
      countLine: t('skc.cells.count', { count: selected.length }),
      date: tashkentDay(),
      heading: t('skc.labels.docHeading'),
      subtitle: t('skc.labels.docSub'),
      tag: t('skc.labels.kicker'),
      cutNote: t('skc.labels.docCut'),
      footer: (page, total) => t('skc.labels.docFooter', { codes: printed.join(', '), page, total }),
      printedLine: t('skc.label.printed', { date: tashkentDay(), time: tashkentClock(), user: user?.name ?? '—' }),
    });
    printHtmlDocument(doc.title, doc.body, doc.css);
    onClose();
    // Dialog yopiladi — `mutate` callbacklari unmountdan keyin chaqirilmaydi, shuning uchun promise orqali.
    mark.mutateAsync(printed).catch((error: unknown) => {
      const placement = phone ? 'top' : 'bottomRight';
      if (isMissingRoute(error)) notification.info({ title: t('skc.labels.markMissing'), placement, duration: 5 });
      else notification.warning({ title: t('skc.labels.markFailed'), description: actionError(error), placement, duration: 6 });
    });
  };

  return (
    <Dialog
      open
      title={t('skc.labels.title')}
      description={t('skc.labels.selected', { count: selected.length })}
      icon={<Printer />}
      onClose={onClose}
      testId="cell-labels-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose}>{t('skc.cancel')}</DialogCancel>
          <DialogPrimary onClick={print} disabled={!selected.length} icon={<Printer />} shortcut={false}>{t('skc.labels.submit', { count: selected.length })}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.form}>
        <fieldset className={styles.options}>
          <span className={styles.label}>{t(unlabelledOnly ? 'skc.labels.listUnlabelled' : 'skc.labels.listAll')}</span>
          {list.map((cell) => (
            <label key={cell.code} className={styles.check}>
              <input type="checkbox" checked={checked.has(cell.code)} onChange={() => toggle(cell.code)} />
              <span>{cell.code}<small>{created(cell)}</small></span>
            </label>
          ))}
        </fieldset>
        <fieldset className={styles.options}>
          <span className={styles.label}>{t('skc.label.format')}</span>
          <label className={styles.option}>
            <input type="radio" name="skc-cell-format" checked readOnly />
            <span className={styles.optionText}><strong>{t('skc.labels.a4')}</strong><span>{t('skc.labels.a4Note', { sheets: Math.max(1, Math.ceil(selected.length / CELL_LABELS_PER_PAGE)) })}</span></span>
          </label>
          <label className={styles.option}>
            <input type="radio" name="skc-cell-format" disabled />
            <span className={styles.optionText}><strong>{t('skc.label.thermal')}</strong><span>{t('skc.label.thermalNote')}</span></span>
          </label>
        </fieldset>
        {preview ? (
          <div className={styles.field}>
            <span className={styles.label}>{t('skc.label.preview')}</span>
            <div className={styles.preview}>
              <div className={styles.cellLabel} data-testid="cell-label-preview">
                <div>
                  <small>{t('skc.labels.kicker')}</small>
                  <strong>{preview.code}</strong>
                  {describe(preview.code) ? <span>{describe(preview.code)}</span> : null}
                </div>
                <BarcodeSvg value={preview.code} format="code128" barHeight={34} testId="cell-label-barcode" />
              </div>
            </div>
          </div>
        ) : null}
        <p className={styles.note}>{t('skc.labels.note')}</p>
      </div>
    </Dialog>
  );
}

/** Telefon: yacheyka kartasidagi ⋯ — amallar varag'i (tahrirlash va o'chirish sababi bilan o'chiq). */
export function CellActionsSheet({ cell, fromStock, onAction, onClose }: { cell: WarehouseCell; fromStock: boolean; onAction: (action: CellAction) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const actions = useCellActions()(cell, fromStock);
  return (
    <Dialog open title={t('skc.cell.actions', { code: cell.code })} icon={<Ellipsis />} tone="neutral" onClose={onClose} testId="cell-actions-sheet">
      <ul className={styles.menu}>
        {actions.map((action) => (
          <li key={action.key}>
            <button type="button" disabled={action.disabled} data-danger={action.danger || undefined} onClick={() => { onClose(); window.setTimeout(() => onAction(action.key)); }}>
              {action.icon}
              <span>{action.label}{action.hint ? <small>{action.hint}</small> : null}</span>
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

