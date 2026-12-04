import { CircleCheck, FileText, Lock, Trash } from 'lucide-react';
import { fileSize } from '../../../features/wholesalerCabinet/lib/fileSize';
import { useDocumentUploads, type UploadItem } from '../../../features/wholesalerCabinet/lib/useDocumentUploads';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { DocumentDropZone, UploadRow } from '../../../features/wholesalerCabinet/ui/gate/DocumentUpload';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import styles from '../WholesalerProfilePage.module.css';
import { FieldError } from './ProfileUi';

export type DocumentUploads = ReturnType<typeof useDocumentUploads>;

const BUSY: ReadonlySet<UploadItem['status']> = new Set(['pending', 'uploading', 'done']);

/**
 * Bitta yopiq fayl maydoni (rekvizit «Asos hujjat», bank «Bank xati»): tanlangan zahoti yuklanadi (`POST
 * /wholesaler/documents`, KYC); tayyor bo'lsa «Yuklandi» va olib tashlash, aks holda gate qatori (jarayon, xato).
 */
export function DocumentField({ id, label, hint, required = false, uploads, error, disabled }: {
  id: string;
  label: string;
  hint?: string;
  required?: boolean;
  uploads: DocumentUploads;
  error?: string | null;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const picking = !uploads.items.some((item) => BUSY.has(item.status));
  return (
    <div className={styles.fileField} id={id}>
      <p className={styles.fileLabel}>
        {label}
        {required ? <span className={styles.required}> *</span> : null}
        {hint ? <span> {hint}</span> : null}
      </p>
      {picking ? (
        <DocumentDropZone
          multiple={false}
          disabled={disabled}
          onFiles={(files) => {
            uploads.reset();
            uploads.add(files.slice(0, 1));
          }}
        />
      ) : null}
      {uploads.items.length ? (
        <ul className={styles.docs}>
          {uploads.items.map((item) =>
            item.status === 'done' ? (
              <li key={item.id}>
                <span className={styles.docIcon} aria-hidden><FileText /></span>
                <span className={styles.docBody}>
                  <span className={styles.docTop}>
                    <span className={styles.docName}>
                      {item.document.fileName}
                      <Lock className={styles.docLock} aria-hidden />
                      <span className={cabinet.visuallyHidden}> {t('wc.doc.private')}</span>
                    </span>
                    <span className={styles.docMeta}>{fileSize(item.document.size)}</span>
                  </span>
                  <span className={styles.docState} data-tone="success"><CircleCheck aria-hidden />{t('wc.doc.uploaded')}</span>
                </span>
                <button
                  type="button"
                  className={styles.iconButton}
                  aria-label={`${t('wc.doc.remove')}: ${item.document.fileName}`}
                  title={t('wc.doc.remove')}
                  disabled={disabled}
                  onClick={() => uploads.remove(item.id)}
                >
                  <Trash aria-hidden />
                </button>
              </li>
            ) : (
              <UploadRow key={item.id} item={item} onRemove={() => uploads.remove(item.id)} onRetry={() => uploads.retry(item.id)} />
            ),
          )}
        </ul>
      ) : null}
      {error ? <FieldError id={`${id}-error`}>{error}</FieldError> : null}
    </div>
  );
}
