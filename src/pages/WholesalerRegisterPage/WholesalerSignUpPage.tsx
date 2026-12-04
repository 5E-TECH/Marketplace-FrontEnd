import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAppSelector } from '../../app/store/hooks';
import { getRoleHome } from '../../app/router/routeAccess';
import { openSession } from '../../features/auth/api/authApi';
import { useSignInMutation } from '../../features/auth/api/useLoginMutation';
import { selectAuthUser, selectIsAuthenticated } from '../../features/auth/model/authSlice';
import { isRegistrationExpired } from '../../features/sellerAuth/api/sellerAuthApi';
import { registerWholesaler, type WholesalerRegistration } from '../../features/wholesalerCabinet/api/cabinetApi';
import { cabinetKeys } from '../../features/wholesalerCabinet/api/cabinetQueries';
import { REGISTER_STEPS } from '../../features/wholesalerCabinet/lib/gateSteps';
import { errorCodeOf, httpStatus } from '../../features/wholesalerCabinet/lib/httpStatus';
import { clearRegisterDraft, companyPayload, EMPTY_COMPANY, readRegisterDraft, saveRegisterDraft, type CompanyValues } from '../../features/wholesalerCabinet/lib/registerDraft';
import { CompanyStep } from '../../features/wholesalerCabinet/ui/gate/CompanyStep';
import { ContractStep, type ContractFailure } from '../../features/wholesalerCabinet/ui/gate/ContractStep';
import { DocsStep } from '../../features/wholesalerCabinet/ui/gate/DocsStep';
import { GateShell } from '../../features/wholesalerCabinet/ui/gate/GateShell';
import { GateSteps } from '../../features/wholesalerCabinet/ui/gate/GateSteps';
import gateStyles from '../../features/wholesalerCabinet/ui/gate/gate.module.css';
import { getApiErrorMessage, isConnectionError, isTimeoutError } from '../../shared/api/apiError';
import { LeaveDialog, TinTakenDialog } from './components/RegisterDialogs';
import { PhoneStep } from './components/PhoneStep';

type Step = 1 | 2 | 3 | 4;

/**
 * Optovik ro'yxati (optovik-royxat; OPT-1, BE-30): telefon va SMS kod → kompaniya va bank → komissiya shartnomasi →
 * hujjatlar. «Arizani yuborish» foydalanuvchi va PENDING yozuvini ochadi, sessiya boshlanadi; keyin ixtiyoriy
 * hujjatlar va kabinet holati («Arizangiz tekshirilmoqda»). Qoralama shu qurilmada (taklif).
 */
export default function WholesalerSignUpPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAppSelector(selectAuthUser);
  const authenticated = useAppSelector(selectIsAuthenticated);
  // Kirgan foydalanuvchi bu sahifaga kelsa — o'z bosh sahifasi (optovik — darvoza o'zi tanlaydi).
  const [startedSignedIn] = useState(authenticated);
  const [draft] = useState(readRegisterDraft);
  const [step, setStep] = useState<Step>(1);
  const [registration, setRegistration] = useState<{ token: string; phone: string } | null>(null);
  const [company, setCompany] = useState<CompanyValues>(draft?.company ?? EMPTY_COMPANY);
  const [restoredAt, setRestoredAt] = useState<number | null>(draft?.savedAt ?? null);
  const [savedAt, setSavedAt] = useState<number | null>(draft?.savedAt ?? null);
  const [phone, setPhone] = useState<string | null>(draft?.phone ?? null);
  const [failure, setFailure] = useState<ContractFailure | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [tinTaken, setTinTaken] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const outcome = useRef<WholesalerRegistration | null>(null);

  const register = useSignInMutation(async (input: { contractVersion: string; consentVersion: string }) => {
    if (!registration) throw new Error('registration token');
    const result = await registerWholesaler({ ...companyPayload(company), registrationToken: registration.token, ...input });
    outcome.current = result;
    return openSession(result);
  });

  // Sahifa ProtectedRoute dan tashqarida — qayta yuklanganda profil (`/auth/me`) bu yerda so'ralmaydi: `/` uni yuklab,
  // rol bosh sahifasiga o'tkazadi (PublicOnlyRoute kabi).
  if (startedSignedIn) return <Navigate to={user ? getRoleHome(user.role) : '/'} replace />;

  const remember = (values: CompanyValues, nextPhone = phone) => setSavedAt(saveRegisterDraft({ phone: nextPhone, company: values }));

  const submit = (versions: { contractVersion: string; consentVersion: string }) => {
    setFailure(null);
    register.mutate(versions, {
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: cabinetKeys.all });
        if (outcome.current && !outcome.current.profileCompleted) {
          // Hisob ochildi, optovik yozuvi yo'q (STIR band) — tuzatish kabinetda (POST /wholesaler/profile).
          setTinTaken(true);
          return;
        }
        clearRegisterDraft();
        setStep(4);
      },
      onError: (error) => {
        if (isRegistrationExpired(error)) setFailure({ kind: 'expired' });
        else if (httpStatus(error) === 409 && errorCodeOf(error) === 'OFFER_NOT_ACCEPTED') setFailure({ kind: 'unpublished' });
        else if (isConnectionError(error) || isTimeoutError(error) || (httpStatus(error) ?? 0) >= 500) setFailure({ kind: 'network' });
        else setFailure({ kind: 'message', text: getApiErrorMessage(error) });
      },
    });
  };

  return (
    <GateShell note="apply">
      <div className={gateStyles.column}>
        <GateSteps steps={REGISTER_STEPS} current={step} />
        {step === 1 ? (
          <PhoneStep
            initialPhone={phone}
            onVerified={(next) => {
              setRegistration(next);
              setPhone(next.phone);
              setFailure(null);
              remember(company, next.phone);
              setStep(failure?.kind === 'expired' ? 3 : 2);
            }}
          />
        ) : step === 2 ? (
          <CompanyStep
            key={formKey}
            initial={company}
            phone={registration?.phone ?? null}
            restoredAt={restoredAt}
            savedAt={savedAt}
            onRestart={() => {
              setCompany(EMPTY_COMPANY);
              setRestoredAt(null);
              remember(EMPTY_COMPANY);
              setFormKey((key) => key + 1);
            }}
            onChange={(values) => {
              setCompany(values);
              remember(values);
            }}
            onBack={() => setLeaving(true)}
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
            submitting={register.isPending}
            failure={failure}
            onBack={() => {
              setFailure(null);
              setStep(2);
            }}
            onSubmit={submit}
            onRequestCode={() => {
              setRegistration(null);
              setStep(1);
            }}
          />
        ) : (
          <DocsStep sent={{ name: company.name.trim(), tin: company.tin }} onDone={() => void navigate('/wholesaler', { replace: true })} />
        )}
      </div>

      <LeaveDialog
        open={leaving}
        onStay={() => setLeaving(false)}
        onLeave={() => {
          setLeaving(false);
          void navigate('/login');
        }}
      />
      <TinTakenDialog
        open={tinTaken}
        tin={company.tin}
        name={company.name.trim()}
        accountOpened
        onFix={() => void navigate('/wholesaler/register', { replace: true, state: { tinTaken: true } })}
        onContact={() => void navigate('/wholesaler', { replace: true })}
      />
    </GateShell>
  );
}
