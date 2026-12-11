import { Camera, CircleX, FileText, Printer, TriangleAlert, X } from 'lucide-react';
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import type { GradedReturn, ReturnParcel } from '../../../features/returns/model/returnTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import shared from '../../WarehousePickingPage/WarehousePickingPage.module.css';
import styles from '../WarehouseReturnsPage.module.css';
import { NoticeBox } from './ScanNotice';

/** Brak rasmi: 2 tagacha, har biri 5 MB gacha (aktga qo'shiladi). */
export const PHOTO_MAX = 2;
const PHOTO_BYTES = 5 * 1024 * 1024;

const nameOf = (parcel: ReturnParcel) => parcel.items.map((item) => item.productName).join(', ');
const quantityOf = (parcel: ReturnParcel) => parcel.items.reduce((sum, item) => sum + item.quantity, 0);

function Facts({ rows }: { rows: Array<[string, ReactNode]> }) {
  return (
    <div className={styles.dlgBox}>
      <dl className={shared.facts}>
        {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
    </div>
  );
}

function Thumb({ file, onRemove, label }: { file: File; onRemove: () => void; label: string }) {
  const url = useMemo(() => URL.createObjectURL(file), [file]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return (
    <span className={styles.photoTile}>
      <img src={url} alt={file.name} />
      <button type="button" aria-label={label} onClick={onRemove}><X aria-hidden /></button>
    </span>
  );
}

/** «Brak izohi va rasm» (holatlar 7): planshet kamerasi, 2 tagacha rasm. */
export function PhotoDialog({ parcel, note, photos, onClose, onSave }: { parcel: ReturnParcel; note: string; photos: File[]; onClose: () => void; onSave: (note: string, photos: File[]) => void }) {
  const { t } = useTranslation();
  const noteId = useId();
  const fileId = useId();
  const [text, setText] = useState(note);
  const [files, setFiles] = useState<File[]>(photos);
  const [error, setError] = useState<string | null>(null);
  const add = (list: FileList | null) => {
    const picked = [...(list ?? [])];
    const valid = picked.filter((file) => file.type.startsWith('image/') && file.size <= PHOTO_BYTES);
    setError(valid.length < picked.length ? t('rtn.photo.invalid') : null);
    setFiles((current) => [...current, ...valid].slice(0, PHOTO_MAX));
  };
  return (
    <Dialog
      open
      title={t('rtn.photo.title')}
      description={`${leadNumber(parcel.orderId)} · ${nameOf(parcel)}`}
      icon={<Camera />}
      onClose={onClose}
      testId="defect-photo-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose}>{t('rtn.dlg.cancel')}</DialogCancel>
          <DialogPrimary onClick={() => onSave(text, files)} shortcut={false}>{t('rtn.photo.add')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.dlgBody}>
        <div>
          <div className={styles.noteHead}>
            <label htmlFor={noteId}>{t('rtn.sort.note')}</label>
            <span>{t('rtn.sort.noteHint')}</span>
          </div>
          <textarea id={noteId} className={styles.textarea} value={text} maxLength={1000} placeholder={t('rtn.sort.notePlaceholder')} onChange={(event) => setText(event.target.value)} />
        </div>
        <div>
          <span className={styles.fieldLabel}>{t('rtn.photo.label')}</span>
          <div className={styles.photos}>
            {files.map((file, index) => <Thumb key={`${file.name}-${index}`} file={file} label={t('rtn.photo.remove', { name: file.name })} onRemove={() => setFiles((current) => current.filter((_, position) => position !== index))} />)}
            {files.length < PHOTO_MAX ? (
              <label htmlFor={fileId} className={styles.photoAdd}>
                <Camera aria-hidden />
                <span>{t(files.length ? 'rtn.photo.more' : 'rtn.photo.first')}</span>
                <span>{t('rtn.photo.count', { count: files.length, max: PHOTO_MAX })}</span>
                <input id={fileId} type="file" accept="image/*" capture="environment" multiple className={shared.visuallyHidden} onChange={(event) => { add(event.target.files); event.target.value = ''; }} />
              </label>
            ) : null}
          </div>
          <p className={styles.hint}>{error ?? t('rtn.photo.hint', { max: PHOTO_MAX })}</p>
        </div>
      </div>
    </Dialog>
  );
}

/** «Brak deb saqlaysizmi?» — brak tasdiqlanadi: «Qaytib keldi» yakuniy, baho keyin o'zgarmaydi. */
export function ConfirmDefectDialog({ parcel, note, photoCount, saving, onClose, onConfirm }: { parcel: ReturnParcel; note: string; photoCount: number; saving: boolean; onClose: () => void; onConfirm: () => void }) {
  const { t } = useTranslation();
  const [line] = parcel.items;
  const extras = [note.trim() ? t('rtn.confirm.withNote') : null, photoCount ? t('rtn.confirm.withPhotos', { count: photoCount }) : null].filter(Boolean);
  return (
    <Dialog
      open
      title={t('rtn.confirm.title')}
      description={extras.length ? t('rtn.confirm.sub', { id: leadNumber(parcel.orderId), extras: extras.join(t('rtn.confirm.and')) }) : leadNumber(parcel.orderId)}
      icon={<TriangleAlert />}
      tone="warning"
      width={440}
      locked={saving}
      onClose={onClose}
      testId="defect-confirm-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={saving}>{t('rtn.dlg.back')}</DialogCancel>
          <DialogPrimary onClick={onConfirm} saving={saving} savingLabel={t('rtn.save.saving')} shortcut={false} danger>{t('rtn.confirm.submit')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.dlgBody}>
        <Facts rows={[
          [t('rtn.confirm.parcel'), `${leadNumber(parcel.orderId)} · ${nameOf(parcel)} · ${t('rtn.sort.pieces', { count: quantityOf(parcel) })}`],
          [t('rtn.confirm.grade'), <Badge key="grade" tone="danger" icon={CircleX}>{t('rtn.grade.defective')}</Badge>],
          [t('rtn.confirm.stock'), line?.onHand !== null && line?.onHand !== undefined ? t('rtn.confirm.stockValue', { count: line.onHand }) : t('rtn.confirm.stockSame')],
          [t('rtn.confirm.act'), [t('rtn.confirm.actNew'), line?.wholesalerName].filter(Boolean).join(' · ')],
          [t('rtn.confirm.order'), t('rtn.confirm.orderValue')],
        ]} />
        <NoticeBox tone="warning" icon={<TriangleAlert aria-hidden />} title={t('rtn.confirm.finalTitle')} role="note">
          {t('rtn.confirm.finalText')} <span className={styles.placeholder}>{t('rtn.confirm.finalTbd')}</span>.
        </NoticeBox>
      </div>
    </Dialog>
  );
}

/** «Brak akti yaratildi» — akt faktlari; «Chop etish» — real PDF (BE-17), «Keyinroq» — toastda «Aktni ochish». */
export function ActCreatedDialog({ row, parcel, note, photoCount, onLater, onPrint }: { row: GradedReturn; parcel: ReturnParcel; note: string; photoCount: number; onLater: () => void; onPrint: () => void }) {
  const { t } = useTranslation();
  const [line] = parcel.items;
  const number = row.defectAct ?? '—';
  return (
    <Dialog
      open
      title={t('rtn.created.title')}
      description={[number, line?.wholesalerName].filter(Boolean).join(' · ')}
      icon={<FileText />}
      tone="success"
      onClose={onLater}
      testId="defect-created-dialog"
      footer={(
        <>
          <DialogCancel onClick={onLater}>{t('rtn.created.later')}</DialogCancel>
          <DialogPrimary onClick={onPrint} icon={<Printer aria-hidden />} shortcut={false}>{t('rtn.created.print')}</DialogPrimary>
        </>
      )}
    >
      <Facts rows={[
        [t('rtn.created.act'), `${number} · ${tashkentDateTime(row.inspectedAt)}`],
        [t('rtn.confirm.parcel'), t('rtn.created.parcelValue', { id: leadNumber(row.orderId) })],
        [t('rtn.created.product'), [nameOf(parcel), line?.barcode].filter(Boolean).join(' · ')],
        ...(line?.lot ? [[t('rtn.sort.lot'), line.lot] as [string, string]] : []),
        ...(note ? [[t('rtn.created.note'), note] as [string, string]] : []),
        ...(photoCount ? [[t('rtn.photo.label'), t('rtn.created.photos', { count: photoCount })] as [string, string]] : []),
        ...(line?.wholesalerName ? [[t('rtn.created.wholesaler'), line.wholesalerName] as [string, string]] : []),
      ]} />
    </Dialog>
  );
}
