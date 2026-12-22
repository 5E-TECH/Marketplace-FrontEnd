import { Button } from 'antd';
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAppSelector } from '../../app/store/hooks';
import { getRoleHome } from '../../app/router/routeAccess';
import { openSession } from '../../features/auth/api/authApi';
import { useSignInMutation } from '../../features/auth/api/useLoginMutation';
import { selectAuthUser, selectIsAuthenticated } from '../../features/auth/model/authSlice';
import { registerOperator } from '../../features/operatorMarket/api/operatorMarketApi';
import { useOperatorContractQuery } from '../../features/operatorMarket/api/operatorMarketQueries';
import { applicationPayload, EMPTY_APPLICATION, OPERATOR_GATE_PATH, type ApplicationValues } from '../../features/operatorMarket/lib/marketRules';
import { ApplicationForm, type ApplicationFieldErrors } from '../../features/operatorMarket/ui/ApplicationForm';
import { OperatorContractBlock, OperatorContractChecks, OperatorContractDialog } from '../../features/operatorMarket/ui/OperatorContract';
import { OperatorGateShell } from '../../features/operatorMarket/ui/OperatorGateShell';
import { isRegistrationExpired } from '../../features/sellerAuth/api/sellerAuthApi';
import { useLegalDocumentQuery } from '../../features/sellerAuth/api/useLegalDocumentQuery';
import { LegalDocumentModal } from '../../features/sellerAuth/ui/LegalDocumentModal';
import type { GateStep } from '../../features/wholesalerCabinet/lib/gateSteps';
import { errorCodeOf, httpStatus } from '../../features/wholesalerCabinet/lib/httpStatus';
import { GateSteps } from '../../features/wholesalerCabinet/ui/gate/GateSteps';
import gateStyles from '../../features/wholesalerCabinet/ui/gate/gate.module.css';
import { getApiErrorMessage, isConnectionError, isTimeoutError } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { AuthNotice } from '../../shared/ui/AuthLayout/AuthNotice';
import formStyles from '../../shared/ui/AuthLayout/authForm.module.css';
import { PhoneStep, type PhoneStepCopy } from '../WholesalerRegisterPage/components/PhoneStep';

type Step = 1 | 2 | 3;

const STEPS: readonly GateStep[] = [
  { title: 'omk.reg.step1', hint: 'omk.reg.step1Hint', done: 'omk.reg.stepConfirmed' },
  { title: 'omk.reg.step2', hint: 'omk.reg.step2Hint', done: 'omk.reg.stepFilled' },
  { title: 'omk.reg.step3', hint: 'omk.reg.step3Hint', done: 'omk.reg.stepAccepted' },
];

const PHONE_COPY: PhoneStepCopy = { title: 'omk.reg.phoneTitle', lead: 'omk.reg.phoneLead', hint: 'omk.reg.phoneHint', exists: 'omk.reg.existsText' };

type Failure = { kind: 'network' } | { kind: 'expired' } | { kind: 'unpublished' } | { kind: 'message'; text: string };

/**
 * YaTT operator ro'yxati (FE-57; TZ 8-bo'lim, sahifalar-royxati №117 «ro‘yxat»): telefon va SMS kod → shaxs, YaTT va bank
 * rekvizitlari → xizmat shartnomasi va rozilik. «Arizani yuborish» foydalanuvchi va PENDING arizani ochadi, sessiya
 * boshlanadi va «Arizam» sahifasi («Tekshiruvda») ochiladi. Optovik ro'yxati oqimi bilan bir xil.
 */
export default function OperatorRegisterPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const user = useAppSelector(selectAuthUser);
  const authenticated = useAppSelector(selectIsAuthenticated);
  const [startedSignedIn] = useState(authenticated);
  const [step, setStep] = useState<Step>(1);
  const [registration, setRegistration] = useState<{ token: string; phone: string } | null>(null);
  const [values, setValues] = useState<ApplicationValues>(EMPTY_APPLICATION);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [fieldErrors, setFieldErrors] = useState<ApplicationFieldErrors>({});
  const [formKey, setFormKey] = useState(0);

  const register = useSignInMutation(async (versions: { contractVersion: string; consentVersion: string }) => {
    if (!registration) throw new Error('registration token');
    return openSession(await registerOperator({ ...applicationPayload(values), registrationToken: registration.token, ...versions }));
  });

  // Sahifa ProtectedRoute dan tashqarida: kirgan foydalanuvchi — o'z bosh sahifasi (YaTT operator — darvoza o'zi tanlaydi).
  if (startedSignedIn) return <Navigate to={user ? getRoleHome(user.role) : '/'} replace />;

  const submit = (versions: { contractVersion: string; consentVersion: string }) => {
    setFailure(null);
    register.mutate(versions, {
      onSuccess: () => void navigate(OPERATOR_GATE_PATH, { replace: true }),
      onError: (error) => {
        const code = errorCodeOf(error);
        if (isRegistrationExpired(error)) setFailure({ kind: 'expired' });
        else if (code === 'OFFER_NOT_ACCEPTED') setFailure({ kind: 'unpublished' });
        else if (code === 'PINFL_TAKEN') {
          // JShShIR boshqa arizada — 2-qadamda maydon ostida.
          setFieldErrors({ pinfl: t('omk.reg.pinflTaken') });
          setFormKey((key) => key + 1);
          setStep(2);
        } else if (isConnectionError(error) || isTimeoutError(error) || (httpStatus(error) ?? 0) >= 500) setFailure({ kind: 'network' });
        else setFailure({ kind: 'message', text: getApiErrorMessage(error) });
      },
    });
  };

  return (
    <OperatorGateShell>
      <div className={gateStyles.column} data-testid="operator-register">
        <GateSteps steps={STEPS} current={step} />
        {step === 1 ? (
          <PhoneStep
            initialPhone={registration?.phone ?? null}
            copy={PHONE_COPY}
            onVerified={(next) => {
              setRegistration(next);
              const expired = failure?.kind === 'expired';
              setFailure(null);
              setStep(expired ? 3 : 2);
            }}
          />
        ) : step === 2 ? (
          <ApplicationForm
            key={formKey}
            initial={values}
            head={(
              <div className={formStyles.lead}>
                <h1 id="omk-form-title" className={formStyles.title}>{t('omk.reg.detailsTitle')}</h1>
                <p>{t('omk.reg.detailsLead')}</p>
              </div>
            )}
            submitLabel={t('omk.reg.continue')}
            serverErrors={fieldErrors}
            onChange={(next) => {
              setValues(next);
              if (fieldErrors.pinfl && next.pinfl !== values.pinfl) setFieldErrors({});
            }}
            onBack={() => setStep(1)}
            onSubmit={(next) => {
              setValues(next);
              setStep(3);
            }}
          />
        ) : (
          <ContractStep
            name={`${values.lastName.trim()} ${values.firstName.trim()}`.trim()}
            tin={values.tin}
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
        )}
      </div>
    </OperatorGateShell>
  );
}

/**
 * 3-qadam «Shartnoma»: YaTT operator xizmat shartnomasi va shaxsiy ma'lumotlarga rozilik. Matn serverda bo'lmasa
 * (hujjat turi hali e'lon qilinmagan) — ro'yxat yopiq va sababi ochiq yoziladi.
 */
function ContractStep({ name, tin, submitting, failure, onBack, onSubmit, onRequestCode }: {
  name: string;
  tin: string;
  submitting: boolean;
  failure: Failure | null;
  onBack: () => void;
  onSubmit: (versions: { contractVersion: string; consentVersion: string }) => void;
  onRequestCode: () => void;
}) {
  const { t } = useTranslation();
  const contract = useOperatorContractQuery();
  const consent = useLegalDocumentQuery('personal-data-consent');
  const [accepted, setAccepted] = useState({ contract: false, consent: false });
  const [open, setOpen] = useState<'contract' | 'consent' | null>(null);
  // Hujjat turi serverda yo'q (404) yoki hali tanilmaydi (400) — matn e'lon qilinmagan.
  const missing = failure?.kind === 'unpublished' || [400, 404].includes(httpStatus(contract.error) ?? 0);
  const loadFailed = !missing && (contract.isError || consent.isError);
  const ready = accepted.contract && accepted.consent && contract.data && consent.data && !missing;

  const heading = (
    <div className={formStyles.lead}>
      <h1 className={formStyles.title}>{t('omk.reg.contractTitle')}</h1>
      <p>{t('omk.reg.contractLead')}</p>
    </div>
  );

  if (failure?.kind === 'expired') {
    return (
      <div className={formStyles.form}>
        {heading}
        <AuthNotice tone="warning" title={t('omk.reg.expiredTitle')} text={t('omk.reg.expiredText')} />
        <div className={gateStyles.buttons}>
          <Button onClick={onBack}>{t('omk.back')}</Button>
          <Button type="primary" className={formStyles.submit} onClick={onRequestCode}>{t('omk.reg.getCode')}</Button>
        </div>
      </div>
    );
  }

  if (missing) {
    return (
      <div className={formStyles.form} data-testid="operator-contract-missing">
        {heading}
        <AuthNotice tone="warning" title={t('omk.contract.missingTitle')} text={t('omk.contract.missingText')} />
        <div className={formStyles.actions}>
          <div className={gateStyles.buttons}>
            <Button onClick={onBack}>{t('omk.back')}</Button>
            <Button type="primary" className={formStyles.submit} disabled>{t('omk.reg.submit')}</Button>
          </div>
        </div>
      </div>
    );
  }

  if (loadFailed) {
    return (
      <div className={formStyles.form}>
        {heading}
        <AuthNotice tone="danger" title={t('omk.contract.loadError')}>
          <Button onClick={() => { void contract.refetch(); void consent.refetch(); }}>{t('omk.retry')}</Button>
        </AuthNotice>
        <div className={gateStyles.buttons}>
          <Button onClick={onBack}>{t('omk.back')}</Button>
        </div>
      </div>
    );
  }

  return (
    <form
      className={formStyles.form}
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) onSubmit({ contractVersion: contract.data.version, consentVersion: consent.data.version });
      }}
    >
      {heading}
      <OperatorContractBlock document={contract.data} name={name} tin={tin} onOpenFullText={() => setOpen('contract')} />
      <OperatorContractChecks
        contract={accepted.contract}
        consent={accepted.consent}
        disabled={!contract.data || !consent.data || submitting}
        onContract={(value) => setAccepted((current) => ({ ...current, contract: value }))}
        onConsent={(value) => setAccepted((current) => ({ ...current, consent: value }))}
        onOpenConsent={() => setOpen('consent')}
      />
      {failure?.kind === 'network' ? <AuthNotice tone="danger" title={t('omk.reg.failedTitle')} text={t('omk.reg.failedText')} /> : null}
      {failure?.kind === 'message' ? <AuthNotice tone="danger" title={t('omk.reg.failedTitle')} text={failure.text} /> : null}
      <div className={formStyles.actions}>
        <div className={gateStyles.buttons}>
          {submitting ? null : <Button onClick={onBack}>{t('omk.back')}</Button>}
          <Button type="primary" htmlType="submit" className={formStyles.submit} disabled={!ready} loading={submitting} data-testid="operator-register-submit">
            {submitting ? t('omk.reg.submitting') : failure?.kind === 'network' ? t('omk.retry') : t('omk.reg.submit')}
          </Button>
        </div>
        <p className={formStyles.caption}>{t('omk.reg.submitNote')}</p>
      </div>
      <OperatorContractDialog
        document={open === 'contract' ? contract.data ?? null : null}
        onClose={() => setOpen(null)}
        onAccept={() => {
          setAccepted((current) => ({ ...current, contract: true }));
          setOpen(null);
        }}
      />
      <LegalDocumentModal
        document={open === 'consent' ? consent.data ?? null : null}
        onClose={() => setOpen(null)}
        onAccept={() => {
          setAccepted((current) => ({ ...current, consent: true }));
          setOpen(null);
        }}
      />
    </form>
  );
}
