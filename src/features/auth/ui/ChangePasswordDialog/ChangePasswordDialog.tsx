import { App, Form } from 'antd';
import { CircleX, KeyRound } from 'lucide-react';
import { getApiErrorMessage } from '../../../../shared/api/apiError';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { Dialog, DialogCancel, DialogPrimary } from '../../../../shared/ui/Dialog/Dialog';
import { PasswordInput } from '../../../../shared/ui/PasswordInput/PasswordInput';
import { changePassword } from '../../api/authApi';
import { useLogoutMutation } from '../../api/useLogoutMutation';
import { useTokenSignInMutation } from '../../api/useLoginMutation';
import { getApiFieldErrors } from '../../lib/getAuthErrorMessage';
import styles from './ChangePasswordDialog.module.css';

interface Values {
  currentPassword: string;
  password: string;
  confirm: string;
}

/** BE-140 `ChangePasswordDto.newPassword`: 8–72 belgi, UTF-8 da 72 baytgacha (bcrypt chegarasi). */
const MIN_LENGTH = 8;
const MAX_BYTES = 72;
const byteLength = (value: string) => new TextEncoder().encode(value).length;

/**
 * Birinchi kirish — o'z parolini o'rnatish (FE-107, BE-140 `mustChangePassword`). Hisobni superadmin vaqtinchalik parol
 * bilan ochgan (yoki parolni tiklagan): server parol almashtirilguncha `/auth/me`, shu so'rov va chiqishdan boshqa hamma
 * yo'lni 403 `PASSWORD_CHANGE_REQUIRED` bilan yopadi — shuning uchun oyna kabinet o'rnida (ProtectedRoute), yopilmaydi:
 * faqat «Chiqish» yoki yangi parol. Saqlash — `POST /auth/password/change {currentPassword, newPassword}`: boshqa
 * qurilmalar chiqadi, shu qurilma yangi sessiya oladi — qayta kirish shart emas, `/auth/me` yangilanib kabinet ochiladi
 * (sotuvchida keyin oferta oynasi). Chizilgan taxta yo'q — umumiy-profil «Parolni almashtirish» oynasi uslubida.
 */
export function ChangePasswordDialog() {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const [form] = Form.useForm<Values>();
  // Javob — yangi sessiya: token → store, `/auth/me` → `['auth', 'me']` (kirishdagidek). Kesh yangilangach oyna darhol
  // yo'qoladi (ProtectedRoute kabinetni ochadi) — shuning uchun «Parol saqlandi» server javobidan keyin shu yerda.
  const change = useTokenSignInMutation(async (body: Parameters<typeof changePassword>[0]) => {
    const result = await changePassword(body);
    void message.success(t('pwl.cp.saved'));
    return result;
  });
  const logout = useLogoutMutation();
  const busy = change.isPending || logout.isPending;

  const save = ({ currentPassword, password }: Values) => {
    if (busy) return;
    change.mutate({ currentPassword, newPassword: password }, {
      onError: (error) => {
        // Server matni o'zbekcha — maydon xatosi interfeys tilida.
        const fields = getApiFieldErrors(error);
        if (fields.some((item) => item.name === 'currentPassword')) form.setFields([{ name: 'currentPassword', errors: [t('pwl.cp.currentWrong')] }]);
        if (fields.some((item) => item.name === 'newPassword')) form.setFields([{ name: 'password', errors: [t('pwl.cp.same')] }]);
      },
    });
  };

  const fieldError = change.error ? getApiFieldErrors(change.error).some((item) => item.name === 'currentPassword' || item.name === 'newPassword') : false;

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
          <DialogPrimary onClick={() => form.submit()} saving={change.isPending} savingLabel={t('pwl.cp.saving')} shortcut={false}>{t('pwl.cp.save')}</DialogPrimary>
        </>
      }
    >
      <Form<Values> form={form} layout="vertical" requiredMark={false} onFinish={save} onValuesChange={() => change.reset()} className={styles.form}>
        <Form.Item
          name="currentPassword"
          label={t('pwl.cp.current')}
          extra={t('pwl.cp.currentHint')}
          rules={[{ required: true, message: t('pwl.cp.currentRequired') }]}
        >
          <PasswordInput autoComplete="current-password" autoFocus maxLength={255} spellCheck={false} />
        </Form.Item>
        <Form.Item
          name="password"
          label={t('pwl.cp.new')}
          extra={t('pwl.cp.hint')}
          dependencies={['currentPassword']}
          rules={[
            { required: true, message: t('pwl.cp.required') },
            { min: MIN_LENGTH, message: t('pwl.cp.min') },
            { validator: (_, value: string | undefined) => (!value || byteLength(value) <= MAX_BYTES ? Promise.resolve() : Promise.reject(new Error(t('pwl.cp.max')))) },
            ({ getFieldValue }) => ({
              validator: (_, value: string | undefined) => (!value || value !== getFieldValue('currentPassword') ? Promise.resolve() : Promise.reject(new Error(t('pwl.cp.same')))),
            }),
          ]}
        >
          <PasswordInput autoComplete="new-password" maxLength={MAX_BYTES} spellCheck={false} />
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
          <PasswordInput autoComplete="new-password" maxLength={MAX_BYTES} spellCheck={false} />
        </Form.Item>
        {/* Enter bilan yuborish (tugma oyna pastida, forma tashqarisida). */}
        <button type="submit" hidden aria-hidden tabIndex={-1} />
      </Form>
      {change.error && !fieldError ? (
        <p className={styles.error} role="alert">
          <CircleX aria-hidden />
          {`${t('pwl.cp.failed')}: ${getApiErrorMessage(change.error)}`}
        </p>
      ) : null}
      <p className={styles.note}>{t('pwl.cp.note')}</p>
    </Dialog>
  );
}
