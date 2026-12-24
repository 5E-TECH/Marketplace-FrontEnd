import { useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import { CircleX, TriangleAlert, UserPlus, X } from 'lucide-react';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { markSmsLogin, useSmsLogin } from '../../../features/auth/api/loginMethods';
import type { UserRole } from '../../../features/auth/model/authTypes';
import { existingUserOf, isAccountRouteMissing } from '../../../features/staff/api/staffApi';
import { useCreateStaffMutation, useTeamsQuery } from '../../../features/staff/api/staffQueries';
import { ROLE_CHOICES } from '../../../features/staff/model/roleCatalog';
import { userCode } from '../../../features/staff/model/staffRules';
import { isSellerAccountRole, type AccountRole, type CreateStaffResult } from '../../../features/staff/model/staffTypes';
import { RoleOptions } from '../../../features/staff/ui/RoleOptions';
import { wholesalerKeys } from '../../../features/wholesalers/api/wholesalersQueries';
import { errorCodeOf } from '../../../features/wholesalerCabinet/lib/httpStatus';
import { getApiErrorFields, getApiErrorMessage, getApiErrorStatus } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import { isUzMobileNumber } from '../../../shared/lib/phone';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { PageActionBar } from '../../../shared/ui/PageActionBar/PageActionBar';
import { PhoneInput } from '../../../shared/ui/PhoneInput/PhoneInput';
import type { CardVariant } from './StaffCard';
import { WholesalerPicker } from './WholesalerPicker';
import styles from './NewStaffPanel.module.css';

type Field = 'firstName' | 'lastName' | 'phone' | 'wholesaler';

/** FE-107: superadmin SMS kod bilan kirish o'chiq rejimda sotuvchi va optovik hisobini ham ochadi. */
const ACCOUNT_CHOICES: readonly AccountRole[] = [...ROLE_CHOICES, 'AFFILIATE', 'WHOLESALER'];


interface NewStaffPanelProps {
  viewerRole: UserRole;
  variant: CardVariant;
  onClose: () => void;
  onCreated: (result: CreateStaffResult) => void;
}

/**
 * «Yangi xodim» (admin-foydalanuvchi-karta K1): ism, familiya, telefon (band — kimniki, taklif `existingUser`), rol
 * kartalari (operatorga jamoa), «Kirish» izohi. Backend: `POST /admin/team` — vaqtinchalik parol SMS bilan (taklif) yoki
 * javobda bir marta (fe-15 §4). Desktopda panel, planshetda drawer, telefonda ichki sahifa (pastda tugmalar).
 *
 * FE-107: SMS kod bilan kirish o'chiq — superadmin shu oynada sotuvchi va optovik hisobini ham ochadi («Yangi hisob»);
 * optovik katalogdagi optovikka bog'lanadi. `?role=AFFILIATE|WHOLESALER` — «Sotuvchilar»/«Optoviklar» yorlig'idan.
 * Vaqtinchalik parol faqat javobda — mutatsiya keshida qolmaydi, oynaga beriladi va oyna yopilgach yo'qoladi.
 */
export function NewStaffPanel({ viewerRole, variant, onClose, onCreated }: NewStaffPanelProps) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phoneLayout = useMediaQuery('(max-width: 767.98px)');
  const create = useCreateStaffMutation();
  const queryClient = useQueryClient();
  const smsLogin = useSmsLogin();
  const [params] = useSearchParams();
  // Sotuvchi va optovik hisobi — faqat superadmin va faqat SMS o'chiq rejimda (BE-140 `POST /admin/users`).
  const accountRoles = viewerRole === 'SUPERADMIN' && !smsLogin;
  const preset = params.get('role');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [roleChoice, setRole] = useState<AccountRole | null>(null);
  // Rejim server javobidan keyin aniqlanadi — tanlov holatdan hisoblanadi (o'chiq rejim yo'qolsa xodim rollariga qaytadi).
  const role: AccountRole = roleChoice && (!isSellerAccountRole(roleChoice) || accountRoles) ? roleChoice
    : accountRoles && isSellerAccountRole(preset) ? preset : 'OPERATOR_LEAD';
  const seller = isSellerAccountRole(role);
  const [teamChoice, setTeamChoice] = useState<string | null>(null);
  const [wholesalerId, setWholesalerId] = useState('');
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [taken, setTaken] = useState<{ phone: string; text: string } | null>(null);
  const [unsupported, setUnsupported] = useState(false);
  // Tanlangan optovik serverda topilmadi (404) — shu tanlov ostida.
  const [missingWholesaler, setMissingWholesaler] = useState<string | null>(null);
  const teams = useTeamsQuery(role === 'OPERATOR_LEAD');
  const teamId = teamChoice ?? teams.data?.[0]?.id ?? '';
  const formId = useId();

  const errors: Partial<Record<Field, string>> = {
    firstName: firstName.trim() ? undefined : t('staff.form.firstNameRequired'),
    lastName: lastName.trim() ? undefined : t('staff.form.lastNameRequired'),
    phone: !phone ? t(seller ? 'pwl.form.phoneRequired' : 'staff.form.phoneRequired') : !isUzMobileNumber(phone) ? t('staff.form.phoneInvalid') : taken?.phone === phone ? taken.text : undefined,
    wholesaler: role !== 'WHOLESALER' ? undefined : !wholesalerId ? t('pwl.form.wholesalerRequired') : missingWholesaler === wholesalerId ? t('pwl.form.wholesalerMissing') : undefined,
  };
  const shown = (field: Field) => (touched[field] ? errors[field] : undefined);

  const changeRole = (next: AccountRole) => {
    setRole(next);
    setUnsupported(false);
  };

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    setTouched({ firstName: true, lastName: true, phone: true, wholesaler: true });
    if (errors.firstName || errors.lastName || errors.phone || errors.wholesaler || create.isPending) return;
    setUnsupported(false);
    create.mutate({
      firstName, lastName, phone: `+998${phone}`, role,
      teamId: role === 'OPERATOR_LEAD' ? teamId || null : null,
      wholesalerId: role === 'WHOLESALER' ? wholesalerId : null,
    }, {
      onSuccess: (result) => {
        // Parol keshda qolmasin: natija chaqiruvchiga (bir martalik oyna) beriladi, mutatsiya holati tozalanadi.
        create.reset();
        onCreated(result);
      },
      onError: (error) => {
        if (seller && accountError(error)) return;
        const owner = existingUserOf(error);
        if (owner) {
          setTaken({ phone, text: t('staff.form.phoneTaken', { name: shortPersonName(owner.name), code: userCode(owner.id) }) });
          return;
        }
        failed(error);
      },
    });
  };

  const failed = (error: unknown, description = getApiErrorMessage(error)) =>
    notification.error({ title: t(seller ? 'pwl.form.failed' : 'staff.form.failed'), description, placement: phoneLayout ? 'top' : 'bottomRight' });

  /**
   * BE-140 `POST /admin/users` xatolari: yo'l yo'q (BE-140 gacha) — izoh; raqam band yoki noto'g'ri — telefon ostida;
   * optovik topilmadi — tanlov ostida, egasi bor (409) — ro'yxat yangilanadi; SMS yoqiq — oyna xodim rollariga qaytadi;
   * oferta e'lon qilinmagan — sabab. Qolganlari — umumiy xabar (`false`).
   */
  const accountError = (error: unknown): boolean => {
    if (isAccountRouteMissing(error)) {
      setUnsupported(true);
      return true;
    }
    const code = errorCodeOf(error);
    const status = getApiErrorStatus(error);
    if (code === 'PHONE_ALREADY_REGISTERED') {
      setTaken({ phone, text: t('pwl.form.phoneTaken') });
      return true;
    }
    if (status === 400 && getApiErrorFields(error).includes('phone')) {
      setTaken({ phone, text: t('staff.form.phoneInvalid') });
      return true;
    }
    if (role === 'WHOLESALER' && (status === 404 || code === 'CONFLICT')) void queryClient.invalidateQueries({ queryKey: wholesalerKeys.list });
    if (role === 'WHOLESALER' && status === 404) {
      setMissingWholesaler(wholesalerId);
      return true;
    }
    if (code === 'SMS_LOGIN_ENABLED') {
      markSmsLogin(queryClient, true);
      failed(error);
      return true;
    }
    if (code === 'OFFER_NOT_ACCEPTED') {
      failed(error, t('pwl.form.offerMissing'));
      return true;
    }
    return false;
  };

  const field = (name: Field, label: string, control: (props: { id: string; invalid: boolean; describedBy?: string }) => ReactNode) => {
    const id = `${formId}-${name}`;
    const error = shown(name);
    return (
      <div className={styles.field}>
        <div className={styles.labelRow}><label htmlFor={id}>{label} <span className={styles.required} aria-hidden>*</span></label></div>
        {control({ id, invalid: Boolean(error), describedBy: error ? `${id}-error` : undefined })}
        {error ? <p id={`${id}-error`} className={styles.error}><CircleX aria-hidden /><span>{error}</span></p> : null}
      </div>
    );
  };

  const buttons = (
    <>
      <button type="button" className={styles.secondary} onClick={onClose} disabled={create.isPending}>{t('staff.cancel')}</button>
      <button type="submit" form={formId} className={styles.primary} disabled={create.isPending} aria-busy={create.isPending || undefined}>
        {create.isPending ? t(seller ? 'pwl.form.saving' : 'staff.form.saving') : t(seller ? 'pwl.form.submit' : 'staff.form.submit')}
      </button>
    </>
  );

  return (
    <aside className={styles.panel} data-variant={variant} aria-labelledby={variant === 'page' ? undefined : `${formId}-title`} data-testid="staff-new">
      {variant === 'page' ? null : (
        <div className={styles.head}>
          <span className={styles.headIcon} aria-hidden><UserPlus /></span>
          <div className={styles.headText}>
            <h2 id={`${formId}-title`}>{t(accountRoles ? 'pwl.form.title' : 'staff.form.title')}</h2>
            <p>{t(accountRoles ? 'pwl.form.sub' : 'staff.form.sub')}</p>
          </div>
          <button type="button" className={styles.close} aria-label={t('staff.form.close')} title={t('staff.form.close')} onClick={onClose}><X aria-hidden /></button>
        </div>
      )}
      <form id={formId} className={styles.form} aria-label={t(accountRoles ? 'pwl.form.title' : 'staff.form.title')} noValidate onSubmit={submit}>
        <div className={styles.body}>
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
          <RoleOptions<AccountRole>
            value={role}
            onChange={changeRole}
            choices={accountRoles ? ACCOUNT_CHOICES : ROLE_CHOICES}
            viewerRole={viewerRole}
            teams={teams.data ?? []}
            teamId={teamId}
            onTeamChange={setTeamChoice}
            selectedExtra={role === 'WHOLESALER' ? (
              <WholesalerPicker
                id={`${formId}-wholesaler`}
                value={wholesalerId}
                onChange={(id) => {
                  setWholesalerId(id);
                  setUnsupported(false);
                }}
                error={shown('wholesaler')}
              />
            ) : null}
          />
          {unsupported ? (
            <div className={styles.notice} role="alert" data-testid="account-unsupported">
              <TriangleAlert aria-hidden />
              <div>
                <p className={styles.infoTitle}>{t('pwl.form.unsupportedTitle')}</p>
                <p>{t('pwl.form.unsupportedText')}</p>
              </div>
            </div>
          ) : null}
          <div className={styles.info}>
            <p className={styles.infoTitle}>{t('staff.form.loginTitle')}</p>
            <p className={styles.infoText}>{t(role === 'AFFILIATE' ? 'pwl.form.loginSeller' : role === 'WHOLESALER' ? 'pwl.form.loginWholesaler' : 'staff.form.loginText')}</p>
          </div>
        </div>
        {variant === 'page' ? null : <div className={styles.footer}>{buttons}</div>}
      </form>
      {variant === 'page' ? <PageActionBar>{buttons}</PageActionBar> : null}
    </aside>
  );
}
