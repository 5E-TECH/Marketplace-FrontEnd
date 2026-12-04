import { CircleCheck, ExternalLink, Eye, FileText, IdCard, Link as LinkIcon, Lock, ShieldCheck, TriangleAlert, Upload } from 'lucide-react';
import { useState } from 'react';
import { useCabinetDocumentsQuery, useCabinetProductsQuery, useDocumentLinkMutation } from '../../../features/wholesalerCabinet/api/cabinetQueries';
import { fileSize } from '../../../features/wholesalerCabinet/lib/fileSize';
import type { CabinetDocument, SignedLink } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import { linkState } from '../../../features/wholesalerCabinet/model/profileModel';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { UploadDocumentDialog } from '../../../features/wholesalerCabinet/ui/gate/UploadDocumentDialog';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { useNow, useNotify } from '../model/profileFormat';
import styles from '../WholesalerProfilePage.module.css';
import { Section } from './ProfileUi';

/**
 * «Hujjatlar» (optovik-profil; holatlar 4, 6): ro'yxat hujjatlari (KYC) va mahsulot sertifikatlari — yopiq. «Ochish»
 * 10 daqiqalik imzolangan havola oladi (BE-30 TC4): havola tayyor — «Ochish» (ko'k), muddati o'tgan — «Yangi havola».
 */
export function DocumentsSection({ name }: { name: string }) {
  const { t } = useTranslation();
  const notify = useNotify();
  const documents = useCabinetDocumentsQuery();
  const products = useCabinetProductsQuery();
  const linkMutation = useDocumentLinkMutation();
  const [links, setLinks] = useState<Record<string, SignedLink>>({});
  const [uploading, setUploading] = useState(false);
  const now = useNow(Object.keys(links).length > 0);

  const productName = (id: string | null) => (id ? products.data?.find((product) => product.id === id)?.name ?? null : null);

  const open = (document: CabinetDocument) =>
    linkMutation.mutate(document.id, {
      onSuccess: (link) => {
        setLinks((current) => ({ ...current, [document.id]: link }));
        window.open(link.url, '_blank', 'noopener');
      },
      onError: (error) => notify.failure(error, t('wc.doc.linkFailed')),
    });

  const upload = (
    <button type="button" className={styles.small} onClick={() => setUploading(true)}>
      <Upload aria-hidden />
      {t('wc.profile.docs.upload')}
    </button>
  );
  const dialog = uploading ? <UploadDocumentDialog open name={name} onClose={() => setUploading(false)} /> : null;

  if (documents.isPending) {
    return (
      <Section id="profile-docs" order="documents" gap="16" title={t('wc.profile.docs.title')} sub={t('wc.profile.docs.sub')}>
        <span className={styles.loading}><span className={styles.spinner} aria-hidden />{t('wc.profile.loading')}</span>
        <ul className={styles.skeletonRows} aria-hidden>
          <li><span className={styles.bar} /><span className={styles.bar} /></li>
          <li><span className={styles.bar} /><span className={styles.bar} /></li>
        </ul>
      </Section>
    );
  }

  if (documents.isError) {
    return (
      <Section id="profile-docs" order="documents" gap="16" title={t('wc.profile.docs.title')} sub={t('wc.profile.docs.sub')}>
        <LoadError variant="row" error={documents.error} title={t('wc.profile.docs.loadFailed')} onRetry={() => void documents.refetch()} />
      </Section>
    );
  }

  if (!documents.data.length) {
    return (
      <Section id="profile-docs" order="documents" gap="16" testId="profile-docs" title={t('wc.profile.docs.title')}>
        <div className={styles.empty}>
          <span className={styles.emptyIcon} aria-hidden><FileText /></span>
          <p className={styles.emptyTitle}>{t('wc.profile.docs.emptyTitle')}</p>
          <p className={styles.emptyText}>{t('wc.profile.docs.emptyText')}</p>
          <div className={styles.emptyActions}>
            <button type="button" className={styles.button} onClick={() => setUploading(true)}>
              <Upload aria-hidden />
              {t('wc.profile.docs.add')}
            </button>
          </div>
        </div>
        {dialog}
      </Section>
    );
  }

  return (
    <Section id="profile-docs" order="documents" testId="profile-docs" title={t('wc.profile.docs.title')} sub={t('wc.profile.docs.sub')} aside={upload}>
      <ul className={styles.docs}>
        {documents.data.map((document) => {
          const link = links[document.id];
          const state = linkState(link, now);
          const busy = linkMutation.isPending && linkMutation.variables === document.id;
          const product = productName(document.productId);
          return (
            <li key={document.id} data-testid="profile-doc">
              <span className={styles.docIcon} aria-hidden><FileText /></span>
              <span className={styles.docBody}>
                <span className={styles.docTop}>
                  <span className={styles.docName}>
                    {document.fileName}
                    <Lock className={styles.docLock} aria-hidden />
                    <span className={cabinet.visuallyHidden}> {t('wc.doc.private')}</span>
                  </span>
                  <span className={styles.docMeta}>{t('wc.doc.meta', { size: fileSize(document.size), time: tashkentDateTime(document.createdAt) })}</span>
                </span>
                {state === 'ready' ? (
                  <span className={styles.docState} data-tone="success"><CircleCheck aria-hidden /><span>{t('wc.profile.docs.ready')}</span></span>
                ) : state === 'expired' ? (
                  <span className={styles.docState} data-tone="warning"><TriangleAlert aria-hidden /><span>{t('wc.profile.docs.expired')}</span></span>
                ) : document.kind === 'KYC' ? (
                  <span className={styles.docState}><IdCard aria-hidden /><span>{t('wc.profile.docs.kyc')}</span></span>
                ) : (
                  <span className={styles.docState}>
                    <ShieldCheck aria-hidden />
                    <span>{product ? t('wc.profile.docs.cert', { product }) : t('wc.profile.docs.certNoProduct')}</span>
                  </span>
                )}
              </span>
              {state === 'ready' && link ? (
                <a className={styles.smallPrimary} href={link.url} target="_blank" rel="noopener noreferrer">
                  <Eye aria-hidden />
                  {t('wc.profile.docs.open')}
                </a>
              ) : (
                <button type="button" className={styles.small} disabled={busy} aria-busy={busy || undefined} onClick={() => open(document)}>
                  {state === 'expired' ? <LinkIcon aria-hidden /> : <ExternalLink aria-hidden />}
                  {state === 'expired' ? t('wc.profile.docs.newLink') : t('wc.profile.docs.open')}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <p className={styles.note}>
        {t('wc.profile.docs.note')} <span className={styles.tbd}>{t('wc.profile.docs.tbd')}</span>.
      </p>
      {dialog}
    </Section>
  );
}
