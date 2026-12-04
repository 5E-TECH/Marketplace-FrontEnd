import { Button } from 'antd';
import { CircleAlert, CircleCheck, Eye, FileText, Lock, RotateCcw, Upload, X } from 'lucide-react';
import { useState, type DragEvent } from 'react';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../../../shared/lib/useMediaQuery';
import { fileSize } from '../../lib/fileSize';
import type { UploadItem } from '../../lib/useDocumentUploads';
import type { CabinetDocument } from '../../model/cabinetTypes';
import styles from './gate.module.css';

/** «Faylni shu yerga tashlang yoki kompyuterdan tanlang · PDF, JPEG yoki PNG · 10 MB gacha». */
export function DocumentDropZone({ multiple = true, disabled, onFiles }: { multiple?: boolean; disabled?: boolean; onFiles: (files: File[]) => void }) {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const [dragging, setDragging] = useState(false);
  const drop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (disabled) return;
    const files = [...event.dataTransfer.files];
    if (files.length) onFiles(multiple ? files : files.slice(0, 1));
  };
  const [before, after] = t('wc.doc.drop').split(/(?=kompyuterdan|на компьютере|on your computer)/u);
  return (
    <div
      className={styles.drop}
      data-dragging={dragging || undefined}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={drop}
    >
      <span className={styles.dropZone}>
        <span className={styles.dropIcon} aria-hidden><Upload size={20} /></span>
        <span>
          {phone ? <span className={styles.dropLink}>{t('wc.doc.dropPhone')}</span> : after ? <>{before}<span className={styles.dropLink}>{after}</span></> : before}
        </span>
        <span className={styles.dropFormats}>{t('wc.doc.formats')}</span>
      </span>
      <input
        type="file"
        aria-label={t('wc.doc.dropPhone')}
        accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
        multiple={multiple}
        disabled={disabled}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = '';
          if (files.length) onFiles(files);
        }}
      />
    </div>
  );
}

/** Navbatdagi fayl: jarayon, xato sababi, olib tashlash yoki qayta yuklash. */
export function UploadRow({ item, onRemove, onRetry, onOpen }: { item: UploadItem; onRemove: () => void; onRetry: () => void; onOpen?: (document: CabinetDocument) => void }) {
  const { t } = useTranslation();
  if (item.status === 'done') return <DocumentRow document={item.document} adminNote onOpen={onOpen} />;
  return (
    <li className={styles.doc}>
      <span className={styles.docIcon} aria-hidden><FileText size={18} /></span>
      <span className={styles.docBody}>
        <span className={styles.docLine}>
          <span className={styles.docName}>{item.file.name}</span>
          <span className={styles.docMeta}>{fileSize(item.file.size)}</span>
        </span>
        {item.status === 'uploading' ? (
          <span className={styles.progress}>
            <span className={styles.progressTrack} role="progressbar" aria-valuenow={item.progress} aria-valuemin={0} aria-valuemax={100} aria-label={item.file.name}>
              <span className={styles.progressBar} style={{ width: `${item.progress.toString()}%` }} />
            </span>
            <span className={styles.progressValue}>{item.progress}%</span>
          </span>
        ) : item.status === 'invalid' || item.status === 'failed' ? (
          <span className={styles.docState} data-tone="danger" role="alert">
            <CircleAlert size={14} aria-hidden />
            <span>{item.status === 'invalid' ? t(item.reason === 'type' ? 'wc.doc.badType' : 'wc.doc.tooBig') : t('wc.doc.failed')}</span>
          </span>
        ) : null}
      </span>
      {item.status === 'failed' ? (
        <Button className={styles.smallButton} icon={<RotateCcw size={16} aria-hidden />} onClick={onRetry}>{t('wc.reg.retry')}</Button>
      ) : null}
      <button type="button" className={styles.iconButton} aria-label={t('wc.doc.remove')} title={t('wc.doc.remove')} onClick={onRemove}>
        <X size={16} aria-hidden />
      </button>
    </li>
  );
}

/** Yuklangan yopiq hujjat: nom, qulf, hajm va vaqt, «Yuklandi», «Ochish» (10 daqiqalik havola). */
export function DocumentRow({ document, adminNote = false, onOpen }: { document: CabinetDocument; adminNote?: boolean; onOpen?: (document: CabinetDocument) => void }) {
  const { t } = useTranslation();
  return (
    <li className={styles.doc}>
      <span className={styles.docIcon} aria-hidden><FileText size={18} /></span>
      <span className={styles.docBody}>
        <span className={styles.docLine}>
          <span className={styles.docName}>
            {document.fileName}
            <Lock size={14} aria-hidden />
            <span className={styles.visuallyHidden}>{t('wc.doc.private')}</span>
          </span>
          <span className={styles.docMeta}>{t('wc.doc.meta', { size: fileSize(document.size), time: tashkentDateTime(document.createdAt) })}</span>
        </span>
        <span className={styles.docState} data-tone="success">
          <CircleCheck size={14} aria-hidden />
          <span>{t(adminNote ? 'wc.doc.uploadedAdmin' : 'wc.doc.uploaded')}</span>
        </span>
      </span>
      {onOpen ? (
        <Button className={styles.smallButton} icon={<Eye size={16} aria-hidden />} onClick={() => onOpen(document)}>{t('wc.doc.open')}</Button>
      ) : null}
    </li>
  );
}
