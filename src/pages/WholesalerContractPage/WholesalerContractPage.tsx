import { App, Button } from 'antd';
import { CircleCheck, Clock4, LogOut, PenLine } from 'lucide-react';
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAppSelector } from '../../app/store/hooks';
import { useSmsLogin } from '../../features/auth/api/loginMethods';
import { useLogoutMutation } from '../../features/auth/api/useLogoutMutation';
import { selectAuthUser } from '../../features/auth/model/authSlice';
import { downloadLegalDocumentPdf, type LegalDocument } from '../../features/sellerAuth/api/sellerAuthApi';
import { useLegalDocumentQuery } from '../../features/sellerAuth/api/useLegalDocumentQuery';
import { pendingLoading } from '../../features/sellerAuth/lib/fieldRules';
import { LegalDocumentModal } from '../../features/sellerAuth/ui/LegalDocumentModal';
import { useContractLinkMutation, useSignContractMutation } from '../../features/wholesalerCabinet/api/cabinetQueries';
import { GATE_PATHS, rememberPaperAccepted } from '../../features/wholesalerCabinet/lib/cabinetGate';
import { contractVersionLabel, isContractPublished } from '../../features/wholesalerCabinet/lib/contractDocument';
import { PASSWORD_SIGN_STEPS, SIGN_STEPS } from '../../features/wholesalerCabinet/lib/gateSteps';
import { httpStatus } from '../../features/wholesalerCabinet/lib/httpStatus';
import { useCabinetGate } from '../../features/wholesalerCabinet/lib/useCabinetGate';
import { needsNewContract } from '../../features/wholesalerCabinet/model/profileModel';
import type { WholesalerProfile } from '../../features/wholesalerCabinet/model/cabinetTypes';
import { GateFallback } from '../../features/wholesalerCabinet/ui/CabinetGate';
import { ContractBlock, ContractChecks } from '../../features/wholesalerCabinet/ui/gate/ContractBlock';
import { GateShell } from '../../features/wholesalerCabinet/ui/gate/GateShell';
import { GateSteps } from '../../features/wholesalerCabinet/ui/gate/GateSteps';
import styles from '../../features/wholesalerCabinet/ui/gate/gate.module.css';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { formatUzPhone } from '../../shared/lib/phone';
import { tashkentDateTime, tashkentDay } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { AuthNotice } from '../../shared/ui/AuthLayout/AuthNotice';
import formStyles from '../../shared/ui/AuthLayout/authForm.module.css';
import { Dialog, DialogCancel, DialogPrimary } from '../../shared/ui/Dialog/Dialog';

/**
 * Shartnomani imzolash (optovik-imzo; OPT-1, TZ 8): admin kiritgan optovik (shartnoma qog'ozda, `contractVersion` null)
 * kabinetga birinchi kirganda komissiya shartnomasini elektron imzolaydi — taklif `POST /wholesaler/contract/accept`.
 * Matn e'lon qilinmagan yoki backendda yo'l yo'q (404) — qog'oz shartnoma amal qiladi, kabinetga o'tiladi.
 */
export default function WholesalerContractPage() {
  const { gate, profile } = useCabinetGate();
  // Profil «Yangi tahrir» (optovik-profil): ochiq kabinetda ham e'lon qilingan yangi tahrirni qayta imzolash mumkin.
  const published = useLegalDocumentQuery('wholesaler-contract');
  // Imzolangach profil keshi «open» bo'ladi — sahifa «Shartnoma imzolandi» ni ko'rsatib qoladi.
  const [signed, setSigned] = useState<WholesalerProfile | null>(null);
  if (signed) return <SignedView profile={signed} />;
  if (!gate) return <GateFallback note="sign" error={profile.isError ? profile.error : null} onRetry={() => void profile.refetch()} />;
  if (gate.kind === 'open') {
    if (gate.profile.contractVersion && published.isPending) return <GateFallback note="sign" error={null} onRetry={() => void published.refetch()} />;
    if (!needsNewContract(gate.profile, published.data)) return <Navigate to="/wholesaler" replace />;
    return <SignView profile={gate.profile} onSigned={setSigned} />;
  }
  if (gate.kind !== 'sign') return <Navigate to={GATE_PATHS[gate.kind]} replace />;
  return <SignView profile={gate.profile} onSigned={setSigned} />;
}

function SignView({ profile, onSigned }: { profile: WholesalerProfile; onSigned: (profile: WholesalerProfile) => void }) {
  const { t } = useTranslation();
  // SMS o'chiq rejimda optovik parol bilan kirgan — birinchi qadam «SMS kod» emas (FE-107).
  const steps = useSmsLogin() ? SIGN_STEPS : PASSWORD_SIGN_STEPS;
  const navigate = useNavigate();
  const user = useAppSelector(selectAuthUser);
  const logout = useLogoutMutation();
  const contract = useLegalDocumentQuery('wholesaler-contract');
  const consent = useLegalDocumentQuery('personal-data-consent');
  const sign = useSignContractMutation();
  const [accepted, setAccepted] = useState({ contract: false, consent: false });
  const [confirming, setConfirming] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [paper, setPaper] = useState(false);
  const [open, setOpen] = useState<LegalDocument['type'] | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [confirmAt, setConfirmAt] = useState(() => Date.now());

  const unpublished = paper || httpStatus(contract.error) === 404 || (contract.data !== undefined && !isContractPublished(contract.data));
  const ready = accepted.contract && accepted.consent && contract.data && consent.data && !unpublished;
  const version = contractVersionLabel(contract.data, t('wc.gate.versionTbd'));
  const principal = { name: profile.name, tin: profile.tin ?? '' };
  const phone = profile.cabinet?.phone ?? user?.phone ?? profile.phone ?? '';

  const toCabinet = () => {
    rememberPaperAccepted(profile.id);
    void navigate('/wholesaler', { replace: true });
  };

  const submit = () => {
    if (!ready) return;
    setConfirming(false);
    setFailed(false);
    sign.mutate(
      { contractVersion: contract.data.version, consentVersion: consent.data.version },
      {
        onSuccess: onSigned,
        onError: (error) => {
          // Backendda imzo yo'li hali yo'q (taklif §3) — qog'oz shartnoma bilan davom etiladi.
          if (httpStatus(error) === 404) setPaper(true);
          else setFailed(true);
        },
      },
    );
  };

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
    <GateShell note="sign" name={profile.name} onLogout={() => setLeaving(true)}>
      <div className={styles.column}>
        <GateSteps steps={steps} current={2} />
        <form
          className={formStyles.form}
          aria-labelledby="wc-sign-title"
          onSubmit={(event) => {
            event.preventDefault();
            if (!ready) return;
            setConfirmAt(Date.now());
            setConfirming(true);
          }}
        >
          <div className={formStyles.lead}>
            <h1 id="wc-sign-title" className={formStyles.title}>{t('wc.sign.heading')}</h1>
            <p>{t('wc.sign.lead', { name: profile.name })}</p>
          </div>

          {unpublished ? (
            <>
              <AuthNotice
                tone="warning"
                icon={<Clock4 aria-hidden />}
                title={t('wc.contract.unpublishedTitle')}
                text={profile.contractDate ? t('wc.sign.paperText', { date: tashkentDay(profile.contractDate) }) : t('wc.sign.paperTextNoDate')}
              />
              <Button type="primary" block className={formStyles.submit} onClick={toCabinet}>{t('wc.sign.toCabinet')}</Button>
            </>
          ) : contract.isError || consent.isError ? (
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
          ) : (
            <>
              <div className={styles.facts}>
                <p className={styles.factsTitle}>{t('wc.sign.who')}</p>
                <dl>
                  <div>
                    <dt>{t('wc.sign.principal')}</dt>
                    <dd>{t('wc.sign.principalValue', principal)}</dd>
                  </div>
                  {profile.bankName ? (
                    <div>
                      <dt>{t('wc.sign.bank')}</dt>
                      <dd>{t('wc.sign.bankValue', { bank: profile.bankName, last4: (profile.bankAccount ?? '').slice(-4) })}</dd>
                    </div>
                  ) : null}
                  {phone ? (
                    <div>
                      <dt>{t('wc.sign.phone')}</dt>
                      <dd>{t('wc.sign.phoneValue', { phone: formatUzPhone(phone) })}</dd>
                    </div>
                  ) : null}
                </dl>
                <p className={styles.factsNote}>{t('wc.sign.wrongRequisites', { contact: t('wc.gate.contact') })}</p>
              </div>
              <ContractBlock document={contract.data} principal={principal} onOpenFullText={() => setOpen('wholesaler-contract')} />
              <ContractChecks
                value={accepted}
                disabled={!contract.data || !consent.data || sign.isPending}
                onChange={setAccepted}
                onOpenConsent={() => setOpen('personal-data-consent')}
              />
              <p className={styles.signMethod}>{t('wc.gate.signMethod')}</p>
              {failed ? <AuthNotice tone="danger" title={t('wc.sign.failedTitle')} text={t('wc.sign.failedText')} /> : null}
              <div className={formStyles.actions}>
                <Button type="primary" htmlType="submit" block className={formStyles.submit} disabled={!ready} loading={pendingLoading(sign.isPending)}>
                  {sign.isPending ? t('wc.sign.signing') : failed ? t('wc.reg.retry') : t('wc.sign.submit')}
                </Button>
                <p className={formStyles.caption}>{ready || sign.isPending || failed ? t('wc.sign.note') : t('wc.contract.needBoth')}</p>
                <p className={formStyles.caption}>
                  <button type="button" className={formStyles.linkButton} onClick={() => setLeaving(true)}>{t('wc.sign.exit')}</button>
                </p>
              </div>
            </>
          )}
        </form>
      </div>

      <Dialog
        open={confirming}
        title={t('wc.sign.confirmTitle')}
        description={t('wc.gate.signMethod')}
        icon={<PenLine size={20} />}
        onClose={() => setConfirming(false)}
        footer={
          <>
            <DialogCancel onClick={() => setConfirming(false)}>{t('wc.reg.back')}</DialogCancel>
            <DialogPrimary shortcut={false} onClick={submit}>{t('wc.sign.confirm')}</DialogPrimary>
          </>
        }
      >
        <div className={styles.facts}>
          <dl>
            <div>
              <dt>{t('wc.sign.principal')}</dt>
              <dd>{t('wc.sign.principalValue', principal)}</dd>
            </div>
            <div>
              <dt>{t('wc.closed.contract')}</dt>
              <dd>{t('wc.sign.confirmSub', { version })}</dd>
            </div>
            <div>
              <dt>{t('wc.sign.confirmTime')}</dt>
              <dd>{tashkentDateTime(confirmAt)}</dd>
            </div>
          </dl>
        </div>
        <p className={styles.dialogText}>{t('wc.sign.confirmText')}</p>
      </Dialog>

      <Dialog
        open={leaving}
        title={t('wc.sign.leaveTitle')}
        description={t('wc.sign.leaveSub', { name: profile.name })}
        icon={<LogOut size={20} />}
        tone="warning"
        onClose={() => setLeaving(false)}
        footer={
          <>
            <DialogCancel onClick={() => setLeaving(false)}>{t('wc.sign.backToSign')}</DialogCancel>
            <DialogPrimary shortcut={false} onClick={() => logout.mutate()}>{t('wc.gate.logout')}</DialogPrimary>
          </>
        }
      >
        <p className={styles.dialogText}>{t('wc.sign.leaveText')}</p>
      </Dialog>

      <LegalDocumentModal
        document={open === 'wholesaler-contract' ? contract.data ?? null : open === 'personal-data-consent' ? consent.data ?? null : null}
        onClose={() => setOpen(null)}
        onAccept={
          open === 'personal-data-consent'
            ? () => {
                setAccepted((current) => ({ ...current, consent: true }));
                setOpen(null);
              }
            : undefined
        }
        onDownload={() => void download()}
        downloading={downloading}
      />
    </GateShell>
  );
}

/** «Shartnoma imzolandi · kabinet ochildi» — Kabinetga o'tish va imzolangan PDF (10 daqiqalik havola). */
function SignedView({ profile }: { profile: WholesalerProfile }) {
  const { t } = useTranslation();
  const steps = useSmsLogin() ? SIGN_STEPS : PASSWORD_SIGN_STEPS;
  const navigate = useNavigate();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const link = useContractLinkMutation();
  // Javobda imzo vaqti bo'lmasa — sahifa ochilgan lahza (render davomida o'zgarmaydi).
  const [openedAt] = useState(() => Date.now());
  const openPdf = () =>
    link.mutate(undefined, {
      onSuccess: ({ url }) => window.open(url, '_blank', 'noopener'),
      onError: (error) => notification.error({ title: t('wc.contract.pdfFailed'), description: getApiErrorMessage(error), placement: phone ? 'top' : 'bottomRight' }),
    });
  return (
    <GateShell note="sign" name={profile.name}>
      <div className={styles.column}>
        <GateSteps steps={steps} current={steps.length + 1} />
        <div className={formStyles.form}>
          <div className={styles.doneRow}>
            <span className={styles.doneIcon} aria-hidden><CircleCheck size={24} /></span>
            <div className={styles.heading}>
              <h1>{t('wc.sign.doneTitle')}</h1>
              <p className={styles.tabular}>{t('wc.sign.doneSub', { time: tashkentDateTime(profile.contractAcceptedAt ?? openedAt) })}</p>
            </div>
          </div>
          <div className={styles.facts}>
            <dl>
              <div>
                <dt>{t('wc.sign.principal')}</dt>
                <dd>{t('wc.sign.principalValue', { name: profile.name, tin: profile.tin ?? '' })}</dd>
              </div>
              <div>
                <dt>{t('wc.sign.version')}</dt>
                <dd>{profile.contractVersion ?? t('wc.gate.versionTbd')}</dd>
              </div>
              <div>
                <dt>{t('wc.sign.saved')}</dt>
                <dd>{t('wc.sign.savedValue')}</dd>
              </div>
            </dl>
          </div>
          <div className={formStyles.actions}>
            <Button type="primary" block className={formStyles.submit} onClick={() => void navigate('/wholesaler', { replace: true })}>{t('wc.sign.toCabinet')}</Button>
            <Button block className={formStyles.secondary} loading={link.isPending} onClick={openPdf}>{t('wc.sign.pdf')}</Button>
            <p className={formStyles.caption}>{t('wc.sign.pdfNote')}</p>
          </div>
        </div>
      </div>
    </GateShell>
  );
}
