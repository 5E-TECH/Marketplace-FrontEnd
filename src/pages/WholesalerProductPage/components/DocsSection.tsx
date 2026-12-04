import { CircleCheck, Eye, FileText, Lock, Upload } from 'lucide-react';
import { useState } from 'react';
import { useUploadDocumentMutation } from '../../../features/wholesalerCabinet/api/cabinetQueries';
import type { CabinetDocument } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { useOpenDocument } from '../../../features/wholesalerCabinet/lib/useOpenDocument';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDay } from '../../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { CertificateDialog } from '../../WholesalerProposalPage/components/CertificatesSection';
import styles from '../WholesalerProductPage.module.css';
import { CardSection, SectionLoading } from './CardSections';

/**
 * «Hujjatlar» (optovik-mahsulot-karta): mahsulot sertifikatlari — yopiq, «Ochish» 10 daqiqalik havola bilan.
 * «Sertifikat qo'shish» — taklifda yuklanmay qolgan sertifikatni shu yerdan (backend `productId` bilan oladi).
 */
export function DocsSection({ productId, productName, documents, loading, canAdd }: {
  productId: string;
  productName: string;
  documents: readonly CabinetDocument[];
  loading: boolean;
  canAdd: boolean;
}) {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const open = useOpenDocument();
  const upload = useUploadDocumentMutation();
  const [dialog, setDialog] = useState(false);
  const [busy, setBusy] = useState(0);
  const [failed, setFailed] = useState<string[]>([]);

  const add = async (files: File[]) => {
    setDialog(false);
    setFailed([]);
    setBusy(files.length);
    const problems: string[] = [];
    for (const file of files) {
      try {
        await upload.mutateAsync({ kind: 'CERTIFICATE', file, productId });
      } catch (error) {
        problems.push(t('wc.card.docs.failed', { name: file.name, reason: getApiErrorMessage(error) }));
      }
      setBusy((count) => Math.max(0, count - 1));
    }
    setFailed(problems);
  };

  const action = canAdd ? (
    <button type="button" className={phone ? cabinet.button : cabinet.smallButton} disabled={busy > 0} onClick={() => setDialog(true)}>
      <Upload aria-hidden size={16} />
      {t('wc.card.docs.add')}
    </button>
  ) : null;

  return (
    <CardSection title={t('wc.card.docs.title')} sub={t('wc.card.docs.sub')} aside={action} order="docs" testId="card-docs">
      {loading ? <SectionLoading lines={2} /> : documents.length ? (
        <ul className={styles.docs}>
          {documents.map((document) => (
            <li key={document.id}>
              <span className={styles.docIcon} aria-hidden><FileText /></span>
              <span className={styles.docBody}>
                <span className={styles.docTop}>
                  <span className={styles.docName}>
                    {document.fileName}
                    <Lock className={styles.docLock} aria-hidden />
                    <span className={cabinet.visuallyHidden}> {t('wc.card.docs.closed')}</span>
                  </span>
                  <span className={styles.docDate}>{tashkentDay(document.createdAt)}</span>
                </span>
                {document.reviewedAt ? (
                  <span className={styles.docSeen}><CircleCheck aria-hidden />{t('wc.card.docs.seen')}</span>
                ) : null}
              </span>
              <button type="button" className={`${cabinet.smallButton} ${styles.docOpen}`} onClick={() => open(document)}>
                <Eye aria-hidden />
                {t('wc.card.docs.open')}
              </button>
            </li>
          ))}
        </ul>
      ) : <p className={styles.empty}>{t('wc.card.docs.empty')}</p>}
      {busy ? <p className={styles.loading}><span className={styles.spinner} aria-hidden />{t('wc.card.docs.uploading', { count: busy })}</p> : null}
      {failed.map((line) => <p key={line} className={styles.docFailed} role="alert">{line}</p>)}
      <CertificateDialog open={dialog} productName={productName} onClose={() => setDialog(false)} onAdd={(files) => void add(files)} />
    </CardSection>
  );
}
