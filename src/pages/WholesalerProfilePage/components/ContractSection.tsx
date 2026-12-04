import { CircleAlert, CircleCheck, FileText, ScrollText } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useLegalDocumentQuery } from '../../../features/sellerAuth/api/useLegalDocumentQuery';
import { useContractLinkMutation } from '../../../features/wholesalerCabinet/api/cabinetQueries';
import { needsNewContract } from '../../../features/wholesalerCabinet/model/profileModel';
import type { CabinetProfileView } from '../../../features/wholesalerCabinet/model/profileTypes';
import { GATE_PATHS } from '../../../features/wholesalerCabinet/lib/cabinetGate';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { useNotify } from '../model/profileFormat';
import styles from '../WholesalerProfilePage.module.css';
import { ChangeBanner, Row, Section } from './ProfileUi';

/**
 * «Komissiya shartnomasi» (optovik-profil; holatlar 4): raqam va sana, versiya, imzo vaqti (kabinetda — elektron,
 * aks holda qog'ozda), qog'oz nusxa (taklif `contractFile`), komissioner, «Shartnoma (PDF)» — 10 daqiqalik havola.
 * Yangi versiya e'lon qilinsa — sariq banner va «Ko‘rib chiqish va imzolash» (optovik-imzo).
 */
export function ContractSection({ profile }: { profile: CabinetProfileView }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const notify = useNotify();
  const link = useContractLinkMutation();
  const published = useLegalDocumentQuery('wholesaler-contract');
  const signed = Boolean(profile.contractVersion || profile.contractNumber);
  const fresh = needsNewContract(profile, published.data);
  const paper = profile.contractFile;

  const openPdf = () =>
    link.mutate(undefined, {
      onSuccess: ({ url }) => window.open(url, '_blank', 'noopener'),
      onError: (error) => notify.failure(error, t('wc.contract.pdfFailed')),
    });

  const number = profile.contractNumber
    ? t('wc.profile.contract.numberValue', { number: profile.contractNumber, date: tashkentDay(profile.contractDate ?? profile.createdAt) })
    : null;

  return (
    <Section
      id="profile-contract"
      order="contract"
      align="baseline"
      testId="profile-contract"
      title={t('wc.profile.contract.title')}
      aside={signed ? (
        <Badge tone="success" icon={CircleCheck}>{t('wc.profile.contract.signed')}</Badge>
      ) : (
        <Badge tone="warning" icon={CircleAlert}>{t('wc.profile.contract.unsigned')}</Badge>
      )}
    >
      {fresh ? (
        <ChangeBanner
          tone="warning"
          icon={<ScrollText aria-hidden />}
          title={t('wc.profile.contract.newVersion')}
          testId="profile-contract-new"
          action={
            <button type="button" className={styles.textButton} onClick={() => void navigate(GATE_PATHS.sign)}>
              {t('wc.profile.contract.review')}
            </button>
          }
        >
          {t('wc.profile.contract.newVersionText')}
        </ChangeBanner>
      ) : null}
      <dl className={styles.rows}>
        <Row
          label={t('wc.profile.contract.number')}
          value={number ?? (
            <>
              № <span className={styles.tbd}>{t('wc.profile.contract.numberTbd')}</span>
              {profile.contractDate ? ` · ${tashkentDay(profile.contractDate)}` : null}
            </>
          )}
        />
        <Row label={t('wc.profile.contract.version')} value={profile.contractVersion ?? <span className={styles.tbd}>{t('wc.gate.versionTbd')}</span>} />
        {profile.contractAcceptedAt ? (
          <Row label={t('wc.profile.contract.signedAt')} value={tashkentDateTime(profile.contractAcceptedAt)} sub={t('wc.profile.contract.viaCabinet')} />
        ) : profile.contractDate ? (
          <Row label={t('wc.profile.contract.signedAt')} value={tashkentDay(profile.contractDate)} sub={t('wc.profile.contract.viaPaper')} />
        ) : null}
        {paper ? (
          <Row label={t('wc.profile.contract.paper')} value={paper.fileName} sub={t('wc.profile.contract.paperSub', { date: tashkentDay(paper.uploadedAt) })} />
        ) : null}
        <Row label={t('wc.profile.contract.commissioner')} value={<span className={styles.tbd}>{t('wc.profile.contract.commissionerTbd')}</span>} />
      </dl>
      {profile.contractVersion ? (
        <div className={styles.pdf}>
          <button type="button" className={styles.button} disabled={link.isPending} aria-busy={link.isPending || undefined} onClick={openPdf}>
            <FileText aria-hidden />
            {t('wc.profile.contract.pdf')}
          </button>
          <span className={styles.pdfNote}>{t('wc.profile.contract.pdfNote')}</span>
        </div>
      ) : null}
    </Section>
  );
}
