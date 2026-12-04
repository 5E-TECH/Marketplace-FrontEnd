import { CircleX, Hourglass, KeyRound, Landmark, Pencil } from 'lucide-react';
import { useState } from 'react';
import { httpStatus } from '../../../features/wholesalerCabinet/lib/httpStatus';
import { useBankChangeMutation, useCancelBankChangeMutation, useConfirmBankChangeMutation } from '../../../features/wholesalerCabinet/api/profileQueries';
import type { WholesalerProfile } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import {
  groupAccount, isSmsCode, maskAccount, readBankChange, validateBankForm, type BankForm, type BankFormErrors,
} from '../../../features/wholesalerCabinet/model/profileModel';
import type { BankChangeInput, BankChangeView, CodeChallenge } from '../../../features/wholesalerCabinet/model/profileTypes';
import { useDocumentUploads } from '../../../features/wholesalerCabinet/lib/useDocumentUploads';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { PHONE_QUERY, uploadedDocumentId, useNotify } from '../model/profileFormat';
import styles from '../WholesalerProfilePage.module.css';
import { CodeStep, type CodeError } from './CodeStep';
import { DocumentField } from './DocumentField';
import { ChangeBanner, Row, Section, Summary, TextField } from './ProfileUi';

const withoutStop = (text: string) => text.trim().replace(/[.!?]+$/u, '');

/** «Kim tasdiqlaydi: [TZ’da yo‘q — 37-savol].» — bank so'rovi matnlari oxirida. */
function Approver() {
  const { t } = useTranslation();
  return <> {t('wc.profile.approver')} <span className={styles.tbd}>{t('wc.profile.approverTbd')}</span>.</>;
}

/**
 * «Bank rekvizitlari» (optovik-profil; holatlar 2): bank, MFO, hisob; o'zgartirish — bank xati + SMS kod bilan so'rov,
 * admin tasdiqlaguncha eski hisob ishlaydi. Ochiq so'rov — ko'k banner va «So‘rovni bekor qilish»; rad etilgan — qizil.
 */
export function BankSection({ profile }: { profile: WholesalerProfile }) {
  const { t } = useTranslation();
  const phone = useMediaQuery(PHONE_QUERY);
  const notify = useNotify();
  const cancel = useCancelBankChangeMutation();
  const [open, setOpen] = useState(false);
  const change = readBankChange(profile.bankChangeRequest);
  const pending = change?.status === 'PENDING';
  const current = maskAccount(profile.bankAccount);

  const cancelRequest = (request: BankChangeView) =>
    cancel.mutate(request.id, {
      onSuccess: () => notify.success(t('wc.profile.bank.cancelled')),
      onError: (error) => notify.failure(error),
    });

  return (
    <Section
      id="profile-bank"
      order="bank"
      testId="profile-bank"
      title={t('wc.profile.bank.title')}
      sub={t('wc.profile.bank.sub')}
      aside={
        <button type="button" className={styles.small} disabled={pending} onClick={() => setOpen(true)}>
          <Pencil aria-hidden />
          {t('wc.profile.req.edit')}
        </button>
      }
    >
      {change?.status === 'PENDING' ? (
        <ChangeBanner
          tone="info"
          icon={<Hourglass aria-hidden />}
          title={t('wc.profile.bank.pendingTitle')}
          testId="profile-bank-pending"
          action={
            <button type="button" className={styles.textButton} disabled={cancel.isPending} aria-busy={cancel.isPending || undefined} onClick={() => cancelRequest(change)}>
              {t('wc.profile.bank.cancel')}
            </button>
          }
        >
          {t('wc.profile.bank.pendingText', {
            facts: [maskAccount(change.bankAccount), change.requestedAt ? tashkentDateTime(change.requestedAt) : null, change.fileName].filter(Boolean).join(' · '),
            current,
          })}
          <Approver />
        </ChangeBanner>
      ) : change?.status === 'REJECTED' ? (
        <ChangeBanner tone="danger" icon={<CircleX aria-hidden />} title={t('wc.profile.bank.rejectedTitle')} testId="profile-bank-rejected">
          {t('wc.profile.reason')} {change.note ? withoutStop(change.note) : <span className={styles.tbd}>{t('wc.profile.noteTbd')}</span>}. {t('wc.profile.bank.rejectedRest', { current })}
        </ChangeBanner>
      ) : null}
      <dl className={styles.rows}>
        <Row label={t('wc.profile.bank.bank')} value={profile.bankName ?? '—'} />
        <Row label={t('wc.profile.bank.mfo')} value={profile.bankMfo ?? '—'} />
        <Row label={t('wc.profile.bank.account')} value={groupAccount(profile.bankAccount)} />
      </dl>
      <p className={styles.note}>{t('wc.profile.bank.note')}</p>
      {open ? <BankChangeDialog profile={profile} phone={phone} onClose={() => setOpen(false)} /> : null}
    </Section>
  );
}

type Step = { kind: 'form' } | { kind: 'code'; input: BankChangeInput; challenge: CodeChallenge };

/** «Bank rekvizitini o‘zgartirish» (holatlar 3): 1 / 2 — yangi hisob va bank xati; 2 / 2 — SMS kod, so'rov adminga. */
function BankChangeDialog({ profile, phone, onClose }: { profile: WholesalerProfile; phone: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const notify = useNotify();
  const request = useBankChangeMutation();
  const confirm = useConfirmBankChangeMutation();
  const uploads = useDocumentUploads({ kind: 'KYC' });
  const [step, setStep] = useState<Step>({ kind: 'form' });
  const [form, setForm] = useState<BankForm>({ bankName: '', bankMfo: '', bankAccount: '' });
  const [errors, setErrors] = useState<BankFormErrors>({});
  const [letterError, setLetterError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<CodeError>(null);
  const busy = request.isPending || confirm.isPending;

  const patch = (key: keyof BankForm, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };
  const fieldError = (key: keyof BankForm) => {
    const problem = errors[key];
    if (!problem) return null;
    if (problem === 'mfo') return t('wc.profile.bank.mfoInvalid');
    if (problem === 'account') return t('wc.profile.bank.accountInvalid');
    if (problem === 'same') return t('wc.profile.bank.same');
    return t('wc.profile.required');
  };

  const send = (input: BankChangeInput, resend = false) =>
    request.mutate(input, {
      onSuccess: (challenge) => {
        setStep({ kind: 'code', input, challenge });
        setCode('');
        setCodeError(null);
        if (resend) notify.success(t('wc.profile.code.resent'));
      },
      onError: (error) => notify.failure(error),
    });

  const next = () => {
    const problems = validateBankForm(form, profile.bankAccount);
    const documentId = uploadedDocumentId(uploads.items);
    const letter = documentId ? null : t(uploads.uploading ? 'wc.profile.bank.letterUploading' : 'wc.profile.bank.letterRequired');
    setErrors(problems);
    setLetterError(letter);
    if (Object.keys(problems).length || !documentId) return;
    send({ bankName: form.bankName.trim(), bankMfo: form.bankMfo, bankAccount: form.bankAccount, documentId });
  };

  const submit = (current: Extract<Step, { kind: 'code' }>) => {
    if (!isSmsCode(code)) {
      setCodeError('invalid');
      return;
    }
    confirm.mutate(
      { requestId: current.challenge.requestId, code },
      {
        onSuccess: () => {
          notify.success(t('wc.profile.bank.sent'), t('wc.profile.bank.sentText'));
          onClose();
        },
        onError: (error) => {
          const status = httpStatus(error);
          if (status === 400) setCodeError('wrong');
          else if (status === 410) setCodeError('expired');
          else notify.failure(error);
        },
      },
    );
  };

  if (step.kind === 'code') {
    return (
      <Dialog
        open
        width={520}
        icon={<KeyRound size={20} />}
        title={t('wc.profile.bank.step2Title')}
        description={phone ? t('wc.profile.bank.step2Phone') : t('wc.profile.bank.step2', { name: profile.name })}
        locked={busy}
        onClose={onClose}
        testId="profile-bank-code"
        footer={
          <>
            <DialogCancel onClick={() => setStep({ kind: 'form' })} disabled={busy}>{t('wc.profile.back')}</DialogCancel>
            <DialogPrimary shortcut={false} saving={confirm.isPending} savingLabel={t('wc.profile.req.sending')} onClick={() => submit(step)}>
              {t('wc.profile.bank.send')}
            </DialogPrimary>
          </>
        }
      >
        <div className={styles.dialogBody}>
          <Summary
            items={[
              { label: t('wc.profile.bank.accountChange'), value: `${maskAccount(profile.bankAccount)} → ${maskAccount(step.input.bankAccount)}` },
              { label: t('wc.profile.bank.bank'), value: t('wc.profile.bank.bankLine', { bank: step.input.bankName, mfo: step.input.bankMfo }) },
            ]}
          />
          <CodeStep
            id="profile-bank-code-input"
            challenge={step.challenge}
            code={code}
            error={codeError}
            resending={request.isPending}
            disabled={confirm.isPending}
            onCode={(value) => {
              setCode(value);
              if (codeError !== 'expired') setCodeError(null);
            }}
            onResend={() => send(step.input, true)}
          />
          <p className={styles.dialogNote}>{t('wc.profile.bank.codeNote')}</p>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog
      open
      width={520}
      icon={<Landmark size={20} />}
      title={t('wc.profile.bank.dialogTitle')}
      description={phone ? t('wc.profile.bank.step1Phone') : t('wc.profile.bank.step1', { name: profile.name })}
      locked={busy}
      onClose={() => {
        uploads.reset();
        onClose();
      }}
      testId="profile-bank-dialog"
      footer={
        <>
          <DialogCancel
            onClick={() => {
              uploads.reset();
              onClose();
            }}
            disabled={busy}
          >
            {t('wc.profile.cancel')}
          </DialogCancel>
          <DialogPrimary shortcut={false} saving={request.isPending} savingLabel={t('wc.profile.req.sending')} onClick={next}>
            {t('wc.profile.bank.next')}
          </DialogPrimary>
        </>
      }
    >
      <div className={styles.dialogBody}>
        {phone ? null : (
          <Summary
            items={[{
              label: t('wc.profile.bank.current'),
              value: t('wc.profile.bank.currentValue', { bank: profile.bankName ?? '—', mfo: profile.bankMfo ?? '—', account: maskAccount(profile.bankAccount) }),
            }]}
          />
        )}
        <TextField id="profile-bank-name" label={t('wc.profile.bank.bank')} required value={form.bankName} error={fieldError('bankName')} autoFocus disabled={busy} onChange={(value) => patch('bankName', value)} />
        <div className={styles.bankGrid}>
          <TextField
            id="profile-bank-mfo"
            label={t('wc.profile.bank.mfo')}
            required
            inputMode="numeric"
            maxLength={5}
            value={form.bankMfo}
            error={fieldError('bankMfo')}
            disabled={busy}
            onChange={(value) => patch('bankMfo', value.replace(/\D/g, '').slice(0, 5))}
          />
          <TextField
            id="profile-bank-account"
            label={t('wc.profile.bank.newAccount')}
            required
            inputMode="numeric"
            maxLength={24}
            value={groupAccount(form.bankAccount).replace('—', '')}
            error={fieldError('bankAccount')}
            disabled={busy}
            onChange={(value) => patch('bankAccount', value.replace(/\D/g, '').slice(0, 20))}
          />
        </div>
        <DocumentField
          id="profile-bank-letter"
          label={t('wc.profile.bank.letter')}
          required
          uploads={uploads}
          error={uploadedDocumentId(uploads.items) ? null : letterError}
          disabled={busy}
        />
        {phone ? null : <p className={styles.dialogNote}>{t('wc.profile.bank.dialogNote')}<Approver /></p>}
      </div>
    </Dialog>
  );
}
