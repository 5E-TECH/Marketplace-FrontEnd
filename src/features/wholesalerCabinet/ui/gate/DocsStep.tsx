import { Button } from 'antd';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { AuthNotice } from '../../../../shared/ui/AuthLayout/AuthNotice';
import formStyles from '../../../../shared/ui/AuthLayout/authForm.module.css';
import { useDocumentUploads } from '../../lib/useDocumentUploads';
import { useOpenDocument } from '../../lib/useOpenDocument';
import { DocumentDropZone, UploadRow } from './DocumentUpload';
import styles from './gate.module.css';

interface DocsStepProps {
  /** Yuborilgan ariza: «Ariza yuborildi — Namuna Savdo MChJ · STIR …» (null — xabar chiqmaydi). */
  sent: { name: string; tin: string } | null;
  onDone: () => void;
}

/**
 * 4-qadam «Hujjatlarni yuklang» (optovik-royxat §4): ariza yuborilgach, ixtiyoriy. Fayl tanlanishi bilan yopiq joyga
 * yuklanadi (BE-30 TC4: ochish — 10 daqiqalik imzolangan havola). «Davom etish» → kabinet holati.
 */
export function DocsStep({ sent, onDone }: DocsStepProps) {
  const { t } = useTranslation();
  const uploads = useDocumentUploads({ kind: 'KYC' });
  const openDocument = useOpenDocument();
  return (
    <div className={formStyles.form}>
      <div className={formStyles.lead}>
        <h1 className={formStyles.title}>{t('wc.reg.docsTitle')}</h1>
        <p>{t('wc.reg.docsLead')}</p>
      </div>
      {sent && !uploads.items.length ? <AuthNotice tone="success" title={t('wc.reg.sentTitle')} text={t('wc.reg.sentText', sent)} /> : null}
      <DocumentDropZone onFiles={uploads.add} />
      {uploads.items.length ? (
        <ul className={styles.docList} aria-live="polite">
          {uploads.items.map((item) => (
            <UploadRow key={item.id} item={item} onRemove={() => uploads.remove(item.id)} onRetry={() => uploads.retry(item.id)} onOpen={openDocument} />
          ))}
        </ul>
      ) : null}
      <p className={styles.privateNote}>{t('wc.doc.privateNote')}</p>
      <div className={formStyles.actions}>
        <Button type="primary" block className={formStyles.submit} disabled={uploads.uploading} onClick={onDone}>{t('wc.reg.continue')}</Button>
        <Button block className={formStyles.secondary} disabled={uploads.uploading} onClick={onDone}>{t('wc.reg.later')}</Button>
      </div>
    </div>
  );
}
