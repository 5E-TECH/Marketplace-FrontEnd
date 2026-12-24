import { useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import { ArrowRight, CircleX, FileText, ScrollText } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLogoutMutation } from '../../auth/api/useLogoutMutation';
import { downloadLegalDocumentPdf } from '../../sellerAuth/api/sellerAuthApi';
import { useLegalDocumentQuery } from '../../sellerAuth/api/useLegalDocumentQuery';
import { LegalDocumentModal } from '../../sellerAuth/ui/LegalDocumentModal';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { CheckBox } from '../../../shared/ui/CheckBox/CheckBox';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { useAcceptAgreementMutation, useSellerProfileQuery } from '../api/sellerProfileApi';
import type { PendingAgreement, SellerProfile } from '../model/sellerProfileTypes';
import styles from './PendingAgreementsDialog.module.css';

/**
 * Qayta qabul oynasi (umumiy-oferta-qayta): superadmin ofertaning yoki rozilikning yangi versiyasini e'lon qilgach,
 * sotuvchi kabinetga kirganda chiqadi — backend profilidagi `pendingAgreements` (joriy matnli versiya qabul
 * qilinmagan). «Qabul qilish» — `POST /affiliate/agreements`; «Keyinroq» — shu kirishda yopiladi, keyingi kirishda
 * yana chiqadi. Kabinetni cheklash va rad etish backendda yo'q — oyna buni va'da qilmaydi.
 *
 * BE-140 (FE-107): hujjat turini sotuvchi hech qabul qilmagan (superadmin ochgan hisob, birinchi kirish) — server kabinetni
 * qabul qilinguncha 403 `OFFER_NOT_ACCEPTED` bilan yopadi: «Keyinroq» o'rnida «Chiqish», oyna yopilmaydi; oxirgi hujjat
 * qabul qilingach kabinet ma'lumotlari qayta o'qiladi.
 */
export function PendingAgreementsDialog() {
  const profile = useSellerProfileQuery();
  const [later, setLater] = useState<readonly string[]>([]);
  const pending = profile.data?.pendingAgreements.find((item) => !later.includes(pendingKey(item))) ?? null;
  if (!profile.data || !pending) return null;
  return (
    <PendingAgreementView
      key={pendingKey(pending)}
      pending={pending}
      profile={profile.data}
      onStale={profile.refetch}
      onLater={() => setLater((keys) => [...keys, pendingKey(pending)])}
    />
  );
}

function pendingKey(item: PendingAgreement): string {
  return `${item.type}@${item.version}`;
}

interface PendingAgreementViewProps {
  pending: PendingAgreement;
  profile: SellerProfile;
  /** Profilni qayta o'qish (TanStack `refetch` — barqaror havola). */
  onStale: () => unknown;
  onLater: () => void;
}

function PendingAgreementView({ pending, profile, onStale, onLater }: PendingAgreementViewProps) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const queryClient = useQueryClient();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const document = useLegalDocumentQuery(pending.type);
  const accept = useAcceptAgreementMutation();
  const logout = useLogoutMutation();
  const [checked, setChecked] = useState(false);
  const [checkError, setCheckError] = useState(false);
  const [reading, setReading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const checkRef = useRef<HTMLLabelElement>(null);
  const doc = document.data && document.data.version === pending.version ? document.data : null;
  const stale = document.data && !doc;
  const { refetch } = document;

  // Hujjat (30 daqiqa kesh) yoki profil eski bo'lsa — ikkalasini serverdan qayta o'qiymiz.
  useEffect(() => {
    if (!stale) return;
    void refetch();
    void onStale();
  }, [stale, refetch, onStale]);

  if (!doc) return null;
  const accepted = profile.agreements.find((item) => item.type === pending.type && item.current) ?? null;
  // Bu turdagi hujjat hech qabul qilinmagan — server kabinetni yopib turibdi (BE-140 `OFFER_NOT_ACCEPTED`).
  const first = accepted === null;
  const version = (value: string) => t('lgd.re.version', { version: value });

  const submit = () => {
    if (!checked) {
      setCheckError(true);
      checkRef.current?.querySelector('input')?.focus();
      return;
    }
    accept.mutate(
      { type: pending.type, version: pending.version },
      {
        onSuccess: (next) => {
          // Birinchi qabul: kabinet so'rovlari 403 olgan — hujjat qolmagach hammasi qayta o'qiladi.
          if (first && !next.pendingAgreements.length) void queryClient.invalidateQueries();
          notification.success({
            title: t(`lgd.re.done.${pending.type}` as TranslationKey),
            description: t('lgd.re.doneText', { version: pending.version, at: tashkentDateTime(Date.now()) }),
            placement: phone ? 'top' : 'bottomRight',
            duration: 6,
          });
        },
        // Versiya shu orada yana yangilangan bo'lsa — profil va matnni qayta o'qiymiz.
        onError: () => void refetch(),
      },
    );
  };

  const download = () => {
    setDownloading(true);
    downloadLegalDocumentPdf(doc.type, doc.version)
      .catch((error: unknown) => notification.error({ title: t('lgd.pdfError'), description: getApiErrorMessage(error), placement: phone ? 'top' : 'bottomRight' }))
      .finally(() => setDownloading(false));
  };

  if (reading) return <LegalDocumentModal document={doc} onClose={() => setReading(false)} onDownload={download} downloading={downloading} />;

  const pdfLink = (
    <button type="button" className={styles.link} onClick={() => setReading(true)} data-testid="reaccept-read">
      <FileText aria-hidden />
      {t('lgd.re.pdf')}
    </button>
  );

  return (
    <Dialog
      open
      title={t(`lgd.re.title.${pending.type}` as TranslationKey)}
      description={doc.effectiveAt ? t('lgd.re.published', { version: doc.version, date: tashkentDay(doc.effectiveAt) }) : t('lgd.re.publishedNoDate', { version: doc.version })}
      icon={<ScrollText />}
      width={560}
      locked={first || accept.isPending}
      onClose={first ? () => undefined : onLater}
      closeButton={false}
      testId="reaccept-dialog"
      footer={
        <>
          {phone ? null : pdfLink}
          <span className={styles.footerEnd}>
            {first ? (
              <DialogCancel onClick={() => logout.mutate()} disabled={accept.isPending || logout.isPending}>{t('pwl.cp.signOut')}</DialogCancel>
            ) : (
              <DialogCancel onClick={onLater} disabled={accept.isPending}>{t('lgd.re.later')}</DialogCancel>
            )}
            <DialogPrimary onClick={submit} saving={accept.isPending} savingLabel={t('lgd.re.accepting')} shortcut={false}>{t('lgd.re.accept')}</DialogPrimary>
          </span>
        </>
      }
    >
      <div className={styles.versions}>
        <div className={styles.versionCol}>
          <span className={styles.versionLabel}>{t('lgd.re.yours')}</span>
          <span className={styles.versionValue}>{accepted ? version(accepted.version) : '—'}</span>
          <span className={styles.versionSub}>{accepted ? tashkentDateTime(accepted.acceptedAt) : t('lgd.re.yoursNone')}</span>
        </div>
        <ArrowRight className={styles.arrow} aria-hidden />
        <div className={styles.versionCol}>
          <span className={styles.versionLabel}>{t('lgd.re.new')}</span>
          <span className={styles.versionValue}>{version(doc.version)}</span>
          <span className={styles.versionSub}>{t('lgd.re.mustAccept')}</span>
        </div>
      </div>
      <div>
        <h4 className={styles.changesTitle}>{t('lgd.re.changes')}</h4>
        {doc.summary.length ? (
          <ul className={styles.changes} aria-label={t('lgd.re.changesList')}>
            {doc.summary.map((item) => (
              <li key={item.term} className={styles.change}>
                <span className={styles.changeTerm}>{item.term}</span>
                <span className={styles.changeText}>{item.text}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.note}>{t('lgd.re.noSummary')}</p>
        )}
      </div>
      {phone ? <div>{pdfLink}</div> : null}
      <div>
        <label ref={checkRef} className={styles.check}>
          <CheckBox
            checked={checked}
            onChange={(event) => {
              setChecked(event.target.checked);
              setCheckError(false);
            }}
            aria-invalid={checkError || undefined}
            aria-describedby={checkError ? 'reaccept-check-error' : undefined}
            data-testid="reaccept-check"
          />
          <span>{t(`lgd.re.check.${pending.type}` as TranslationKey, { version: doc.version })}</span>
        </label>
        {checkError ? (
          <p id="reaccept-check-error" className={styles.error} role="alert">
            <CircleX aria-hidden />
            {t('lgd.re.checkError')}
          </p>
        ) : null}
      </div>
      {accept.error ? (
        <p className={styles.error} role="alert">
          <CircleX aria-hidden />
          {`${t('lgd.re.error')}: ${getApiErrorMessage(accept.error)}`}
        </p>
      ) : null}
      <p className={styles.note}>{t('lgd.re.note')}</p>
    </Dialog>
  );
}
