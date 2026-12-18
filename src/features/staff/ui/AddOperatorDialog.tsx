import { App } from 'antd';
import { ChevronDown, CircleX, UserPlus } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import { isUzMobileNumber } from '../../../shared/lib/phone';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { PhoneInput } from '../../../shared/ui/PhoneInput/PhoneInput';
import { existingUserOf } from '../api/staffApi';
import { useCreateStaffMutation, useSetOperatorPhoneMutation } from '../api/staffQueries';
import { displayName } from '../lib/staffFormat';
import { phoneFormValues, phonePayload, phoneText, type PhoneFormValues } from '../model/operatorPhone';
import { userCode } from '../model/staffRules';
import type { CreateStaffResult, Team } from '../model/staffTypes';
import { OperatorPhoneFields } from './OperatorPhoneFields';
import styles from './operatorDialogs.module.css';
import ui from './staffUi.module.css';

type Field = 'firstName' | 'lastName' | 'phone';

interface AddOperatorDialogProps {
  teams: readonly Team[];
  /** Jamoa kartasidan ochilganda — shu jamoa tanlangan. */
  defaultTeamId?: string | null;
  onClose: () => void;
  /** SMS ketmagan — vaqtinchalik parol adminga bir marta ko'rsatiladi. */
  onPassword: (value: { name: string; code: string; password: string }) => void;
}

/**
 * «Operator qo‘shish» (admin-operatorlar-jamoasi.holatlar «Oynalar»): ism, familiya, telefon, jamoa va qo'ng'iroq telefoni
 * (dizayndagi «Ish joyi» + «Softfon hisobi» o'rnida — BE-15 turi va raqami, ixtiyoriy). Backend: `POST /admin/team` rol
 * OPERATOR_LEAD (jamoa — taklif, fe-15 §2), keyin raqam kiritilgan bo'lsa `PUT /admin/operators/{id}/phone` (FE-105).
 * Raqamni backend rad etsa operator baribir qo'shilgan — ogohlantirish, telefon kartada qayta biriktiriladi.
 */
export function AddOperatorDialog({ teams, defaultTeamId, onClose, onPassword }: AddOperatorDialogProps) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phoneLayout = useMediaQuery('(max-width: 767.98px)');
  const create = useCreateStaffMutation();
  const savePhone = useSetOperatorPhoneMutation();
  const formId = useId();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [teamId, setTeamId] = useState(defaultTeamId ?? teams[0]?.id ?? '');
  const [callPhone, setCallPhone] = useState<PhoneFormValues>(() => phoneFormValues(null));
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [taken, setTaken] = useState<{ phone: string; text: string } | null>(null);
  const placement = phoneLayout ? 'top' : 'bottomRight';

  const errors: Partial<Record<Field, string>> = {
    firstName: firstName.trim() ? undefined : t('staff.form.firstNameRequired'),
    lastName: lastName.trim() ? undefined : t('staff.form.lastNameRequired'),
    phone: !phone ? t('staff.form.phoneRequired') : !isUzMobileNumber(phone) ? t('staff.form.phoneInvalid') : taken?.phone === phone ? taken.text : undefined,
  };
  const shown = (field: Field) => (touched[field] ? errors[field] : undefined);
  const pending = create.isPending || savePhone.isPending;

  const submit = () => {
    setTouched({ firstName: true, lastName: true, phone: true });
    if (errors.firstName || errors.lastName || errors.phone || pending) return;
    const team = teams.find((item) => item.id === teamId) ?? null;
    const callInput = phonePayload(callPhone);
    // Hisob ochilgach telefon alohida so'rov bilan biriktiriladi (`POST /admin/team` telefonni qabul qilmaydi).
    const finish = async (result: CreateStaffResult) => {
      const name = displayName(result.user);
      const shownPassword = !result.smsSent && result.temporaryPassword;
      let phoneLine = t('oph.add.noPhone');
      if (callInput) {
        try {
          const saved = (await savePhone.mutateAsync({ id: result.user.id, ...callInput })) ?? callInput;
          phoneLine = t('oph.add.phone', { kind: t(`oph.kindLower.${saved.kind}`), phone: phoneText(saved) });
        } catch (failure) {
          phoneLine = '';
          notification.warning({ title: t('oph.add.phoneFailed', { name }), description: t('oph.add.phoneFailedText', { message: getApiErrorMessage(failure) }), placement, duration: 0 });
        }
      }
      const base = shownPassword
        ? t('oph.add.shown')
        : team ? t('oph.add.team', { team: shortPersonName(team.supervisor.name) }) : t('oph.add.noTeam');
      notification.success({
        title: t('staff.ops.toast.added', { name }),
        description: [base, phoneLine].filter(Boolean).join(' '),
        placement,
        duration: 5,
      });
      onClose();
      if (shownPassword && result.temporaryPassword) onPassword({ name, code: result.user.code, password: result.temporaryPassword });
    };
    create.mutate({ firstName, lastName, phone: `+998${phone}`, role: 'OPERATOR_LEAD', teamId: team?.id ?? null }, {
      onSuccess: (result) => {
        void finish(result);
      },
      onError: (error) => {
        const owner = existingUserOf(error);
        if (owner) {
          setTaken({ phone, text: t('staff.form.phoneTaken', { name: shortPersonName(owner.name), code: userCode(owner.id) }) });
          return;
        }
        notification.error({ title: t('staff.ops.addDlg.failed'), description: getApiErrorMessage(error), placement });
      },
    });
  };

  const field = (name: Field, label: string, control: (props: { id: string; invalid: boolean; describedBy?: string }) => ReactNode) => {
    const id = `${formId}-${name}`;
    const error = shown(name);
    return (
      <div className={styles.field}>
        <div className={ui.labelRow}><label htmlFor={id}>{label} <span className={ui.required} aria-hidden>*</span></label></div>
        {control({ id, invalid: Boolean(error), describedBy: error ? `${id}-error` : undefined })}
        {error ? <p id={`${id}-error`} className={styles.error}><CircleX aria-hidden /><span>{error}</span></p> : null}
      </div>
    );
  };

  return (
    <Dialog
      open
      title={t('staff.ops.add')}
      description={t('oph.add.sub')}
      icon={<UserPlus />}
      width={480}
      locked={pending}
      onClose={onClose}
      testId="add-operator-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={pending}>{t('staff.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} saving={pending} savingLabel={t('staff.form.saving')} shortcut={false} icon={<UserPlus />}>{t('staff.ops.addDlg.submit')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.form}>
        <div className={styles.names}>
          {field('firstName', t('staff.form.firstName'), ({ id, invalid, describedBy }) => (
            <input id={id} className={styles.input} value={firstName} autoComplete="given-name" aria-invalid={invalid || undefined} aria-describedby={describedBy} onChange={(event) => setFirstName(event.target.value)} onBlur={() => setTouched((state) => ({ ...state, firstName: true }))} />
          ))}
          {field('lastName', t('staff.form.lastName'), ({ id, invalid, describedBy }) => (
            <input id={id} className={styles.input} value={lastName} autoComplete="family-name" aria-invalid={invalid || undefined} aria-describedby={describedBy} onChange={(event) => setLastName(event.target.value)} onBlur={() => setTouched((state) => ({ ...state, lastName: true }))} />
          ))}
        </div>
        {field('phone', t('staff.form.phone'), ({ id, invalid, describedBy }) => (
          <PhoneInput id={id} className={styles.phone} value={phone} placeholder="90 123 45 67" status={invalid ? 'error' : undefined} aria-invalid={invalid || undefined} aria-describedby={describedBy} onChange={setPhone} onBlur={() => setTouched((state) => ({ ...state, phone: true }))} />
        ))}
        <div className={styles.field}>
          <div className={ui.labelRow}><label htmlFor={`${formId}-team`}>{t('staff.ops.addDlg.team')}</label></div>
          <div className={ui.select}>
            <select id={`${formId}-team`} value={teamId} onChange={(event) => setTeamId(event.target.value)}>
              {teams.map((team) => <option key={team.id} value={team.id}>{t('staff.ops.addDlg.teamOption', { name: shortPersonName(team.supervisor.name) })}</option>)}
              <option value="">{t('staff.ops.addDlg.noTeam')}</option>
            </select>
            <ChevronDown aria-hidden />
          </div>
        </div>
        <OperatorPhoneFields idPrefix={formId} values={callPhone} onChange={setCallPhone} error={null} disabled={pending} optional hint={t('oph.add.hint')} />
        <p className={styles.info}>{t('oph.add.footnote')}</p>
      </div>
    </Dialog>
  );
}
