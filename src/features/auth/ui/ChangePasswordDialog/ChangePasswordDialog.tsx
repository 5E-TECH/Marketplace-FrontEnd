import { useQueryClient } from '@tanstack/react-query';
import { App, Form } from 'antd';
import { CircleX, KeyRound } from 'lucide-react';
import { getApiErrorCode, getApiErrorMessage, getApiErrorStatus, isSessionEnded } from '../../../../shared/api/apiError';
import type { TranslationKey } from '../../../../shared/i18n/translations';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { Dialog, DialogCancel, DialogPrimary } from '../../../../shared/ui/Dialog/Dialog';
import { PasswordInput } from '../../../../shared/ui/PasswordInput/PasswordInput';
import { changePassword } from '../../api/authApi';
import { authSessionKey } from '../../api/authQueries';
import { markSmsLogin } from '../../api/loginMethods';
import { useLogoutMutation } from '../../api/useLogoutMutation';
import { useTokenSignInMutation } from '../../api/useLoginMutation';
import { getApiFieldErrors } from '../../lib/getAuthErrorMessage';
import { passwordRetryMinutes } from '../../lib/ownPassword';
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

/** Oyna matnlari: birinchi kirish (vaqtinchalik parol) yoki profil (hozirgi parol). Qoidalar va xatolar ikkalasida bir xil. */
const TEXT = {
  temporary: {
    title: 'pwl.cp.title', sub: 'pwl.cp.sub', current: 'pwl.cp.current', currentHint: 'pwl.cp.currentHint', currentRequired: 'pwl.cp.currentRequired',
    currentWrong: 'pwl.cp.currentWrong', same: 'pwl.cp.same', confirm: 'pwl.cp.confirm', save: 'pwl.cp.save', saved: 'pwl.cp.saved',
  },
  profile: {
    title: 'pwl.pc.title', sub: 'pwl.pc.sub', current: 'pwl.pc.current', currentHint: null, currentRequired: 'pwl.pc.currentRequired',
    currentWrong: 'pwl.pc.currentWrong', same: 'pwl.pc.same', confirm: 'pwl.pc.confirm', save: 'pwl.pc.save', saved: 'pwl.pc.saved',
  },
} as const satisfies Record<string, Record<string, TranslationKey | null>>;

interface ChangePasswordDialogProps {
  /**
   * Profildan («Parolni almashtirish», backend #238 — parol faqat hozirgi parol bilan): oyna yopiladi, saqlangach shu
   * funksiya chaqiriladi. Berilmasa — birinchi kirish: vaqtinchalik parol, oyna yopilmaydi (faqat «Chiqish»).
   */
  onClose?: () => void;
}

/**
 * O'z parolini almashtirish — `POST /auth/password/change {currentPassword, newPassword}`: boshqa qurilmalar chiqadi, shu
 * qurilma yangi sessiya oladi — qayta kirish shart emas, `/auth/me` yangilanadi.
 *
 * Birinchi kirish (FE-107, BE-140 `mustChangePassword`): hisobni superadmin vaqtinchalik parol bilan ochgan (yoki parolni
 * tiklagan) — server parol almashtirilguncha `/auth/me`, shu so'rov va chiqishdan boshqa hamma yo'lni 403
 * `PASSWORD_CHANGE_REQUIRED` bilan yopadi, shuning uchun oyna kabinet o'rnida (ProtectedRoute), yopilmaydi; keyin
 * (sotuvchida) oferta oynasi. Profilda («Mening profilim», sotuvchi va optovik profili) — oddiy oyna, «Bekor qilish» bilan.
 *
 * Xatolar: hozirgi parol noto'g'ri yoki yangisi bir xil — maydonda; 429 (10 xato → 15 daqiqa) — kutish vaqti bilan; 409
 * `SMS_LOGIN_ENABLED` — SMS kod yoqilgan, parol ishlatilmaydi (rejim keshi yangilanadi); 401 (masalan 2FA siz ochilgan
 * sessiya) — umumiy «Sessiya tugadi» oqimi (httpClient), bu yerda alohida xabar yo'q. Chizilgan taxta yo'q — umumiy-profil
 * «Parolni almashtirish» oynasi uslubida.
 */
export function ChangePasswordDialog({ onClose }: ChangePasswordDialogProps = {}) {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<Values>();
  const profile = onClose !== undefined;
  const text = TEXT[profile ? 'profile' : 'temporary'];
  // Javob — yangi sessiya: token → store, `/auth/me` → `['auth', 'me']` (kirishdagidek). Birinchi kirishda kesh yangilangach
  // oyna darhol yo'qoladi (ProtectedRoute kabinetni ochadi) — shuning uchun «Parol saqlandi» server javobidan keyin shu yerda.
  const change = useTokenSignInMutation(async (body: Parameters<typeof changePassword>[0]) => {
    const result = await changePassword(body);
    void message.success(t(text.saved));
    return result;
  });
  const logout = useLogoutMutation();
  const busy = change.isPending || logout.isPending;

  const save = ({ currentPassword, password }: Values) => {
    if (busy) return;
    change.mutate({ currentPassword, newPassword: password }, {
      onSuccess: () => {
        // Boshqa qurilmalardagi sessiyalar server tomonida yopildi — «Faol sessiyalar» ro'yxati yangilansin.
        void queryClient.invalidateQueries({ queryKey: authSessionKey });
        onClose?.();
      },
      onError: (error) => {
        // Server matni o'zbekcha — maydon xatosi interfeys tilida.
        const fields = getApiFieldErrors(error);
        if (fields.some((item) => item.name === 'currentPassword')) form.setFields([{ name: 'currentPassword', errors: [t(text.currentWrong)] }]);
        if (fields.some((item) => item.name === 'newPassword')) form.setFields([{ name: 'password', errors: [t(text.same)] }]);
        // Server: SMS kod yoqilgan — sotuvchi, optovik va YaTT operatorda parol ishlatilmaydi; sahifalar rejimni yangilaydi.
        if (getApiErrorCode(error) === 'SMS_LOGIN_ENABLED') markSmsLogin(queryClient, true);
      },
    });
  };

  const failure = change.error;
  const fieldError = failure ? getApiFieldErrors(failure).some((item) => item.name === 'currentPassword' || item.name === 'newPassword') : false;
  const failureText = (error: Error): string => {
    if (getApiErrorStatus(error) === 429) {
      const minutes = passwordRetryMinutes(error);
      return minutes === null ? t('pwl.pc.tooManySoon') : t('pwl.pc.tooMany', { minutes });
    }
    if (getApiErrorCode(error) === 'SMS_LOGIN_ENABLED') return t('pwl.pc.smsOn');
    return `${t('pwl.cp.failed')}: ${getApiErrorMessage(error)}`;
  };
  const alert = failure && !fieldError && !isSessionEnded(failure) ? failureText(failure) : null;
  const close = () => {
    if (!busy) onClose?.();
  };

  return (
    <Dialog
      open
      title={t(text.title)}
      description={t(text.sub)}
      icon={<KeyRound />}
      width={480}
      locked={profile ? busy : true}
      closeButton={profile}
      onClose={close}
      testId={profile ? 'profile-change-password' : 'change-password'}
      footer={
        <>
          {profile ? (
            <DialogCancel onClick={close} disabled={busy}>{t('pwl.pc.cancel')}</DialogCancel>
          ) : (
            <DialogCancel onClick={() => logout.mutate()} disabled={busy}>{t('pwl.cp.signOut')}</DialogCancel>
          )}
          <DialogPrimary onClick={() => form.submit()} saving={change.isPending} savingLabel={t('pwl.cp.saving')} shortcut={false}>{t(text.save)}</DialogPrimary>
        </>
      }
    >
      <Form<Values> form={form} layout="vertical" requiredMark={false} onFinish={save} onValuesChange={() => change.reset()} className={styles.form}>
        <Form.Item
          name="currentPassword"
          label={t(text.current)}
          extra={text.currentHint ? t(text.currentHint) : undefined}
          rules={[{ required: true, message: t(text.currentRequired) }]}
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
              validator: (_, value: string | undefined) => (!value || value !== getFieldValue('currentPassword') ? Promise.resolve() : Promise.reject(new Error(t(text.same)))),
            }),
          ]}
        >
          <PasswordInput autoComplete="new-password" maxLength={MAX_BYTES} spellCheck={false} />
        </Form.Item>
        <Form.Item
          name="confirm"
          label={t(text.confirm)}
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
      {alert ? (
        <p className={styles.error} role="alert">
          <CircleX aria-hidden />
          {alert}
        </p>
      ) : null}
      <p className={styles.note}>{t('pwl.cp.note')}</p>
    </Dialog>
  );
}
