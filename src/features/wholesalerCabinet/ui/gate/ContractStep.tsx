import { Button } from 'antd';
import { useState } from 'react';
import { useLegalDocumentQuery } from '../../../sellerAuth/api/useLegalDocumentQuery';
import { downloadLegalDocumentPdf, type LegalDocument } from '../../../sellerAuth/api/sellerAuthApi';
import { LegalDocumentModal } from '../../../sellerAuth/ui/LegalDocumentModal';
import { pendingLoading } from '../../../sellerAuth/lib/fieldRules';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { AuthNotice } from '../../../../shared/ui/AuthLayout/AuthNotice';
import formStyles from '../../../../shared/ui/AuthLayout/authForm.module.css';
import { httpStatus } from '../../lib/httpStatus';
import { isContractPublished } from '../../lib/contractDocument';
import { ContractBlock, ContractChecks } from './ContractBlock';
import styles from './gate.module.css';

export type ContractFailure = { kind: 'network' } | { kind: 'expired' } | { kind: 'unpublished' } | { kind: 'message'; text: string };

interface ContractStepProps {
  principal: { name: string; tin: string };
  submitting: boolean;
  failure: ContractFailure | null;
  /** Rad etilgan arizani qayta yuborish — izoh boshqacha. */
  resubmit?: boolean;
  onBack: () => void;
  onSubmit: (versions: { contractVersion: string; consentVersion: string }) => void;
  /** Telefon tasdig'i eskirdi (410) — «Kod olish». */
  onRequestCode?: () => void;
}

/**
 * 3-qadam «Komissiya shartnomasi» (optovik-royxat §3): matn e'lon qilinmaguncha ro'yxat yopiq (BE-30: 409);
 * ikki belgi qo'yilmaguncha «Arizani yuborish» yopiq. Qabul qilingan versiya, vaqt va IP serverda saqlanadi.
 */
export function ContractStep({ principal, submitting, failure, resubmit = false, onBack, onSubmit, onRequestCode }: ContractStepProps) {
  const { t } = useTranslation();
  const contract = useLegalDocumentQuery('wholesaler-contract');
  const consent = useLegalDocumentQuery('personal-data-consent');
  const [accepted, setAccepted] = useState({ contract: false, consent: false });
  const [open, setOpen] = useState<LegalDocument['type'] | null>(null);
  const [downloading, setDownloading] = useState(false);

  const unpublished =
    failure?.kind === 'unpublished' || httpStatus(contract.error) === 404 || (contract.data !== undefined && !isContractPublished(contract.data));
  const loadFailed = !unpublished && (contract.isError || consent.isError);
  const ready = accepted.contract && accepted.consent && contract.data && consent.data && !unpublished;

  const heading = (
    <div className={formStyles.lead}>
      <h1 id="wc-contract-title" className={formStyles.title}>{t('wc.reg.contractTitle')}</h1>
      <p>{t('wc.reg.contractLead')}</p>
    </div>
  );

  if (failure?.kind === 'expired') {
    return (
      <div className={formStyles.form}>
        {heading}
        <AuthNotice tone="warning" title={t('wc.reg.expiredTitle')} text={t('wc.reg.expiredText')} />
        <div className={styles.buttons}>
          <Button onClick={onBack}>{t('wc.reg.back')}</Button>
          <Button type="primary" className={formStyles.submit} onClick={onRequestCode}>{t('wc.reg.getCode')}</Button>
        </div>
      </div>
    );
  }

  if (unpublished) {
    return (
      <div className={formStyles.form}>
        {heading}
        <AuthNotice tone="warning" title={t('wc.contract.unpublishedTitle')} text={t('wc.reg.unpublishedText')}>
          <span className={styles.factsNote}>{t('wc.reg.contactLine', { contact: t('wc.gate.contact') })}</span>
        </AuthNotice>
        <div className={formStyles.actions}>
          <div className={styles.buttons}>
            <Button onClick={onBack}>{t('wc.reg.back')}</Button>
            <Button type="primary" className={formStyles.submit} disabled>{t('wc.reg.submit')}</Button>
          </div>
          <p className={formStyles.caption}>{t('wc.reg.unpublishedNote')}</p>
        </div>
      </div>
    );
  }

  if (loadFailed) {
    return (
      <div className={formStyles.form}>
        {heading}
        <AuthNotice tone="danger" title={t('wc.contract.docError')}>
          <Button
            onClick={() => {
              void contract.refetch();
              void consent.refetch();
            }}
          >
            {t('wc.reg.retry')}
          </Button>
        </AuthNotice>
        <div className={styles.buttons}>
          <Button onClick={onBack}>{t('wc.reg.back')}</Button>
        </div>
      </div>
    );
  }

  const download = async () => {
    if (!contract.data) return;
    setDownloading(true);
    try {
      await downloadLegalDocumentPdf('wholesaler-contract', contract.data.version);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <form
      className={formStyles.form}
      aria-labelledby="wc-contract-title"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) onSubmit({ contractVersion: contract.data.version, consentVersion: consent.data.version });
      }}
    >
      {heading}
      <ContractBlock document={contract.data} principal={principal} onOpenFullText={() => setOpen('wholesaler-contract')} />
      <ContractChecks value={accepted} disabled={!contract.data || !consent.data || submitting} onChange={setAccepted} onOpenConsent={() => setOpen('personal-data-consent')} />
      <p className={styles.signMethod}>{t('wc.gate.signMethod')}</p>

      {failure?.kind === 'network' ? <AuthNotice tone="danger" title={t('wc.reg.failedTitle')} text={t('wc.reg.failedText')} /> : null}
      {failure?.kind === 'message' ? <AuthNotice tone="danger" title={t('wc.reg.failedTitle')} text={failure.text} /> : null}

      <div className={formStyles.actions}>
        <div className={styles.buttons}>
          {submitting ? null : <Button onClick={onBack}>{t('wc.reg.back')}</Button>}
          <Button type="primary" htmlType="submit" className={formStyles.submit} disabled={!ready} loading={pendingLoading(submitting)}>
            {submitting ? t('wc.reg.submitting') : failure?.kind === 'network' ? t('wc.reg.retry') : t('wc.reg.submit')}
          </Button>
        </div>
        <p className={formStyles.caption}>
          {submitting
            ? t('wc.reg.submittingNote')
            : !ready
              ? t('wc.contract.needBoth')
              : resubmit
                ? t('wc.reg.resubmitNote')
                : failure
                  ? t('wc.reg.activationNote')
                  : t('wc.reg.submitNote')}
        </p>
      </div>

      <LegalDocumentModal
        document={open === 'wholesaler-contract' ? contract.data ?? null : open === 'personal-data-consent' ? consent.data ?? null : null}
        onClose={() => setOpen(null)}
        onAccept={open === 'personal-data-consent' ? () => {
          setAccepted((current) => ({ ...current, consent: true }));
          setOpen(null);
        } : undefined}
        onDownload={() => void download()}
        downloading={downloading}
      />
    </form>
  );
}
