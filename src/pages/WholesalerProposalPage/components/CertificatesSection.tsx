import { CircleCheck, CircleX, FileText, ImageIcon, Lock, Trash2, Upload, X } from 'lucide-react';
import { useId, useState, type DragEvent } from 'react';
import { checkDocumentFile, DOCUMENT_TYPES } from '../../../features/wholesalerCabinet/lib/fileSize';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import styles from '../WholesalerProposalPage.module.css';
import { OfferSection } from './OfferParts';

const fileKind = (file: File) => (file.type === 'application/pdf' ? 'PDF' : file.type === 'image/png' ? 'PNG' : file.type === 'image/jpeg' ? 'JPEG' : file.name.split('.').pop()?.toUpperCase() ?? '');

function FileRow({ file, state, onRemove, removeLabel, removeIcon = 'trash' }: { file: File; state: 'selected' | 'chosen' | 'invalid'; onRemove: () => void; removeLabel: string; removeIcon?: 'trash' | 'x' }) {
  const { t } = useTranslation();
  const image = file.type.startsWith('image/');
  return (
    <li>
      <span className={styles.fileIcon} aria-hidden>{image ? <ImageIcon /> : <FileText />}</span>
      <span className={styles.fileBody}>
        <span className={styles.fileTop}>
          <span className={styles.fileName}>
            {file.name}
            {state === 'invalid' ? null : <><Lock aria-hidden className={styles.fileLock} /><span className={styles.visuallyHidden}>{t('wc.offer.certs.private')}</span></>}
          </span>
          {state === 'invalid' ? null : <span className={styles.fileKind}>{fileKind(file)}</span>}
        </span>
        {state === 'invalid'
          ? <span className={styles.fileState} data-tone="danger"><CircleX aria-hidden /><span>{t('wc.offer.cert.badFile')}</span></span>
          : <span className={styles.fileState}><CircleCheck aria-hidden /><span>{t(state === 'selected' ? 'wc.offer.certs.selected' : 'wc.offer.cert.chosen')}</span></span>}
      </span>
      <button type="button" className={styles.iconButton} aria-label={removeLabel} title={removeLabel} onClick={onRemove}>
        {removeIcon === 'x' ? <X aria-hidden /> : <Trash2 aria-hidden />}
      </button>
    </li>
  );
}

/**
 * «Sertifikatlar» (optovik-taklif): tanlangan fayllar — yopiq, taklif yaratilgach `CERTIFICATE` sifatida mahsulotga
 * yuklanadi (backend sertifikatni mahsulot ID si bilan qabul qiladi). Ixtiyoriy.
 */
export function CertificatesSection({ certs, disabled, onOpen, onRemove }: { certs: readonly File[]; disabled?: boolean; onOpen: () => void; onRemove: (index: number) => void }) {
  const { t } = useTranslation();
  const headingId = useId();
  return (
    <OfferSection
      id={headingId}
      sectionId="offer-certs"
      title={t('wc.offer.certs')}
      description={t('wc.offer.certs.sub')}
      action={(
        <button type="button" className={styles.smallButton} disabled={disabled} onClick={onOpen}>
          <Upload aria-hidden />
          {t('wc.offer.certs.add')}
        </button>
      )}
    >
      {certs.length ? (
        <ul className={styles.files}>
          {certs.map((file, index) => (
            <FileRow key={`${file.name}-${file.size}-${index}`} file={file} state="selected" removeLabel={t('wc.offer.certs.remove', { name: file.name })} onRemove={() => onRemove(index)} />
          ))}
        </ul>
      ) : null}
    </OfferSection>
  );
}

/** Sertifikat qo'shish (optovik-taklif 3.3): tashlash maydoni, tanlangan fayllar (noto'g'risi qizil), yopiqlik izohi. */
export function CertificateDialog({ open, productName, onClose, onAdd }: { open: boolean; productName: string; onClose: () => void; onAdd: (files: File[]) => void }) {
  const { t } = useTranslation();
  const inputId = useId();
  const [chosen, setChosen] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const valid = chosen.filter((file) => !checkDocumentFile(file));
  const close = () => {
    setChosen([]);
    onClose();
  };
  const pick = (files: File[]) => setChosen((current) => [...current, ...files]);
  const drop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    pick([...event.dataTransfer.files]);
  };
  return (
    <Dialog
      open={open}
      title={t('wc.offer.cert.title')}
      description={t('wc.offer.cert.sub', { name: productName })}
      icon={<Upload size={20} />}
      onClose={close}
      testId="certificate-dialog"
      footer={(
        <>
          <DialogCancel onClick={close}>{t('wc.offer.confirm.cancel')}</DialogCancel>
          <DialogPrimary
            shortcut={false}
            disabled={!valid.length}
            onClick={() => {
              onAdd(valid);
              setChosen([]);
            }}
          >
            {t('wc.offer.cert.add')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={styles.dialogStack}>
        <div
          className={styles.dropzone}
          data-dragging={dragging || undefined}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={drop}
        >
          <label htmlFor={inputId}>
            <span className={styles.dropIcon} aria-hidden><Upload /></span>
            <span className={styles.dropText}>{t('wc.offer.cert.drop')} <span>{t('wc.offer.cert.pick')}</span></span>
            <span className={styles.dropTypes}>{t('wc.offer.cert.types')}</span>
          </label>
          <input
            id={inputId}
            type="file"
            multiple
            accept={DOCUMENT_TYPES.join(',')}
            onChange={(event) => {
              const files = [...(event.target.files ?? [])];
              event.target.value = '';
              pick(files);
            }}
          />
        </div>
        {chosen.length ? (
          <ul className={styles.files}>
            {chosen.map((file, index) => (
              <FileRow
                key={`${file.name}-${file.size}-${index}`}
                file={file}
                state={checkDocumentFile(file) ? 'invalid' : 'chosen'}
                removeIcon={checkDocumentFile(file) ? 'x' : 'trash'}
                removeLabel={t('wc.offer.certs.remove', { name: file.name })}
                onRemove={() => setChosen((current) => current.filter((_, position) => position !== index))}
              />
            ))}
          </ul>
        ) : null}
        <p className={styles.info}>
          <Lock aria-hidden />
          <span>{t('wc.offer.cert.note')}<span className={styles.tbd}>{t('wc.offer.tbd')}</span></span>
        </p>
      </div>
    </Dialog>
  );
}
