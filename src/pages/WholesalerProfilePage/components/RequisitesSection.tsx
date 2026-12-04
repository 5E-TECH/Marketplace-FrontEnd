import { CircleX, Hourglass, Pencil } from 'lucide-react';
import { useState } from 'react';
import { useCancelRequisitesChangeMutation, useRequisitesChangeMutation } from '../../../features/wholesalerCabinet/api/profileQueries';
import type { WholesalerProfile } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import { legalForm, readRequisitesChange, validateRequisitesForm, type RequisitesForm, type RequisitesFormErrors } from '../../../features/wholesalerCabinet/model/profileModel';
import type { CabinetProfileView, RequisitesChangeView } from '../../../features/wholesalerCabinet/model/profileTypes';
import { useDocumentUploads } from '../../../features/wholesalerCabinet/lib/useDocumentUploads';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { uploadedDocumentId, useNotify } from '../model/profileFormat';
import styles from '../WholesalerProfilePage.module.css';
import { DocumentField } from './DocumentField';
import { ChangeBanner, Row, Section, TextField } from './ProfileUi';

const withoutStop = (text: string) => text.trim().replace(/[.!?]+$/u, '');

/** «Yuridik shaxs (MChJ)» — tashkiliy shakl nomidan; YaTT to'liq nomi. */
function useLegalType(profile: WholesalerProfile): string {
  const { t } = useTranslation();
  if (profile.legalType === 'SOLE_PROPRIETOR') return t('wc.profile.legalFull.SOLE_PROPRIETOR');
  if (!profile.legalType) return '—';
  const form = legalForm(profile.name);
  return form ? t('wc.profile.legalFull.entityForm', { form }) : t('wc.profile.legalFull.LEGAL_ENTITY');
}

/**
 * «Kompaniya rekvizitlari» (optovik-profil; holatlar 1): ko'rish — asosiy; «O‘zgartirish» — shu kartaning o'zida
 * forma, so'rov adminga (taklif: `POST /wholesaler/profile/requisites-change`), STIR o'zgarmaydi. Backend profilda
 * `requisitesChangeRequest` bermasa — shu sessiyada yuborilgan so'rov banneri ko'rinadi.
 */
export function RequisitesSection({ profile }: { profile: CabinetProfileView }) {
  const { t } = useTranslation();
  const notify = useNotify();
  const cancel = useCancelRequisitesChangeMutation();
  const legalType = useLegalType(profile);
  const [editing, setEditing] = useState(false);
  const [sent, setSent] = useState<RequisitesChangeView | null>(null);
  const known = 'requisitesChangeRequest' in profile;
  const change = known ? readRequisitesChange(profile.requisitesChangeRequest) : sent;
  const pending = change?.status === 'PENDING';

  if (editing) {
    return (
      <RequisitesEditor
        profile={profile}
        onClose={() => setEditing(false)}
        onSent={(request) => {
          setSent(request);
          setEditing(false);
        }}
      />
    );
  }

  const cancelRequest = (request: RequisitesChangeView) =>
    cancel.mutate(request.id, {
      onSuccess: () => {
        setSent(null);
        notify.success(t('wc.profile.req.cancelled'));
      },
      onError: (error) => notify.failure(error),
    });

  return (
    <Section
      id="profile-requisites"
      order="requisites"
      testId="profile-requisites"
      title={t('wc.profile.req.title')}
      sub={t('wc.profile.req.sub')}
      aside={
        <button type="button" className={styles.small} disabled={pending} onClick={() => setEditing(true)}>
          <Pencil aria-hidden />
          {t('wc.profile.req.edit')}
        </button>
      }
    >
      {change?.status === 'PENDING' ? (
        <ChangeBanner
          tone="info"
          icon={<Hourglass aria-hidden />}
          title={t('wc.profile.req.pendingTitle')}
          testId="profile-requisites-pending"
          action={
            <button type="button" className={styles.textButton} disabled={cancel.isPending} aria-busy={cancel.isPending || undefined} onClick={() => cancelRequest(change)}>
              {t('wc.profile.req.cancelRequest')}
            </button>
          }
        >
          {t('wc.profile.req.pendingText', {
            facts: [
              change.name !== profile.name ? change.name : null,
              change.directorName !== (profile.directorName ?? '') ? change.directorName : null,
              change.address !== profile.address ? change.address : null,
              change.requestedAt ? tashkentDateTime(change.requestedAt) : null,
              change.fileName,
            ].filter(Boolean).join(' · '),
          })}
        </ChangeBanner>
      ) : change?.status === 'REJECTED' ? (
        <ChangeBanner tone="danger" icon={<CircleX aria-hidden />} title={t('wc.profile.req.rejectedTitle')} testId="profile-requisites-rejected">
          {t('wc.profile.reason')} {change.note ? withoutStop(change.note) : <span className={styles.tbd}>{t('wc.profile.noteTbd')}</span>}. {t('wc.profile.req.rejectedRest')}
        </ChangeBanner>
      ) : null}
      <dl className={styles.rows}>
        <Row label={t('wc.profile.req.type')} value={legalType} />
        <Row label={t('wc.profile.req.name')} value={profile.name} />
        <Row label={t('wc.profile.req.tin')} value={profile.tin ?? '—'} sub={t('wc.profile.req.tinSub')} />
        <Row label={t('wc.profile.req.director')} value={profile.directorName ?? '—'} />
        <Row label={t('wc.profile.req.address')} value={profile.address ?? '—'} />
        <Row label={t('wc.profile.req.description')} value={profile.description ?? '—'} />
      </dl>
      <p className={styles.note}>{t('wc.profile.req.note')}</p>
    </Section>
  );
}

/** Tahrir (holatlar 1): nom va rahbar majburiy, STIR qulflangan, yuridik manzil, asos hujjat; «So‘rov yuborish». */
function RequisitesEditor({ profile, onClose, onSent }: { profile: WholesalerProfile; onClose: () => void; onSent: (request: RequisitesChangeView) => void }) {
  const { t } = useTranslation();
  const notify = useNotify();
  const request = useRequisitesChangeMutation();
  const uploads = useDocumentUploads({ kind: 'KYC' });
  const [form, setForm] = useState<RequisitesForm>({ name: profile.name, directorName: profile.directorName ?? '', address: profile.address ?? '' });
  const [errors, setErrors] = useState<RequisitesFormErrors>({});
  const [waiting, setWaiting] = useState(false);
  const documentId = uploadedDocumentId(uploads.items);

  const patch = (key: keyof RequisitesForm, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined, form: undefined }));
  };

  const close = () => {
    uploads.reset();
    onClose();
  };

  const submit = () => {
    const problems = validateRequisitesForm(form, profile, Boolean(documentId));
    setErrors(problems);
    setWaiting(uploads.uploading);
    if (Object.keys(problems).length || uploads.uploading) return;
    request.mutate(
      { name: form.name.trim(), directorName: form.directorName.trim(), address: form.address.trim() || undefined, documentId: documentId ?? undefined },
      {
        onSuccess: (sent) => {
          notify.success(t('wc.profile.req.sent'), t('wc.profile.req.sentText'));
          onSent(sent);
        },
        onError: (error) => notify.failure(error),
      },
    );
  };

  return (
    <section className={styles.section} data-gap="16" data-order="requisites" aria-labelledby="profile-requisites" data-testid="profile-requisites-edit">
      <div className={styles.sectionHead}>
        <div className={styles.sectionTitle}>
          <h2 id="profile-requisites">{t('wc.profile.req.title')}</h2>
          <span className={styles.sectionSub}>{t('wc.profile.req.editSub')}</span>
        </div>
      </div>
      <div className={styles.formGrid}>
        <TextField
          id="profile-req-name"
          label={t('wc.profile.req.fieldName')}
          required
          value={form.name}
          error={errors.name ? t('wc.profile.req.nameRequired') : null}
          autoFocus
          disabled={request.isPending}
          onChange={(value) => patch('name', value)}
        />
        <TextField id="profile-req-tin" label={t('wc.profile.req.tin')} value={profile.tin ?? ''} readOnly hint={t('wc.profile.req.tinLocked')} />
        <TextField
          id="profile-req-director"
          label={t('wc.profile.req.director')}
          required
          value={form.directorName}
          error={errors.directorName ? t('wc.profile.req.directorRequired') : null}
          disabled={request.isPending}
          onChange={(value) => patch('directorName', value)}
        />
        <TextField id="profile-req-address" label={t('wc.profile.req.address')} value={form.address} disabled={request.isPending} onChange={(value) => patch('address', value)} />
      </div>
      <DocumentField
        id="profile-req-basis"
        label={t('wc.profile.req.basis')}
        hint={t('wc.profile.req.basisHint')}
        uploads={uploads}
        error={waiting && uploads.uploading ? t('wc.profile.req.uploading') : null}
        disabled={request.isPending}
      />
      {errors.form ? <p className={styles.formError} role="alert"><strong>{t('wc.profile.req.unchanged')}</strong></p> : null}
      <div className={styles.formFoot}>
        <button type="button" className={styles.button} disabled={request.isPending} onClick={close}>{t('wc.profile.cancel')}</button>
        <button type="button" className={styles.buttonPrimary} disabled={request.isPending} aria-busy={request.isPending || undefined} onClick={submit}>
          {request.isPending ? t('wc.profile.req.sending') : t('wc.profile.req.send')}
        </button>
      </div>
    </section>
  );
}
