import { Button, Form, type FormInstance } from 'antd';
import { CircleAlert, TriangleAlert } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { AccountLock } from '../../../../features/auth/lib/accountLock';
import { LoginLockCard } from '../../../../features/auth/ui/AccountLock/LoginLockCard';
import { AuthNotice } from '../../../../shared/ui/AuthLayout/AuthNotice';
import { PasswordInput } from '../../../../shared/ui/PasswordInput/PasswordInput';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import styles from '../../../../shared/ui/AuthLayout/authForm.module.css';
import { PhoneInput } from '../../../../shared/ui/PhoneInput/PhoneInput';

export interface LoginFormValues {
  phone: string;
  password: string;
}

/** Forma ostidagi holat bloki: 429 — ogohlantirish, server/tarmoq — xato. */
export interface LoginNotice {
  tone: 'warning' | 'danger';
  title: string;
  text: string;
}

interface LoginFormProps {
  form: FormInstance<LoginFormValues>;
  isSubmitting: boolean;
  notice: LoginNotice | null;
  onSubmit: (values: LoginFormValues) => void;
  onChange: () => void;
  /** «Kim sifatida kirasiz» tanlovi — sarlavha ostida (FE-04). */
  roleSwitch?: ReactNode;
  /** Parol to'g'ri, hisob yopiq (umumiy-kirish 12): maydonlar o'rnida sabab va «Boshqa hisob bilan kirish». */
  lock?: AccountLock | null;
  onOtherAccount?: () => void;
  /**
   * Kim kiradi: `staff` — platforma xodimi (sukut); `seller` — sotuvchi va optovik SMS kod bilan kirish o'chiq rejimda
   * (FE-107): «Parolni unutdingizmi?» va forma ostidagi izoh ularga mos.
   */
  audience?: 'staff' | 'seller';
  /** Mahalliy 9 raqam: SMS shaklidan parol shakliga o'tganda kiritilgan raqam saqlanadi. */
  initialPhone?: string;
}

const PHONE_NUMBER_PATTERN = /^\d{9}$/;
const PASSWORD_ID = 'staff-login-password';
const FORGOT_ID = 'staff-login-forgot';

/** Platforma xodimi: telefon raqami va parol (umumiy-kirish §3). */
export function LoginForm({ form, isSubmitting, notice, onSubmit, onChange, roleSwitch, lock, onOtherAccount, audience = 'staff', initialPhone }: LoginFormProps) {
  const { t } = useTranslation();
  // «Parolni unutdingizmi?» (umumiy-kirish 10): o'zi tiklash yo'q — parolni admin yoki nazoratchi yangilaydi,
  // tugma shuni parol ostida aytadi; ikkinchi bosish yopadi.
  const [forgotOpen, setForgotOpen] = useState(false);
  if (lock) {
    return (
      <section className={styles.form} aria-labelledby="login-title">
        <h1 id="login-title" className={styles.title}>{t('login.title')}</h1>
        {roleSwitch}
        <LoginLockCard lock={lock} />
        <Button className={styles.submit} size="large" block onClick={onOtherAccount}>{t('lock.login.other')}</Button>
      </section>
    );
  }
  return (
    <Form<LoginFormValues>
      form={form}
      className={styles.form}
      layout="vertical"
      requiredMark={false}
      onFinish={onSubmit}
      onValuesChange={onChange}
      initialValues={initialPhone ? { phone: initialPhone } : undefined}
      size="large"
      aria-labelledby="login-title"
      data-audience={audience}
    >
      <h1 id="login-title" className={styles.title}>{t('login.title')}</h1>
      {roleSwitch}

      <Form.Item
        className={styles.field}
        label={t('auth.phone')}
        name="phone"
        rules={[
          { required: true, message: t('auth.phoneRequired') },
          { pattern: PHONE_NUMBER_PATTERN, message: t('auth.phoneNineDigits') },
        ]}
      >
        <PhoneInput size="large" />
      </Form.Item>

      <div>
        {/* Yorliq qatori: chapda «Parol», o'ngda «Parolni unutdingizmi?» (umumiy-kirish §3). */}
        <div className={styles.fieldHead}>
          <label htmlFor={PASSWORD_ID} className={styles.fieldLabel}>{t('auth.password')}</label>
          <button
            type="button"
            className={styles.linkButton}
            aria-expanded={forgotOpen}
            aria-controls={forgotOpen ? FORGOT_ID : undefined}
            onClick={() => setForgotOpen((open) => !open)}
          >
            {t('login.forgot')}
          </button>
        </div>
        <Form.Item
          className={styles.field}
          name="password"
          rules={[
            { required: true, message: t('auth.passwordRequired') },
            { max: 128, message: t('auth.passwordMax') },
          ]}
        >
          <PasswordInput id={PASSWORD_ID} className={styles.password} autoComplete="current-password" maxLength={128} spellCheck={false} />
        </Form.Item>
      </div>

      {forgotOpen ? <AuthNotice id={FORGOT_ID} tone="info" title={t('login.forgot')} text={t(audience === 'seller' ? 'pwl.forgotText' : 'login.forgotText')} /> : null}

      {notice ? (
        <div className={notice.tone === 'warning' ? styles.warning : styles.danger} role="alert">
          {notice.tone === 'warning' ? <TriangleAlert aria-hidden /> : <CircleAlert aria-hidden />}
          <div>
            <p className={styles.noticeTitle}>{notice.title}</p>
            <p className={styles.noticeText}>{notice.text}</p>
          </div>
        </div>
      ) : null}

      <Button className={styles.submit} type="primary" htmlType="submit" loading={isSubmitting} block>
        {t('auth.login')}
      </Button>

      <p className={styles.hint}>{t(audience === 'seller' ? 'pwl.sellerHint' : 'login.staffHint')}</p>
    </Form>
  );
}
