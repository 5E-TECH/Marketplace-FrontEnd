import { App } from 'antd';
import { CircleX, Send } from 'lucide-react';
import { useState } from 'react';
import { useLegalCountsQueries, usePublishLegalMutation } from '../../../features/legalDocuments/api/legalDocumentsQueries';
import { draftEffectiveAt, summaryKind, toPublishInput, type LegalDraft } from '../../../features/legalDocuments/lib/legalRules';
import { LEGAL_TYPES, type LegalType } from '../../../features/legalDocuments/model/legalTypes';
import type { LegalDocument } from '../../../features/sellerAuth/api/sellerAuthApi';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { CheckBox } from '../../../shared/ui/CheckBox/CheckBox';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { SaveError } from '../components/FraudSaveDialog';
import { isContract, legalDocName } from './legalCatalog';
import styles from './Legal.module.css';

interface LegalPublishDialogProps {
  type: LegalType;
  draft: LegalDraft;
  current: LegalDocument;
  phone: boolean;
  onClose: () => void;
  onPublished: () => void;
}

/**
 * E'lon tasdig'i (holat 3): versiya (eski → yangi), xulosa, kimga ta'sir qiladi, kuchga kirish va «Matn yurist bilan
 * kelishilgan» belgisi (matn — yuristniki, EQ-10). `PUT /admin/legal/documents/{type}`; 409 / 403 — server xabari.
 */
export function LegalPublishDialog({ type, draft, current, phone, onClose, onPublished }: LegalPublishDialogProps) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const publish = usePublishLegalMutation(type);
  const counts = useLegalCountsQueries()[LEGAL_TYPES.indexOf(type)]?.data ?? null;
  const [lawyer, setLawyer] = useState(false);
  const [lawyerError, setLawyerError] = useState(false);
  const [openedAt] = useState(() => Date.now());
  const contract = isContract(type);
  const input = toPublishInput(draft);
  const effectiveAt = draftEffectiveAt(draft);
  const doc = t(legalDocName(type));
  const hasText = current.sections.length > 0;
  const affected = counts ? counts.counts.all - counts.counts.blocked : null;

  const submit = () => {
    if (!lawyer) {
      setLawyerError(true);
      return;
    }
    publish.mutate(input, {
      onSuccess: () => {
        const from = t('lgd.pub.fromPrefix', { version: current.version });
        const description = effectiveAt
          ? t('lgd.pub.doneLater', { doc, from, version: input.version, at: tashkentDateTime(effectiveAt) })
          : contract
            ? t('lgd.pub.doneContract', { doc, from, version: input.version })
            : affected !== null
              ? t('lgd.pub.doneCount', { doc, from, version: input.version, count: affected })
              : t('lgd.pub.doneNow', { doc, from, version: input.version });
        notification.success({ title: t('lgd.pub.done'), description, placement: phone ? 'top' : 'bottomRight', duration: 6 });
        onClose();
        onPublished();
      },
    });
  };

  const footer = (
    <>
      <DialogCancel onClick={onClose} disabled={publish.isPending}>{t('lgd.pub.cancel')}</DialogCancel>
      <DialogPrimary onClick={submit} saving={publish.isPending} savingLabel={t('lgd.pub.saving')} icon={<Send aria-hidden />} shortcut={false}>
        {t('lgd.pub.submit')}
      </DialogPrimary>
    </>
  );

  return (
    <Dialog
      open
      title={t('lgd.pub.title', { version: input.version })}
      description={t('lgd.pub.desc', { doc, at: tashkentDateTime(openedAt) })}
      icon={<Send />}
      width={560}
      locked={publish.isPending}
      onClose={onClose}
      footer={footer}
      testId="legal-publish-dialog"
    >
      <div className={styles.dlgBody}>
        <div className={styles.dlgRow} data-testid="legal-publish-change">
          <span className={styles.dlgLabel}>{t('lgd.pub.change')}:</span>
          <span className={styles.delta}>{t('lgd.audit.change', { from: current.version, to: input.version })}</span>
        </div>
        <div className={styles.field}>
          <p className={styles.dlgLabel}>{contract ? t('lgd.pub.summaryContract') : t('lgd.pub.summary')}</p>
          <ul className={styles.dlgList}>
            {input.summary.map((item, index) => {
              const kind = summaryKind(item, current.summary);
              return (
                <li key={`${item.term}-${index}`} className={styles.dlgRow}>
                  <span className={styles.dlgStrong}>{item.term}</span>
                  {kind !== 'SAME' ? <span className={styles.tag} data-kind={kind}>{t(`lgd.kind.${kind}` as TranslationKey)}</span> : null}
                </li>
              );
            })}
          </ul>
        </div>
        <p className={styles.dlgText}>
          {contract
            ? t('lgd.pub.impactContract')
            : affected !== null
              ? <>{t('lgd.pub.impactCount', { count: affected })}{counts?.counts.blocked ? ` ${t('lgd.pub.impactBlocked', { count: counts.counts.blocked })}` : ''}</>
              : t('lgd.pub.impact')}
        </p>
        <p className={styles.dlgText}>
          {!hasText
            ? t('lgd.pub.first')
            : effectiveAt
              ? t('lgd.pub.outdatedLater', { current: current.version, at: tashkentDateTime(effectiveAt) })
              : t('lgd.pub.outdated', { current: current.version, version: input.version })}
        </p>
        <div className={styles.field}>
          <p className={styles.dlgLabel}>{t('lgd.ed.when')}</p>
          <p className={styles.dlgText} data-testid="legal-publish-when">{effectiveAt ? t('lgd.pub.whenLater', { at: tashkentDateTime(effectiveAt) }) : t('lgd.pub.whenNow')}</p>
        </div>
        <div className={styles.field}>
          <label className={styles.checkRow}>
            <CheckBox checked={lawyer} onChange={(event) => { setLawyer(event.target.checked); setLawyerError(false); }} data-testid="legal-publish-lawyer" />
            <span>{t('lgd.pub.lawyer')}</span>
          </label>
          {lawyerError ? <p className={styles.error} role="alert"><CircleX aria-hidden /><span>{t('lgd.pub.lawyerError')}</span></p> : null}
        </div>
        {publish.error ? <SaveError error={publish.error} title={t('lgd.pub.error')} /> : null}
      </div>
    </Dialog>
  );
}
