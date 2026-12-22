import { Button, Checkbox, ConfigProvider, Skeleton } from 'antd';
import { FileText } from 'lucide-react';
import registerStyles from '../../../pages/RegisterPage/RegisterPage.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import formStyles from '../../../shared/ui/AuthLayout/authForm.module.css';
import { SheetModal } from '../../../shared/ui/SheetModal/SheetModal';
import legalStyles from '../../sellerAuth/ui/LegalDocumentModal.module.css';
import styles from '../../wholesalerCabinet/ui/gate/gate.module.css';
import type { OperatorContractDocument } from '../api/operatorMarketApi';

/** Belgi 24 px, burchak 6 (sotuvchi-royxat bilan bir xil). */
const CHECK_THEME = { components: { Checkbox: { controlInteractiveSize: 24, borderRadiusSM: 6 } } };

/** «Kuchga kirgan: 01.03.2027» yoki «sanasi belgilanmagan». */
function versionLine(t: ReturnType<typeof useTranslation>['t'], document: OperatorContractDocument) {
  return t('omk.contract.version', {
    version: document.version,
    date: document.effectiveAt ? tashkentDateTime(document.effectiveAt).slice(0, 10) : t('omk.contract.dateTbd'),
  });
}

/**
 * «YaTT operator xizmat shartnomasi · versiya · To‘liq matn» + asosiy shartlar (optovik shartnoma bloki kabi). Server
 * xulosasi bo'lsa — o'sha (yurist matni); bo'lmasa platforma qoidalaridan asosiy shartlar.
 */
export function OperatorContractBlock({ document, name, tin, onOpenFullText }: { document: OperatorContractDocument | undefined; name: string; tin: string; onOpenFullText: () => void }) {
  const { t } = useTranslation();
  if (!document) return <Skeleton active paragraph={{ rows: 5 }} title={false} />;
  const terms = document.summary.length
    ? document.summary.map((item) => [item.term, item.text] as const)
    : ([
        [t('omk.contract.work'), t('omk.contract.workText')],
        [t('omk.contract.fee'), t('omk.contract.feeText')],
        [t('omk.contract.payout'), t('omk.contract.payoutText')],
        [t('omk.contract.tax'), t('omk.contract.taxText')],
        [t('omk.contract.data'), t('omk.contract.dataText')],
      ] as const);
  return (
    <div className={styles.contract} data-testid="operator-contract">
      <div className={styles.contractHead}>
        <FileText size={20} aria-hidden />
        <div className={styles.contractName}>
          <p>{t('omk.contract.name')}</p>
          <p>{versionLine(t, document)}</p>
        </div>
        <button type="button" className={`${formStyles.linkButton} ${styles.contractLink}`} onClick={onOpenFullText}>
          {t('omk.contract.fullText')}
        </button>
      </div>
      <div className={styles.contractTerms}>
        <p>{t('omk.contract.terms')}</p>
        <dl>
          <div>
            <dt>{t('omk.contract.parties')}</dt>
            <dd>{t('omk.contract.partiesText', { name: name || '—', tin: tin || '—' })}</dd>
          </div>
          {terms.map(([term, text]) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

/** Shartnomaning to'liq matni (oferta oynasi kabi): xulosa va bo'limlar; telefonda pastdan varaq. */
export function OperatorContractDialog({ document, onClose, onAccept }: { document: OperatorContractDocument | null; onClose: () => void; onAccept?: () => void }) {
  const { t } = useTranslation();
  return (
    <SheetModal
      open={document !== null}
      width={720}
      title={document ? (
        <span className={legalStyles.modalTitle}>
          <span>{t('omk.contract.name')}</span>
          <span className={legalStyles.modalMeta}>{versionLine(t, document)}</span>
        </span>
      ) : null}
      onCancel={onClose}
      footer={document ? (
        <div className={onAccept ? legalStyles.modalActions : legalStyles.modalActionsSingle}>
          <Button className={formStyles.secondary} onClick={onClose}>{t('omk.close')}</Button>
          {onAccept ? <Button className={formStyles.secondary} type="primary" onClick={onAccept}>{t('omk.contract.acceptButton')}</Button> : null}
        </div>
      ) : null}
    >
      {document ? (
        <div className={legalStyles.documentBody} role="document" aria-label={t('omk.contract.name')} tabIndex={0} data-testid="operator-contract-text">
          {document.summary.length ? (
            <section className={legalStyles.documentSummary}>
              <h3>{t('omk.contract.terms')}</h3>
              <ul>
                {document.summary.map((item) => <li key={item.term}><strong>{item.term}</strong> {item.text}</li>)}
              </ul>
            </section>
          ) : null}
          {document.sections.map((section) => (
            <section key={section.id} className={legalStyles.documentSection}>
              <h3>{section.title}</h3>
              <p>{section.body}</p>
            </section>
          ))}
        </div>
      ) : null}
    </SheetModal>
  );
}

/** «Shartnomani o‘qidim va qabul qilaman» (+ ixtiyoriy «Shaxsiy ma’lumotlarim qayta ishlanishiga roziman · Rozilik matni»). */
export function OperatorContractChecks({ contract, consent, disabled, onContract, onConsent, onOpenConsent }: {
  contract: boolean;
  consent?: boolean;
  disabled?: boolean;
  onContract: (value: boolean) => void;
  onConsent?: (value: boolean) => void;
  onOpenConsent?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <ConfigProvider theme={CHECK_THEME}>
      <div className={registerStyles.checks}>
        <Checkbox className={registerStyles.check} checked={contract} disabled={disabled} onChange={(event) => onContract(event.target.checked)} data-testid="operator-contract-accept">
          {t('omk.contract.accept')}
        </Checkbox>
        {onConsent ? (
          <Checkbox className={registerStyles.check} checked={Boolean(consent)} disabled={disabled} onChange={(event) => onConsent(event.target.checked)} data-testid="operator-consent-accept">
            {t('omk.contract.consent')} <span className={registerStyles.dot}>·</span>{' '}
            <button
              type="button"
              className={formStyles.linkButton}
              onClick={(event) => {
                event.preventDefault();
                onOpenConsent?.();
              }}
            >
              {t('omk.contract.consentLink')}
            </button>
          </Checkbox>
        ) : null}
      </div>
    </ConfigProvider>
  );
}
