import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Form } from 'antd';
import { CircleX, KeyRound } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAppDispatch } from '../../../../app/store/hooks';
import { getApiErrorMessage } from '../../../../shared/api/apiError';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { Dialog, DialogCancel, DialogPrimary } from '../../../../shared/ui/Dialog/Dialog';
import { PasswordInput } from '../../../../shared/ui/PasswordInput/PasswordInput';
import { updateAuthProfile } from '../../api/authApi';
import { useLogoutMutation } from '../../api/useLogoutMutation';
import { authStorage } from '../../lib/authStorage';
import { getApiFieldErrors } from '../../lib/getAuthErrorMessage';
import { loggedOut } from '../../model/authSlice';
import styles from './ChangePasswordDialog.module.css';

interface Values {
  password: string;
  confirm: string;
}

/** Jamoa a'zosi parolidagidek (backend `CreateAdminTeamMemberDto.password`): 8–128 belgi. */
const MIN_LENGTH = 8;
const MAX_LENGTH = 128;

/**
 * Birinchi kirish — o'z parolini o'rnatish (FE-107, taklif fe-107 §3: `/auth/me` `mustChangePassword`). Hisobni
 * superadmin vaqtinchalik parol bilan ochgan: kabinet ustida yopilmaydigan oyna, faqat «Chiqish» yoki yangi parol.
 * Saqlash — mavjud `PATCH /auth/profile {password}`: backend hamma sessiyani yopadi, shuning uchun profil sahifasidagidek
 * xabar bilan kirish sahifasiga qaytiladi. Chizilgan taxta yo'q — umumiy-profil «Parolni almashtirish» oynasi uslubida.
 */
export function ChangePasswordDialog() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [form] = Form.useForm<Values>();
  // Umumiy `useUpdateAuthProfileMutation` yangi foydalanuvchini store ga yozadi — `mustChangePassword` tushib, oyna
  // `onSuccess` dan oldin yopilib qolardi. Bu yerda store tegilmaydi: backend sessiyani baribir yopadi.
  const update = useMutation({ mutationFn: updateAuthProfile });
  const logout = useLogoutMutation();
  const busy = update.isPending || logout.isPending;

  const save = ({ password }: Values) => {
    if (busy) return;
    update.mutate({ password }, {
      onSuccess: () => {
        form.resetFields();
        authStorage.setNotice(t('prf.passwordChanged'));
        queryClient.clear();
        dispatch(loggedOut({ manual: true }));
        void navigate('/login', { replace: true });
      },
      onError: (error) => {
        const fields = getApiFieldErrors(error).filter((item) => item.name === 'password');
        if (fields.length) form.setFields(fields.map(({ errors }) => ({ name: 'password', errors })));
      },
    });
  };

  const fieldErrors = update.error ? getApiFieldErrors(update.error).some((item) => item.name === 'password') : false;

  return (
    <Dialog
      open
      title={t('pwl.cp.title')}
      description={t('pwl.cp.sub')}
      icon={<KeyRound />}
      width={480}
      locked
      closeButton={false}
      onClose={() => undefined}
      testId="change-password"
      footer={
        <>
          <DialogCancel onClick={() => logout.mutate()} disabled={busy}>{t('pwl.cp.signOut')}</DialogCancel>
          <DialogPrimary onClick={() => form.submit()} saving={update.isPending} savingLabel={t('pwl.cp.saving')} shortcut={false}>{t('pwl.cp.save')}</DialogPrimary>
        </>
      }
    >
      <Form<Values> form={form} layout="vertical" requiredMark={false} onFinish={save} onValuesChange={() => update.reset()} className={styles.form}>
        <Form.Item
          name="password"
          label={t('pwl.cp.new')}
          extra={t('pwl.cp.hint')}
          rules={[
            { required: true, message: t('pwl.cp.required') },
            { min: MIN_LENGTH, message: t('pwl.cp.min') },
            { max: MAX_LENGTH, message: t('pwl.cp.max') },
          ]}
        >
          <PasswordInput autoComplete="new-password" autoFocus maxLength={MAX_LENGTH} spellCheck={false} />
        </Form.Item>
        <Form.Item
          name="confirm"
          label={t('pwl.cp.confirm')}
          dependencies={['password']}
          rules={[
            { required: true, message: t('pwl.cp.required') },
            ({ getFieldValue }) => ({
              validator: (_, value: string | undefined) => (!value || value === getFieldValue('password') ? Promise.resolve() : Promise.reject(new Error(t('pwl.cp.mismatch')))),
            }),
          ]}
        >
          <PasswordInput autoComplete="new-password" maxLength={MAX_LENGTH} spellCheck={false} />
        </Form.Item>
        {/* Enter bilan yuborish (tugma oyna pastida, forma tashqarisida). */}
        <button type="submit" hidden aria-hidden tabIndex={-1} />
      </Form>
      {update.error && !fieldErrors ? (
        <p className={styles.error} role="alert">
          <CircleX aria-hidden />
          {`${t('pwl.cp.failed')}: ${getApiErrorMessage(update.error)}`}
        </p>
      ) : null}
      <p className={styles.note}>{t('pwl.cp.note')}</p>
    </Dialog>
  );
}
