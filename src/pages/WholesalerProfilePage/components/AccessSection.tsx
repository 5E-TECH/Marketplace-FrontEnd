import { KeyRound, Smartphone } from 'lucide-react';
import { useState } from 'react';
import { useAppSelector } from '../../../app/store/hooks';
import { useSmsLogin } from '../../../features/auth/api/loginMethods';
import { useLogoutMutation } from '../../../features/auth/api/useLogoutMutation';
import { selectAuthUser } from '../../../features/auth/model/authSlice';
import { ChangePasswordDialog } from '../../../features/auth/ui/ChangePasswordDialog/ChangePasswordDialog';
import { httpStatus } from '../../../features/wholesalerCabinet/lib/httpStatus';
import { useConfirmPhoneChangeMutation, usePhoneChangeMutation } from '../../../features/wholesalerCabinet/api/profileQueries';
import type { WholesalerProfile } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import { checkNewPhone, isSmsCode, type PhoneProblem } from '../../../features/wholesalerCabinet/model/profileModel';
import type { CodeChallenge } from '../../../features/wholesalerCabinet/model/profileTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatLocalPhone, formatUzPhone, getUzLocalPhone, isUzMobileNumber } from '../../../shared/lib/phone';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { PHONE_QUERY, useNotify } from '../model/profileFormat';
import styles from '../WholesalerProfilePage.module.css';
import { CodeStep, type CodeError } from './CodeStep';
import { FieldError, Row, Section, Summary } from './ProfileUi';

/** Kirish raqami: kabinet taklifidagi raqam, bo'lmasa sessiya foydalanuvchisi, keyin rekvizit telefoni (imzo sahifasi bilan bir xil). */
function useLoginPhone(profile: WholesalerProfile): string {
  const user = useAppSelector(selectAuthUser);
  return profile.cabinet?.phone ?? user?.phone ?? profile.phone ?? '';
}

/**
 * «Kabinetga kirish» (optovik-profil): SMS kod bilan, parolsiz — telefon va «Raqamni almashtirish» (holatlar 5),
 * kabinet ochilgan vaqt va admin taklifi. SMS kod o'chiq rejimda (FE-107) kirish telefon va parol bilan — «Parol» qatori
 * va «Parolni almashtirish», hozirgi parol bilan (backend #238).
 */
export function AccessSection({ profile }: { profile: WholesalerProfile }) {
  const { t } = useTranslation();
  const phone = useLoginPhone(profile);
  const smsLogin = useSmsLogin();
  const [open, setOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const cabinet = profile.cabinet;
  const since = cabinet?.openedAt ?? profile.contractAcceptedAt ?? profile.createdAt;

  return (
    <Section id="profile-access" order="access" testId="profile-access" title={t('wc.profile.access.title')} sub={t(smsLogin ? 'wc.profile.access.sub' : 'pwl.pc.accessSub')}>
      <dl className={styles.rows}>
        <Row
          label={t('wc.profile.access.phone')}
          value={phone ? formatUzPhone(phone) : '—'}
          sub={t(smsLogin ? 'wc.profile.access.phoneSub' : 'pwl.pc.accessPhoneSub')}
          action={
            <button type="button" className={styles.small} onClick={() => setOpen(true)}>
              {t('wc.profile.access.change')}
            </button>
          }
        />
        {smsLogin ? null : (
          <Row
            label={t('pwl.pc.row')}
            value={<span aria-hidden>••••••••</span>}
            sub={t('pwl.pc.rowHint')}
            action={
              <button type="button" className={styles.small} onClick={() => setPasswordOpen(true)}>
                <KeyRound size={16} aria-hidden />
                {t('pwl.pc.action')}
              </button>
            }
          />
        )}
        <Row
          label={t('wc.profile.access.cabinet')}
          value={t('wc.profile.access.cabinetValue', { time: tashkentDateTime(since) })}
          // `invitedAt` — o'zi ro'yxatdan o'tgan optovikda null (kabinet bor, taklif yo'q).
          sub={cabinet?.invitedAt ? t('wc.profile.access.invited', { time: tashkentDateTime(cabinet.invitedAt) }) : t('wc.profile.access.selfRegistered', { time: tashkentDateTime(profile.createdAt) })}
        />
      </dl>
      {open ? <PhoneChangeDialog name={profile.name} current={phone} onClose={() => setOpen(false)} /> : null}
      {passwordOpen ? <ChangePasswordDialog onClose={() => setPasswordOpen(false)} /> : null}
    </Section>
  );
}

const PHONE_ERRORS: Record<PhoneProblem, 'wc.profile.phone.incomplete' | 'wc.profile.phone.operator' | 'wc.profile.phone.same'> = {
  incomplete: 'wc.profile.phone.incomplete',
  operator: 'wc.profile.phone.operator',
  same: 'wc.profile.phone.same',
};

/**
 * «Kirish raqamini almashtirish» (holatlar 5, 480): yangi raqamga SMS kod (5 daqiqa), tasdiqlangach eski raqam bilan
 * kirib bo'lmaydi va hamma sessiyalar yopiladi — shu qurilmadan ham chiqiladi (taklif).
 */
function PhoneChangeDialog({ name, current, onClose }: { name: string; current: string; onClose: () => void }) {
  const { t } = useTranslation();
  const notify = useNotify();
  const phone = useMediaQuery(PHONE_QUERY);
  const request = usePhoneChangeMutation();
  const confirm = useConfirmPhoneChangeMutation();
  const logout = useLogoutMutation();
  const [local, setLocal] = useState('');
  const [problem, setProblem] = useState<PhoneProblem | null>(null);
  const [challenge, setChallenge] = useState<CodeChallenge | null>(null);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<CodeError>(null);
  const busy = request.isPending || confirm.isPending || logout.isPending;

  const send = (resend = false) => {
    const found = checkNewPhone(local, current, isUzMobileNumber);
    setProblem(found);
    if (found) return;
    request.mutate(
      { phone: `+998${local}` },
      {
        onSuccess: (next) => {
          setChallenge(next);
          setCode('');
          setCodeError(null);
          if (resend) notify.success(t('wc.profile.code.resent'));
        },
        onError: (error) => notify.failure(error),
      },
    );
  };

  const submit = (active: CodeChallenge) => {
    if (!isSmsCode(code)) {
      setCodeError('invalid');
      return;
    }
    confirm.mutate(
      { requestId: active.requestId, code },
      {
        onSuccess: ({ phone: next }) => {
          notify.success(t('wc.profile.phone.done'), t('wc.profile.phone.doneText', { phone: formatUzPhone(next) }));
          logout.mutate();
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

  if (challenge) {
    return (
      <Dialog
        open
        icon={<Smartphone size={20} />}
        title={t('wc.profile.phone.step2Title')}
        description={phone ? undefined : t('wc.profile.phone.step2', { name })}
        locked={busy}
        onClose={onClose}
        testId="profile-phone-code"
        footer={
          <>
            <DialogCancel onClick={() => setChallenge(null)} disabled={busy}>{t('wc.profile.back')}</DialogCancel>
            <DialogPrimary shortcut={false} saving={confirm.isPending || logout.isPending} savingLabel={t('wc.profile.req.sending')} onClick={() => submit(challenge)}>
              {t('wc.profile.phone.confirm')}
            </DialogPrimary>
          </>
        }
      >
        <div className={styles.dialogBody}>
          <CodeStep
            id="profile-phone-code-input"
            challenge={challenge}
            code={code}
            error={codeError}
            resending={request.isPending}
            disabled={confirm.isPending}
            onCode={(value) => {
              setCode(value);
              if (codeError !== 'expired') setCodeError(null);
            }}
            onResend={() => send(true)}
          />
          <p className={styles.dialogNote}>{t('wc.profile.phone.warn')}</p>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog
      open
      icon={<Smartphone size={20} />}
      title={t('wc.profile.phone.title')}
      description={phone ? undefined : t('wc.profile.phone.sub', { name })}
      locked={busy}
      onClose={onClose}
      testId="profile-phone-dialog"
      footer={
        <>
          <DialogCancel onClick={onClose} disabled={busy}>{t('wc.profile.cancel')}</DialogCancel>
          <DialogPrimary shortcut={false} saving={request.isPending} savingLabel={t('wc.profile.req.sending')} onClick={() => send()}>
            {t('wc.profile.phone.getCode')}
          </DialogPrimary>
        </>
      }
    >
      <div className={styles.dialogBody}>
        <Summary items={[{ label: t('wc.profile.phone.current'), value: current ? formatUzPhone(current) : '—' }]} />
        <div className={styles.field}>
          <div className={styles.label}>
            <label htmlFor="profile-phone-new">{t('wc.profile.phone.new')}</label>
          </div>
          <div className={styles.phoneInput} data-invalid={problem ? true : undefined}>
            <span aria-hidden>+998</span>
            <input
              id="profile-phone-new"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              // Oyna ochilganda yangi raqam maydoni (komponentlar-E §32).
              autoFocus
              value={formatLocalPhone(local)}
              disabled={request.isPending}
              aria-invalid={problem ? true : undefined}
              aria-describedby={problem ? 'profile-phone-new-hint profile-phone-new-error' : 'profile-phone-new-hint'}
              onChange={(event) => {
                setLocal(getUzLocalPhone(event.target.value));
                setProblem(null);
              }}
            />
          </div>
          <p className={styles.hint} id="profile-phone-new-hint">{t('wc.profile.phone.hint')}</p>
          {problem ? <FieldError id="profile-phone-new-error">{t(PHONE_ERRORS[problem])}</FieldError> : null}
        </div>
        <p className={styles.dialogNote}>{t('wc.profile.phone.warn')}</p>
      </div>
    </Dialog>
  );
}
