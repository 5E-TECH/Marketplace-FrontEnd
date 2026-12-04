import { App, Select } from 'antd';
import { Upload } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../../../shared/lib/useMediaQuery';
import { Dialog, DialogCancel, DialogPrimary } from '../../../../shared/ui/Dialog/Dialog';
import type { DocumentKind } from '../../model/cabinetTypes';
import { useDocumentUploads } from '../../lib/useDocumentUploads';
import { DocumentDropZone, UploadRow } from './DocumentUpload';
import styles from './gate.module.css';

interface UploadDocumentDialogProps {
  open: boolean;
  /** Oyna izohi: «Rahimova Dilfuza YaTT · sertifikat — mahsulot kartasidan». */
  name: string;
  onClose: () => void;
}

/**
 * «Hujjat yuklash» (optovik-yopiq §2): tur (KYC; sertifikat — mahsulot kartasidan), bitta fayl, «Yuklash» —
 * jarayon foizi bilan; tugagach oyna yopiladi va ro'yxat yangilanadi. Ota komponent ochiq paytda chizadi
 * (`{open ? <UploadDocumentDialog/> : null}`) — holat har ochilishda yangi.
 */
export function UploadDocumentDialog({ open, name, onClose }: UploadDocumentDialogProps) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const [kind, setKind] = useState<DocumentKind>('KYC');
  const uploads = useDocumentUploads({
    kind,
    auto: false,
    onUploaded: (document) => {
      notification.success({ title: t('wc.doc.uploaded'), description: document.fileName, placement: phone ? 'top' : 'bottomRight' });
      onClose();
    },
  });
  const item = uploads.items[0];
  const canUpload = item?.status === 'pending' || item?.status === 'failed';
  const close = () => {
    uploads.reset();
    onClose();
  };

  return (
    <Dialog
      open={open}
      title={t('wc.doc.dialogTitle')}
      description={phone ? t('wc.doc.privateShort') : t('wc.doc.dialogSub', { name })}
      icon={<Upload size={20} />}
      locked={uploads.uploading}
      onClose={close}
      footer={
        <>
          <DialogCancel onClick={close}>{t('wc.doc.cancel')}</DialogCancel>
          <DialogPrimary shortcut={false} disabled={!canUpload} saving={uploads.uploading} savingLabel={t('wc.doc.upload')} onClick={() => uploads.start(kind)}>
            {t('wc.doc.upload')}
          </DialogPrimary>
        </>
      }
    >
      <div className={styles.dialogBody}>
        <div>
          <label className={styles.legend} htmlFor="wc-doc-kind">
            {t('wc.doc.kind')}
            <span className={styles.required}> *</span>
          </label>
          <Select<DocumentKind>
            id="wc-doc-kind"
            className={styles.select}
            value={kind}
            onChange={setKind}
            disabled={uploads.uploading}
            options={[{ value: 'KYC', label: t('wc.doc.kindKyc') }]}
          />
        </div>
        <DocumentDropZone multiple={false} disabled={uploads.uploading} onFiles={uploads.add} />
        {item ? (
          <ul className={styles.docList}>
            <UploadRow item={item} onRemove={() => uploads.remove(item.id)} onRetry={() => uploads.start(kind)} />
          </ul>
        ) : null}
        {phone ? null : <p className={styles.privateNote}>{t('wc.doc.privateNote')}</p>}
      </div>
    </Dialog>
  );
}
