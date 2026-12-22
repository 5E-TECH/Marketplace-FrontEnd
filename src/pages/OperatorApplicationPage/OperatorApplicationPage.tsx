import { App, Button } from 'antd';
import { Check, CircleX, Clock4, FileSignature, Hourglass, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAppSelector } from '../../app/store/hooks';
import { selectAuthUser } from '../../features/auth/model/authSlice';
import {
  useAcceptContractMutation,
  useIndependentOperatorQuery,
  useOperatorContractQuery,
  useResubmitApplicationMutation,
} from '../../features/operatorMarket/api/operatorMarketQueries';
import { applicationPayload, applicationValues, isIndependentOperator, last4, operatorGate } from '../../features/operatorMarket/lib/marketRules';
import type { IndependentOperator } from '../../features/operatorMarket/model/operatorMarketTypes';
import { ApplicationForm, type ApplicationFieldErrors } from '../../features/operatorMarket/ui/ApplicationForm';
import { OperatorContractBlock, OperatorContractChecks, OperatorContractDialog } from '../../features/operatorMarket/ui/OperatorContract';
import { OperatorGateFallback } from '../../features/operatorMarket/ui/OperatorGate';
import { OperatorGateShell } from '../../features/operatorMarket/ui/OperatorGateShell';
import { errorCodeOf, httpStatus } from '../../features/wholesalerCabinet/lib/httpStatus';
import styles from '../../features/wholesalerCabinet/ui/gate/gate.module.css';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../shared/lib/tashkentTime';
import { AuthNotice } from '../../shared/ui/AuthLayout/AuthNotice';
import formStyles from '../../shared/ui/AuthLayout/authForm.module.css';

/**
 * «Arizam» (FE-57; sahifalar-royxati №117 holatlari «ro‘yxat; shartnoma kutilmoqda»): YaTT operator ish joyi yopiq
 * bo'lganda karkassiz sahifa — ariza tekshiruvda, rad etilgan (tuzatib qayta yuborish) yoki shartnomaning yangi
 * versiyasi qabul qilinmagan. Holat 60 s da yangilanadi; admin tasdiqlasa ish joyi o'zi ochiladi.
 * Optovik «Kabinet yopiq» sahifasi (optovik-yopiq) ko'rinishida.
 */
export default function OperatorApplicationPage() {
  const { t } = useTranslation();
  const user = useAppSelector(selectAuthUser);
  const independent = isIndependentOperator(user);
  const me = useIndependentOperatorQuery(independent);
  // Shtatdagi operatorda ariza yo'q — ish joyi.
  if (!independent) return <Navigate to="/operator" replace />;
  if (!me.data) return <OperatorGateFallback error={me.isError ? me.error : null} onRetry={() => void me.refetch()} retrying={me.isFetching} />;
  const kind = operatorGate(me.data);
  if (kind === 'open') return <Navigate to="/operator" replace />;
  return (
    <OperatorGateShell>
      <div className={`${styles.column} ${styles.wide}`} data-testid={`operator-application-${kind}`}>
        {kind === 'pending' ? <Pending me={me.data} /> : kind === 'rejected' ? <Rejected me={me.data} /> : <ContractUpdate me={me.data} />}
        <p className={styles.question}>{t('omk.gate.questions')}</p>
      </div>
    </OperatorGateShell>
  );
}

function StatusHead({ tone, icon: Icon, badgeIcon: BadgeIcon, badge, title, text }: { tone: 'warning' | 'danger'; icon: LucideIcon; badgeIcon: LucideIcon; badge: string; title: string; text: string }) {
  return (
    <>
      <div className={styles.statusHead} data-tone={tone}>
        <span className={styles.statusIcon} aria-hidden><Icon size={24} /></span>
        <span className={styles.statusBadge} data-testid="operator-application-badge">
          <BadgeIcon size={14} aria-hidden />
          {badge}
        </span>
      </div>
      <div className={styles.heading}>
        <h1>{title}</h1>
        <p>{text}</p>
      </div>
    </>
  );
}

function Facts({ title, rows, children }: { title?: string; rows?: ReadonlyArray<readonly [string, ReactNode]>; children?: ReactNode }) {
  return (
    <div className={styles.facts}>
      {title ? <p className={styles.factsTitle}>{title}</p> : null}
      {rows ? (
        <dl>
          {rows.map(([term, value]) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {children}
    </div>
  );
}

/** «Ariza»: F.I.Sh., JShShIR (oxirgi 4), STIR, guvohnoma, bank (MFO), hisob (oxirgi 4), shartnoma. */
function ApplicationFacts({ me }: { me: IndependentOperator }) {
  const { t } = useTranslation();
  const { details } = me;
  const rows: Array<readonly [string, ReactNode]> = [
    [t('omk.facts.name'), `${details.lastName} ${details.firstName}`.trim()],
    [t('omk.facts.pinfl'), last4(details.pinfl)],
    [t('omk.facts.tin'), details.tin],
    [t('omk.facts.certificate'), t('omk.facts.certificateValue', { number: details.certificateNumber, date: details.certificateDate.split('-').reverse().join('.') })],
    [t('omk.facts.bank'), t('omk.facts.bankValue', { bank: details.bankName, mfo: details.bankMfo })],
    [t('omk.facts.account'), last4(details.bankAccount)],
  ];
  if (me.contractVersion) rows.push([t('omk.facts.contract'), t('omk.facts.contractValue', { version: me.contractVersion })]);
  return <Facts title={t('omk.facts.title')} rows={rows} />;
}

function Pending({ me }: { me: IndependentOperator }) {
  const { t } = useTranslation();
  const steps: ReadonlyArray<{ state: 'done' | 'current' | 'next'; title: string; sub: ReactNode }> = [
    { state: 'done', title: t('omk.pending.sent'), sub: tashkentDateTime(me.submittedAt) },
    { state: me.contractVersion ? 'done' : 'next', title: t('omk.pending.contract'), sub: me.contractVersion ? t('omk.facts.contractValue', { version: me.contractVersion }) : t('omk.pending.contractSub') },
    { state: 'current', title: t('omk.pending.review'), sub: t('omk.pending.reviewSub') },
    { state: 'next', title: t('omk.pending.open'), sub: t('omk.pending.openSub') },
  ];
  return (
    <>
      <StatusHead tone="warning" icon={Hourglass} badgeIcon={Clock4} badge={t('omk.pending.badge')} title={t('omk.pending.title')} text={t('omk.pending.text')} />
      <ol className={styles.timeline}>
        {steps.map((step, index) => (
          <li key={step.title} data-state={step.state} aria-current={step.state === 'current' ? 'step' : undefined}>
            {index < steps.length - 1 ? <span className={styles.timelineLine} aria-hidden /> : null}
            <span className={styles.timelineDot} aria-hidden>{step.state === 'done' ? <Check size={10} strokeWidth={3} /> : null}</span>
            <span className={styles.timelineText}>
              <span className={styles.timelineTitle}>{step.title}</span>
              <span className={styles.timelineSub}>{step.sub}</span>
            </span>
          </li>
        ))}
      </ol>
      <ApplicationFacts me={me} />
    </>
  );
}

function Rejected({ me }: { me: IndependentOperator }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const resubmit = useResubmitApplicationMutation();
  const [fieldErrors, setFieldErrors] = useState<ApplicationFieldErrors>({});
  const [formKey, setFormKey] = useState(0);
  const [values, setValues] = useState(() => applicationValues(me.details));
  const reason = me.rejectReason ? t(`omk.reason.${me.rejectReason}`) : null;
  return (
    <>
      <StatusHead tone="danger" icon={CircleX} badgeIcon={CircleX} badge={t('omk.rejected.badge')} title={t('omk.rejected.title')} text={t('omk.rejected.text')} />
      {reason || me.rejectComment ? (
        <Facts>
          <p className={styles.factsTitle}>{me.decidedAt ? t('omk.rejected.reasonAt', { date: tashkentDateTime(me.decidedAt) }) : t('omk.rejected.reason')}</p>
          {reason ? <p className={styles.factsQuoteLarge} data-testid="operator-reject-reason">{reason}</p> : null}
          {me.rejectComment ? <p className={styles.factsQuote}>«{me.rejectComment}»</p> : null}
        </Facts>
      ) : null}
      <ApplicationForm
        key={formKey}
        initial={values}
        head={(
          <div className={formStyles.lead}>
            <h2 id="omk-form-title" className={formStyles.title}>{t('omk.rejected.fixTitle')}</h2>
            <p>{t('omk.rejected.fixLead')}</p>
          </div>
        )}
        submitLabel={t('omk.rejected.resubmit')}
        submitting={resubmit.isPending}
        serverErrors={fieldErrors}
        onChange={(next) => {
          setValues(next);
          if (fieldErrors.pinfl && next.pinfl !== values.pinfl) setFieldErrors({});
        }}
        onSubmit={(next) => {
          setValues(next);
          resubmit.mutate(applicationPayload(next), {
            onSuccess: () => notification.success({ title: t('omk.rejected.sentToast'), description: t('omk.rejected.sentToastText'), placement: 'top', duration: 5 }),
            onError: (error) => {
              if (errorCodeOf(error) === 'PINFL_TAKEN') {
                setFieldErrors({ pinfl: t('omk.reg.pinflTaken') });
                setFormKey((key) => key + 1);
                return;
              }
              notification.error({ title: t('omk.rejected.failed'), description: getApiErrorMessage(error), placement: 'top', duration: 6 });
            },
          });
        }}
      />
    </>
  );
}

/** Shartnomaning yangi versiyasi: qabul qilinmaguncha ish joyi va pul yechish yopiq («shartnoma kutilmoqda»). */
function ContractUpdate({ me }: { me: IndependentOperator }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { notification } = App.useApp();
  const contract = useOperatorContractQuery();
  const accept = useAcceptContractMutation();
  const [checked, setChecked] = useState(false);
  const [open, setOpen] = useState(false);
  const missing = [400, 404].includes(httpStatus(contract.error) ?? 0);
  const name = `${me.details.lastName} ${me.details.firstName}`.trim();
  const submit = () => {
    if (!contract.data || !checked) return;
    accept.mutate(contract.data.version, {
      onSuccess: (next) => {
        notification.success({ title: t('omk.contractUpdate.doneToast'), placement: 'top', duration: 5 });
        if (operatorGate(next) === 'open') void navigate('/operator', { replace: true });
      },
      onError: (error) => notification.error({ title: t('omk.contractUpdate.failed'), description: getApiErrorMessage(error), placement: 'top', duration: 6 }),
    });
  };
  return (
    <>
      <StatusHead tone="warning" icon={FileSignature} badgeIcon={Clock4} badge={t('omk.contractUpdate.badge')} title={t('omk.contractUpdate.title')} text={t('omk.contractUpdate.text', { version: me.contractVersion ?? '—' })} />
      {missing ? (
        <AuthNotice tone="warning" title={t('omk.contract.missingTitle')} text={t('omk.contract.missingText')} />
      ) : contract.isError ? (
        <AuthNotice tone="danger" title={t('omk.contract.loadError')}>
          <Button onClick={() => void contract.refetch()}>{t('omk.retry')}</Button>
        </AuthNotice>
      ) : (
        <>
          <OperatorContractBlock document={contract.data} name={name} tin={me.details.tin} onOpenFullText={() => setOpen(true)} />
          <OperatorContractChecks contract={checked} disabled={!contract.data || accept.isPending} onContract={setChecked} />
          <div className={formStyles.actions}>
            <Button type="primary" className={formStyles.submit} block disabled={!checked || !contract.data} loading={accept.isPending} onClick={submit} data-testid="operator-contract-submit">
              {t('omk.contractUpdate.submit')}
            </Button>
          </div>
          <OperatorContractDialog
            document={open ? contract.data ?? null : null}
            onClose={() => setOpen(false)}
            onAccept={() => {
              setChecked(true);
              setOpen(false);
            }}
          />
        </>
      )}
    </>
  );
}
