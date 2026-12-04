import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useLogoutMutation } from '../../features/auth/api/useLogoutMutation';
import { useCompleteProfileMutation } from '../../features/wholesalerCabinet/api/cabinetQueries';
import { GATE_PATHS } from '../../features/wholesalerCabinet/lib/cabinetGate';
import { REGISTER_STEPS } from '../../features/wholesalerCabinet/lib/gateSteps';
import { errorCodeOf, httpStatus } from '../../features/wholesalerCabinet/lib/httpStatus';
import { useCabinetGate } from '../../features/wholesalerCabinet/lib/useCabinetGate';
import {
  clearRegisterDraft,
  companyFromProfile,
  companyPayload,
  EMPTY_COMPANY,
  readRegisterDraft,
  saveRegisterDraft,
  type CompanyValues,
} from '../../features/wholesalerCabinet/lib/registerDraft';
import { GateFallback } from '../../features/wholesalerCabinet/ui/CabinetGate';
import { CompanyStep } from '../../features/wholesalerCabinet/ui/gate/CompanyStep';
import { ContractStep, type ContractFailure } from '../../features/wholesalerCabinet/ui/gate/ContractStep';
import { DocsStep } from '../../features/wholesalerCabinet/ui/gate/DocsStep';
import { GateShell } from '../../features/wholesalerCabinet/ui/gate/GateShell';
import { GateSteps } from '../../features/wholesalerCabinet/ui/gate/GateSteps';
import gateStyles from '../../features/wholesalerCabinet/ui/gate/gate.module.css';
import { getApiErrorMessage, isConnectionError, isTimeoutError } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { LeaveDialog, TinTakenDialog } from './components/RegisterDialogs';

type Step = 2 | 3 | 4;

/**
 * Kabinetda ro'yxatni yakunlash (optovik-royxat 2–4-qadam, `POST /wholesaler/profile`): SMS bilan kirgan, yozuvi yo'q
 * optovik (ro'yxatda STIR band bo'lgan) yoki rad etilgan ariza — «Arizani tuzatish» (to'ldirilgan holda).
 */
export default function WholesalerRegisterPage() {
  const { gate, profile } = useCabinetGate();
  // Yuborilgach profil keshi PENDING bo'ladi — sahifa 4-qadamda qoladi (darvoza yo'naltirmaydi).
  const [sent, setSent] = useState<{ name: string; tin: string } | null>(null);
  if (sent) return <RegisterFlow key="sent" sent={sent} />;
  if (!gate) return <GateFallback error={profile.isError ? profile.error : null} onRetry={() => void profile.refetch()} />;
  if (gate.kind === 'open') return <Navigate to="/wholesaler" replace />;
  if (gate.kind !== 'register' && gate.kind !== 'rejected') return <Navigate to={GATE_PATHS[gate.kind]} replace />;
  return <RegisterFlow key={gate.kind} initial={gate.kind === 'rejected' ? companyFromProfile(gate.profile) : null} onSent={setSent} />;
}

function RegisterFlow({ initial = null, sent = null, onSent }: { initial?: CompanyValues | null; sent?: { name: string; tin: string } | null; onSent?: (sent: { name: string; tin: string }) => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const logout = useLogoutMutation();
  const complete = useCompleteProfileMutation();
  const resubmit = initial !== null;
  const [draft] = useState(readRegisterDraft);
  const [step, setStep] = useState<Step>(sent ? 4 : 2);
  const [company, setCompany] = useState<CompanyValues>(initial ?? draft?.company ?? EMPTY_COMPANY);
  const [restoredAt, setRestoredAt] = useState<number | null>(initial ? null : draft?.savedAt ?? null);
  const [savedAt, setSavedAt] = useState<number | null>(initial ? null : draft?.savedAt ?? null);
  // Ro'yxatda STIR band bo'lgan (`profileCompleted: false`) — maydon ostida xato bilan ochiladi.
  const [tinError, setTinError] = useState<string | null>((location.state as { tinTaken?: boolean } | null)?.tinTaken ? t('wc.reg.tinTakenTextNoAccount') : null);
  const [failure, setFailure] = useState<ContractFailure | null>(null);
  const [tinTaken, setTinTaken] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [formKey, setFormKey] = useState(0);

  const remember = (values: CompanyValues) => {
    if (!resubmit) setSavedAt(saveRegisterDraft({ phone: draft?.phone ?? null, company: values }));
  };

  const submit = (versions: { contractVersion: string; consentVersion: string }) => {
    setFailure(null);
    complete.mutate(
      { ...companyPayload(company), ...versions },
      {
        onSuccess: (profile) => {
          clearRegisterDraft();
          if (resubmit) {
            void navigate('/wholesaler/status', { replace: true });
            return;
          }
          onSent?.({ name: profile.name, tin: profile.tin ?? company.tin });
        },
        onError: (error) => {
          if (httpStatus(error) === 409 && errorCodeOf(error) !== 'OFFER_NOT_ACCEPTED') setTinTaken(true);
          else if (httpStatus(error) === 409) setFailure({ kind: 'unpublished' });
          else if (isConnectionError(error) || isTimeoutError(error) || (httpStatus(error) ?? 0) >= 500) setFailure({ kind: 'network' });
          else setFailure({ kind: 'message', text: getApiErrorMessage(error) });
        },
      },
    );
  };

  return (
    <GateShell note="apply" name={company.name.trim() || undefined}>
      <div className={gateStyles.column}>
        <GateSteps steps={REGISTER_STEPS} current={step} />
        {step === 2 ? (
          <CompanyStep
            key={formKey}
            initial={company}
            phone={null}
            restoredAt={restoredAt}
            savedAt={savedAt}
            tinError={tinError}
            onRestart={() => {
              setCompany(EMPTY_COMPANY);
              setRestoredAt(null);
              remember(EMPTY_COMPANY);
              setFormKey((key) => key + 1);
            }}
            onChange={(values) => {
              if (values.tin !== company.tin) setTinError(null);
              setCompany(values);
              remember(values);
            }}
            onBack={() => (resubmit ? void navigate('/wholesaler/status') : setLeaving(true))}
            onSubmit={(values) => {
              setCompany(values);
              remember(values);
              setRestoredAt(null);
              setStep(3);
            }}
          />
        ) : step === 3 ? (
          <ContractStep
            principal={{ name: company.name.trim(), tin: company.tin }}
            submitting={complete.isPending}
            failure={failure}
            resubmit={resubmit}
            onBack={() => {
              setFailure(null);
              setStep(2);
            }}
            onSubmit={submit}
          />
        ) : (
          <DocsStep sent={sent} onDone={() => void navigate('/wholesaler/status', { replace: true })} />
        )}
      </div>

      <LeaveDialog
        open={leaving}
        onStay={() => setLeaving(false)}
        onLeave={() => {
          setLeaving(false);
          logout.mutate();
        }}
      />
      <TinTakenDialog
        open={tinTaken}
        tin={company.tin}
        name={company.name.trim()}
        accountOpened={false}
        onClose={() => setTinTaken(false)}
        onFix={() => {
          setTinTaken(false);
          setTinError(t('wc.reg.tinTakenTextNoAccount'));
          setFormKey((key) => key + 1);
          setStep(2);
        }}
        onContact={() => setTinTaken(false)}
      />
    </GateShell>
  );
}
