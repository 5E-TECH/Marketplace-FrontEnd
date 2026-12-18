import { Camera, LockKeyhole, Mail, Pencil, Phone, UserRound } from 'lucide-react';
import { App, Avatar, Button, Form, Typography } from 'antd';
import { lazy, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAppDispatch, useAppSelector } from '../../app/store/hooks';
import { loggedOut, selectAuthUser } from '../../features/auth/model/authSlice';
import type { UpdateAuthProfilePayload } from '../../features/auth/model/authTypes';
import { ROLE_LABEL_KEYS } from '../../features/auth/lib/roleLabels';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { useUpdateAuthProfileMutation } from '../../features/auth/api/useUpdateAuthProfileMutation';
import { getApiFieldErrors } from '../../features/auth/lib/getAuthErrorMessage';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { authStorage } from '../../features/auth/lib/authStorage';
import { PageHeader } from '../../shared/ui/PageHeader/PageHeader';
import { FormModal } from '../../shared/ui/FormModal/FormModal';
import { ContentState } from '../../shared/ui/ContentState/ContentState';
import { TextControl } from '../../shared/ui/FormControls/FormControls';
import { PasswordInput } from '../../shared/ui/PasswordInput/PasswordInput';
import { formatUzPhone } from '../../shared/lib/phone';
import styles from './ProfilePage.module.css';
import { Badge } from '../../shared/ui/Badge/Badge';
import { StatusBadge } from '../../shared/ui/StatusBadge/StatusBadge';

interface ProfileFormValues {
  name: string;
  phone: string;
  password?: string;
  confirmPassword?: string;
}

const EDITABLE_FIELDS = new Set<keyof ProfileFormValues>([
  'name', 'phone', 'password', 'confirmPassword',
]);

const SellerProfilePage = lazy(() => import('../SellerProfilePage/SellerProfilePage'));

/** `/profile`: sotuvchida — sotuvchi-profil (FE-04), boshqa rollarda — umumiy profil. */
export default function ProfilePage() {
  const role = useAppSelector(selectAuthUser)?.role;
  return role === 'AFFILIATE' ? <SellerProfilePage /> : <StaffProfilePage />;
}

function StaffProfilePage() {
  const { message } = App.useApp();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const queryClient = useQueryClient();
  const user = useAppSelector(selectAuthUser);
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm<ProfileFormValues>();
  const updateMutation = useUpdateAuthProfileMutation();

  if (!user) {
    return <ContentState state="error" title={t('prf.notFoundTitle')} description={t('prf.notFoundText')} />;
  }

  const roleLabel = Object.hasOwn(ROLE_LABEL_KEYS, user.role) ? t(ROLE_LABEL_KEYS[user.role]) : t('staff.status.unknownRole');

  const initialValues: ProfileFormValues = {
    name: user.name,
    phone: user.phone,
    password: '',
    confirmPassword: '',
  };

  const buildPayload = (values: ProfileFormValues): UpdateAuthProfilePayload => {
    const payload: UpdateAuthProfilePayload = {};
    const name = values.name.trim();
    const phone = values.phone.replace(/\s/g, '');
    if (name !== user.name) payload.name = name;
    if (phone !== user.phone) payload.phone = phone;
    if (values.password?.trim()) payload.password = values.password;
    return payload;
  };

  const endSessionAfterPasswordChange = () => {
    form.setFieldsValue({ password: '', confirmPassword: '' });
    authStorage.setNotice(t('prf.passwordChanged'));
    queryClient.clear();
    dispatch(loggedOut({ manual: true }));
    void navigate('/login', { replace: true });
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
      form.setFieldsValue({ password: '', confirmPassword: '' });
      if (payload.password) {
        endSessionAfterPasswordChange();
        return;
      }
      setOpen(false);
      void message.success(t('prf.saved'));
    } catch (error) {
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
      <FormModal<ProfileFormValues> open={open} title={t('prf.editTitle')} form={form} initialValues={initialValues} submitText={t('prf.save')} loading={updateMutation.isPending} onCancel={() => setOpen(false)} onSubmit={save}>
        <Form.Item label={t('prf.name')} name="name" rules={[{ required: true, whitespace: true, message: t('prf.nameRequired') }, { min: 1 }, { max: 255, message: t('prf.nameMax') }]}>
          <TextControl autoComplete="name" maxLength={255} />
        </Form.Item>
        <Form.Item label={t('prf.phone')} name="phone" rules={[{ required: true, message: t('prf.phoneRequired') }, { pattern: /^\+998\d{9}$/, message: t('prf.phoneFormat') }]}>
          <TextControl autoComplete="tel" placeholder="+998901234567" />
        </Form.Item>
        <div className={styles.passwordHeading}><LockKeyhole /><div><strong>{t('prf.newPassword')}</strong><span>{t('prf.newPasswordHint')}</span></div></div>
        <Form.Item label={t('prf.newPassword')} name="password" dependencies={['confirmPassword']} rules={[{ min: 4, message: t('prf.passwordMin') }]}>
          <PasswordInput autoComplete="new-password" />
        </Form.Item>
        <Form.Item label={t('prf.confirmPassword')} name="confirmPassword" dependencies={['password']} rules={[({ getFieldValue }) => ({ validator: (_, value: string | undefined) => { const password = getFieldValue('password') as string | undefined; if (!password && !value) return Promise.resolve(); return value === password ? Promise.resolve() : Promise.reject(new Error(t('prf.passwordMismatch'))); } })]}>
          <PasswordInput autoComplete="new-password" />
        </Form.Item>
      </FormModal>
    </div>
  );
}
