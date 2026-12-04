import { Checkbox, ConfigProvider, Skeleton } from 'antd';
import { FileText } from 'lucide-react';
import registerStyles from '../../../../pages/RegisterPage/RegisterPage.module.css';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import formStyles from '../../../../shared/ui/AuthLayout/authForm.module.css';
import type { LegalDocument } from '../../../sellerAuth/api/sellerAuthApi';
import { contractVersionLabel } from '../../lib/contractDocument';
import styles from './gate.module.css';

/** Belgi 24 px, burchak 6 (sotuvchi-royxat bilan bir xil). */
const CHECK_THEME = { components: { Checkbox: { controlInteractiveSize: 24, borderRadiusSM: 6 } } };

interface ContractBlockProps {
  document: LegalDocument | undefined;
  /** «Tomonlar»: komitent nomi va STIR — backend xulosasida yo'q, rekvizitdan qo'shiladi. */
  principal: { name: string; tin: string };
  onOpenFullText: () => void;
}

/** «Komissiya shartnomasi · Versiya · To‘liq matn» + «Asosiy shartlar» (optovik-royxat 3-qadam, optovik-imzo). */
export function ContractBlock({ document, principal, onOpenFullText }: ContractBlockProps) {
  const { t } = useTranslation();
  if (!document) return <Skeleton active paragraph={{ rows: 5 }} title={false} />;
  // Backend xulosasi bo'lsa — o'sha (yurist matni); bo'lmasa dizayndagi asosiy shartlar.
  const terms = document.summary.length
    ? document.summary.map((item) => [item.term, item.text] as const)
    : ([
        [t('wc.contract.goods'), t('wc.contract.goodsText')],
        [t('wc.contract.fee'), t('wc.contract.feeText')],
        [t('wc.contract.payout'), t('wc.contract.payoutText')],
        [t('wc.contract.refusal'), t('wc.contract.refusalText')],
        [t('wc.contract.receipt'), t('wc.contract.receiptText')],
      ] as const);
  return (
    <div className={styles.contract}>
      <div className={styles.contractHead}>
        <FileText size={20} aria-hidden />
        <div className={styles.contractName}>
          <p>{t('wc.contract.name')}</p>
          <p>{t('wc.contract.version', { version: contractVersionLabel(document, t('wc.gate.versionTbd')) })}</p>
        </div>
        <button type="button" className={`${formStyles.linkButton} ${styles.contractLink}`} onClick={onOpenFullText}>
          {t('wc.contract.fullText')}
        </button>
      </div>
      <div className={styles.contractTerms}>
        <p>{t('wc.contract.terms')}</p>
        <dl>
          <div>
            <dt>{t('wc.contract.parties')}</dt>
            <dd>{t('wc.contract.partiesText', { name: principal.name, tin: principal.tin })}</dd>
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

interface ContractChecksProps {
  value: { contract: boolean; consent: boolean };
  disabled?: boolean;
  onChange: (value: { contract: boolean; consent: boolean }) => void;
  onOpenConsent: () => void;
}

/** «Shartnomani o‘qidim va qabul qilaman» + «Shaxsiy ma’lumotlarim qayta ishlanishiga roziman · Rozilik matni». */
export function ContractChecks({ value, disabled, onChange, onOpenConsent }: ContractChecksProps) {
  const { t } = useTranslation();
  return (
    <ConfigProvider theme={CHECK_THEME}>
      <div className={registerStyles.checks}>
        <Checkbox
          className={registerStyles.check}
          checked={value.contract}
          disabled={disabled}
          onChange={(event) => onChange({ ...value, contract: event.target.checked })}
        >
          {t('wc.contract.accept')}
        </Checkbox>
        <Checkbox
          className={registerStyles.check}
          checked={value.consent}
          disabled={disabled}
          onChange={(event) => onChange({ ...value, consent: event.target.checked })}
        >
          {t('wc.contract.consent')} <span className={registerStyles.dot}>·</span>{' '}
          <button
            type="button"
            className={formStyles.linkButton}
            onClick={(event) => {
              event.preventDefault();
              onOpenConsent();
            }}
          >
            {t('wc.contract.consentLink')}
          </button>
        </Checkbox>
      </div>
    </ConfigProvider>
  );
}
