import { Camera, KeyRound, Mail, Pencil, Phone, UserRound } from 'lucide-react';
import { App, Avatar, Button, Form, Typography } from 'antd';
import { lazy, useRef, useState, type KeyboardEvent } from 'react';
import { useAppSelector } from '../../app/store/hooks';
import { selectAuthUser } from '../../features/auth/model/authSlice';
import { USER_LANGUAGES, type AuthUser, type UpdateAuthProfilePayload, type UserLanguage } from '../../features/auth/model/authTypes';
import { ROLE_LABEL_KEYS } from '../../features/auth/lib/roleLabels';
import { translate, useTranslation } from '../../shared/i18n/useTranslation';
import { useUpdateAuthProfileMutation } from '../../features/auth/api/useUpdateAuthProfileMutation';
import { useSmsLogin } from '../../features/auth/api/loginMethods';
import { getApiFieldErrors } from '../../features/auth/lib/getAuthErrorMessage';
import { isLoginPhoneLocked, ownPasswordChangeOpen, signsInBySms } from '../../features/auth/lib/ownPassword';
import { ChangePasswordDialog } from '../../features/auth/ui/ChangePasswordDialog/ChangePasswordDialog';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { PageHeader } from '../../shared/ui/PageHeader/PageHeader';
import { FormModal } from '../../shared/ui/FormModal/FormModal';
import { ContentState } from '../../shared/ui/ContentState/ContentState';
import { TextControl } from '../../shared/ui/FormControls/FormControls';
import { formatUzPhone } from '../../shared/lib/phone';
import styles from './ProfilePage.module.css';
import { Badge } from '../../shared/ui/Badge/Badge';
import { StatusBadge } from '../../shared/ui/StatusBadge/StatusBadge';
import { useChangeLanguage } from '../../features/preferences/model/useChangeLanguage';
import { LANGUAGE_OPTIONS } from '../../shared/ui/LanguageSwitcher/languageOptions';

/**
 * Tahrir oynasi: ism va telefon. Parol bu yerda yo'q (backend #238): `PATCH /auth/profile {password}` hamma rolga 400 —
 * parol «Kirish va xavfsizlik» → «Parolni almashtirish» oynasida, hozirgi parol bilan (`POST /auth/password/change`).
 */
interface ProfileFormValues {
  name: string;
  phone: string;
}

const EDITABLE_FIELDS = new Set<keyof ProfileFormValues>(['name', 'phone']);

const SellerProfilePage = lazy(() => import('../SellerProfilePage/SellerProfilePage'));

/** `/profile`: sotuvchida — sotuvchi-profil (FE-04), boshqa rollarda — umumiy profil. */
export default function ProfilePage() {
  const role = useAppSelector(selectAuthUser)?.role;
  return role === 'AFFILIATE' ? <SellerProfilePage /> : <StaffProfilePage />;
}

function StaffProfilePage() {
  const { message } = App.useApp();
  const { t } = useTranslation();
  const user = useAppSelector(selectAuthUser);
  const smsLogin = useSmsLogin();
  const [open, setOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [form] = Form.useForm<ProfileFormValues>();
  const updateMutation = useUpdateAuthProfileMutation();

  if (!user) {
    return <ContentState state="error" title={t('prf.notFoundTitle')} description={t('prf.notFoundText')} />;
  }

  const roleLabel = Object.hasOwn(ROLE_LABEL_KEYS, user.role) ? t(ROLE_LABEL_KEYS[user.role]) : t('staff.status.unknownRole');
  // Kirish raqami: SMS kod bilan kiradiganlar (optovik, YaTT operator) uni bu yerda almashtira olmaydi — backend 403 yoki
  // 409 `SMS_LOGIN_DISABLED` (#237). Xodim — avvalgidek.
  const phoneLocked = signsInBySms(user);
  // «Parolni almashtirish»: xodim — doim; optovik va YaTT operator — faqat SMS kod o'chiq rejimda.
  const passwordAllowed = ownPasswordChangeOpen(user, smsLogin);

  const initialValues: ProfileFormValues = {
    name: user.name,
    phone: user.phone,
  };

  const buildPayload = (values: ProfileFormValues): UpdateAuthProfilePayload => {
    const payload: UpdateAuthProfilePayload = {};
    const name = values.name.trim();
    const phone = values.phone.replace(/\s/g, '');
    if (name !== user.name) payload.name = name;
    if (!phoneLocked && phone !== user.phone) payload.phone = phone;
    return payload;
  };

  const save = async (values: ProfileFormValues) => {
    if (updateMutation.isPending) return;
    const payload = buildPayload(values);
    if (Object.keys(payload).length === 0) {
      void message.info(t('prf.nothingChanged'));
      return;
    }
    try {
      await updateMutation.mutateAsync(payload);
      setOpen(false);
      void message.success(t('prf.saved'));
    } catch (error) {
      // Server raqamni almashtirmadi (SMS bilan kiradigan hisob) — telefon maydonida tushunarli matn.
      if (payload.phone && isLoginPhoneLocked(error)) {
        form.setFields([{ name: 'phone', errors: [t('pwl.pc.phoneLocked')] }]);
        return;
      }
      const fieldErrors = getApiFieldErrors(error).filter(({ name }) => EDITABLE_FIELDS.has(name as keyof ProfileFormValues));
      if (fieldErrors.length) {
        form.setFields(fieldErrors.map(({ name, errors }) => ({ name: [name as keyof ProfileFormValues], errors })));
      } else {
        void message.error(getApiErrorMessage(error));
      }
    }
  };

  return (
    <div className={styles.page}>
      <PageHeader title={t('prf.title')} description={t('prf.description')} />
      <section className={styles.profile}>
        <header className={styles.identity}>
          <Avatar size={72} src={user.avatarUrl}>{user.name.slice(0, 2).toUpperCase()}</Avatar>
          <div className={styles.identityContent}>
            <Typography.Title level={2}>{user.name}</Typography.Title>
            <div className={styles.tags}>
              {/* Rol nomi tarjimada; noma'lum (eski) rol — «Noma’lum rol», xom kod ko'rinmaydi. */}
              <Badge tone="neutral">{roleLabel}</Badge>
              <StatusBadge family="user" code={user.isBlocked ? 'BLOCKED' : user.isActive ? 'ACTIVE' : 'INACTIVE'} />
            </div>
          </div>
          <Button className={styles.editButton} type="primary" icon={<Pencil />} onClick={() => setOpen(true)}>
            {t('prf.edit')}
          </Button>
        </header>
        <div className={styles.sectionTitle}><UserRound /><div><strong>{t('prf.account')}</strong><span>{t('prf.accountSub')}</span></div></div>
        <dl className={styles.infoGrid}>
          <div><dt><UserRound /> {t('prf.name')}</dt><dd>{user.name || '—'}</dd></div>
          <div><dt><Phone /> {t('prf.phone')}</dt><dd>{user.phone ? formatUzPhone(user.phone) : '—'}</dd></div>
          <div><dt><Mail /> {t('prf.email')}</dt><dd>{user.email || '—'}</dd></div>
          <div><dt><Camera /> {t('prf.avatar')}</dt><dd>{user.avatarUrl ? t('prf.avatarSet') : t('prf.avatarNone')}</dd></div>
        </dl>
      </section>
      {passwordAllowed ? <SecuritySection onChangePassword={() => setPasswordOpen(true)} /> : null}
      <LanguageSection user={user} />
      <FormModal<ProfileFormValues> open={open} title={t('prf.editTitle')} form={form} initialValues={initialValues} submitText={t('prf.save')} loading={updateMutation.isPending} onCancel={() => setOpen(false)} onSubmit={save}>
        <Form.Item label={t('prf.name')} name="name" rules={[{ required: true, whitespace: true, message: t('prf.nameRequired') }, { min: 1 }, { max: 255, message: t('prf.nameMax') }]}>
          <TextControl autoComplete="name" maxLength={255} />
        </Form.Item>
        <Form.Item label={t('prf.phone')} name="phone" extra={phoneLocked ? t('pwl.pc.phoneLocked') : undefined} rules={phoneLocked ? [] : [{ required: true, message: t('prf.phoneRequired') }, { pattern: /^\+998\d{9}$/, message: t('prf.phoneFormat') }]}>
          <TextControl autoComplete="tel" placeholder="+998901234567" disabled={phoneLocked} />
        </Form.Item>
      </FormModal>
      {passwordOpen ? <ChangePasswordDialog onClose={() => setPasswordOpen(false)} /> : null}
    </div>
  );
}

/**
 * «Kirish va xavfsizlik» (umumiy-profil): «Parol» qatori va «Parolni almashtirish» — hozirgi parol bilan (backend #238).
 * Til kartasi uslubida; qator — dizayndagi 168 px yorliq, qiymat va izoh, o'ngda tugma.
 */
function SecuritySection({ onChangePassword }: { onChangePassword: () => void }) {
  const { t } = useTranslation();
  return (
    <section className={styles.securityCard} aria-labelledby="profile-security-title" data-testid="profile-security">
      <h2 id="profile-security-title">{t('pwl.pc.section')}</h2>
      <dl className={styles.securityRow}>
        <dt>{t('pwl.pc.row')}</dt>
        <dd>
          <span className={styles.securityValue}>
            <strong aria-hidden>••••••••</strong>
            <span>{t('pwl.pc.rowHint')}</span>
          </span>
          <Button icon={<KeyRound />} onClick={onChangePassword}>{t('pwl.pc.action')}</Button>
        </dd>
      </dl>
    </section>
  );
}

const LANGUAGE_STEP: Readonly<Record<string, number | undefined>> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * «Til» (umumiy-profil, FE-65): interfeys tili — O‘zbekcha | Русский. Profilga saqlanadi (`PATCH /auth/profile`), shuning
 * uchun qayta kirganda va boshqa qurilmada ham shu til; operator lid kartasidagi skriptni shu tilda oladi.
 * Til nomlari o'z tilida yoziladi (dizayndagidek).
 */
function LanguageSection({ user }: { user: AuthUser }) {
  const { message } = App.useApp();
  const { language, t } = useTranslation();
  const { change, saving } = useChangeLanguage();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  // Profil tili (serverdagi). Backend bermasa — ekrandagi til (`en` da — o'zbekcha).
  const value: UserLanguage = user.language ?? (language === 'ru' ? 'ru' : 'uz');
  const options = LANGUAGE_OPTIONS.filter(({ key }) => (USER_LANGUAGES as readonly string[]).includes(key));

  const select = async (next: UserLanguage) => {
    if (saving || (next === value && next === language)) return;
    // Xabar yangi tilda (ekran shu tilga o'tdi).
    if (await change(next) && user.language && next !== user.language) void message.success(translate(next, 'prf.lang.saved'));
  };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = LANGUAGE_STEP[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (index + step + options.length) % options.length;
    refs.current[next]?.focus();
    void select(options[next].key as UserLanguage);
  };

  return (
    <section className={styles.languageCard} aria-labelledby="profile-language-title" data-testid="profile-language">
      <h2 id="profile-language-title">{t('prf.lang.title')}</h2>
      <div className={styles.languageField}>
        <span id="profile-language-label">{t('prf.lang.label')}</span>
        <div role="radiogroup" aria-labelledby="profile-language-label" aria-busy={saving || undefined} className={styles.languageSegment}>
          {options.map(({ key, label }, index) => (
            <button
              key={key}
              ref={(node) => {
                refs.current[index] = node;
              }}
              type="button"
              role="radio"
              lang={key === 'uz' ? 'uz-Latn' : key}
              aria-checked={value === key}
              tabIndex={value === key ? 0 : -1}
              disabled={saving}
              onClick={() => void select(key as UserLanguage)}
              onKeyDown={(event) => onKeyDown(event, index)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <p>{user.language ? t('prf.lang.hint') : t('prf.lang.localHint')}</p>
      {user.role === 'OPERATOR_LEAD' ? <p>{t('prf.lang.operatorHint')}</p> : null}
    </section>
  );
}
