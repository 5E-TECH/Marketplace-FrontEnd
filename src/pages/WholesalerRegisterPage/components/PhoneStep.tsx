import { Button, Form } from 'antd';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { verifyRegisterOtp } from '../../../features/sellerAuth/api/sellerAuthApi';
import { otpCodeDigits, pendingLoading } from '../../../features/sellerAuth/lib/fieldRules';
import { useCountdown } from '../../../features/sellerAuth/lib/useCountdown';
import { useOtpFlow } from '../../../features/sellerAuth/lib/useOtpFlow';
import { OtpBlockedPanel } from '../../../features/sellerAuth/ui/OtpBlockedPanel';
import { OtpCodeField } from '../../../features/sellerAuth/ui/OtpCodeField';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatUzPhone } from '../../../shared/lib/phone';
import { uzPhoneRules } from '../../../shared/lib/phoneRules';
import { AuthNotice } from '../../../shared/ui/AuthLayout/AuthNotice';
import formStyles from '../../../shared/ui/AuthLayout/authForm.module.css';
import { PhoneInput } from '../../../shared/ui/PhoneInput/PhoneInput';
import { ChangePhoneModal } from '../../RegisterPage/components/ChangePhoneModal';
import registerStyles from '../../RegisterPage/RegisterPage.module.css';

interface OtpValues {
  phone: string;
  code?: string;
}

const PHONE_ID = 'wc-register-phone';
const CODE_ID = 'wc-register-code';

/** Sarlavha, izoh va «raqam ro'yxatda» matni — YaTT operator ro'yxati (FE-57) o'z matnlarini beradi. */
export interface PhoneStepCopy {
  title: TranslationKey;
  lead: TranslationKey;
  hint: TranslationKey;
  exists: TranslationKey;
}

const WHOLESALER_COPY: PhoneStepCopy = { title: 'wc.reg.phoneTitle', lead: 'wc.reg.phoneLead', hint: 'wc.reg.phoneHint', exists: 'wc.reg.existsText' };

interface PhoneStepProps {
  /** Qoralamadagi yoki eskirgan tasdiqdagi raqam (`+998` siz). */
  initialPhone: string | null;
  onVerified: (registration: { token: string; phone: string }) => void;
  copy?: PhoneStepCopy;
}

/**
 * 1-qadam «Telefon» (optovik-royxat §1, BE-06): raqam → SMS kod (5 daqiqa) → bir martalik ro'yxat tokeni.
 * Raqam ro'yxatda bo'lsa — kirishga yo'naltiriladi. Oqim sotuvchi ro'yxati bilan bir xil (`useOtpFlow`).
 */
export function PhoneStep({ initialPhone, onVerified, copy = WHOLESALER_COPY }: PhoneStepProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [form] = Form.useForm<OtpValues>();
  const flow = useOtpFlow('REGISTER');
  const { state } = flow;
  const [changingPhone, setChangingPhone] = useState(false);
  const verify = useMutation({ mutationFn: ({ phone, code }: { phone: string; code: string }) => verifyRegisterOtp(`+998${phone}`, code) });
  const secondsLeft = useCountdown(state.phase === 'code' ? state.expiresAt : null);
  const expired = state.phase === 'code' && (secondsLeft === 0 || state.codeError?.kind === 'expired');

  const requestCode = (phone: string, resend = false) => {
    form.setFieldValue('code', undefined);
    void flow.requestCode(phone, { resend });
  };

  const handleFinish = (values: OtpValues) => {
    if (state.phase === 'phone') {
      requestCode(values.phone);
      return;
    }
    verify.mutate(
      { phone: state.phone, code: otpCodeDigits(values.code) },
      {
        onSuccess: ({ registrationToken }) => onVerified({ token: registrationToken, phone: state.phone }),
        onError: (error) => flow.handleVerifyError(error),
      },
    );
  };

  const enterOtherNumber = () => {
    flow.editPhone();
    form.setFieldValue('phone', '');
    window.requestAnimationFrame(() => document.getElementById(PHONE_ID)?.focus());
  };

  return (
    <>
      <Form<OtpValues>
        form={form}
        className={formStyles.form}
        layout="vertical"
        requiredMark={false}
        initialValues={{ phone: initialPhone ?? '' }}
        onFinish={handleFinish}
        onValuesChange={flow.clearErrors}
        size="large"
        aria-labelledby="wc-register-title"
      >
        {state.phase === 'blocked' ? (
          <>
            <div className={formStyles.lead}>
              <h1 id="wc-register-title" className={formStyles.title}>{t('otp.blockedRegisterTitle')}</h1>
              <p>{t('otp.blockedRegisterText')}</p>
            </div>
            <OtpBlockedPanel
              title={t('otp.blockedLoginTitle')}
              text={t('otp.blockedRegisterNote')}
              phone={state.phone}
              blockedUntil={state.blockedUntil}
              sending={flow.sending}
              onRequestNew={() => requestCode(state.phone)}
            />
          </>
        ) : state.phase === 'phone' ? (
          <>
            <div className={formStyles.lead}>
              <h1 id="wc-register-title" className={formStyles.title}>{t(copy.title)}</h1>
              <p>{t(copy.lead)}</p>
            </div>
            <div>
              <div className={formStyles.fieldHead}>
                <label htmlFor={PHONE_ID} className={formStyles.fieldLabel}>{t('auth.phone')}</label>
              </div>
              <Form.Item
                className={formStyles.field}
                name="phone"
                rules={uzPhoneRules(t)}
                validateTrigger={['onBlur', 'onSubmit']}
                validateStatus={state.phoneError ? 'error' : undefined}
                help={state.phoneError ? t('phone.operator') : undefined}
                extra={state.notice?.kind === 'exists' || state.notice?.kind === 'sendFailed' ? undefined : t(copy.hint)}
              >
                <PhoneInput size="large" id={PHONE_ID} autoFocus />
              </Form.Item>
            </div>

            {state.notice?.kind === 'exists' ? (
              <>
                <AuthNotice tone="info" title={t('register.existsTitle')} text={t(copy.exists, { phone: formatUzPhone(state.notice.phone) })} />
                <div className={formStyles.actions}>
                  <Button className={formStyles.submit} type="primary" block onClick={() => void navigate('/login', { state: { phone: state.phone } })}>
                    {t('register.toLogin')}
                  </Button>
                  <Button className={formStyles.secondary} block onClick={enterOtherNumber}>{t('register.otherNumber')}</Button>
                </div>
              </>
            ) : (
              <>
                {state.notice?.kind === 'sendFailed' ? <AuthNotice tone="danger" title={t('otp.sendFailedTitle')} text={t('otp.sendFailedText')} /> : null}
                {state.notice?.kind === 'error' ? <AuthNotice tone="danger" title={t('otp.sendFailedTitle')} text={state.notice.message} /> : null}
                <div className={formStyles.actions}>
                  <Button className={formStyles.submit} type="primary" htmlType="submit" block loading={pendingLoading(flow.sending)}>
                    {flow.sending ? t('otp.sending') : state.notice?.kind === 'sendFailed' ? t('otp.retry') : t('otp.getCode')}
                  </Button>
                  {flow.sending || state.notice ? null : <p className={formStyles.caption}>{t('otp.rules')}</p>}
                </div>
                {flow.sending ? null : (
                  <div className={formStyles.footer}>
                    <p>
                      {t('wc.reg.haveAccount')} <Link className={formStyles.link} to="/login">{t('wc.reg.login')}</Link>
                    </p>
                  </div>
                )}
              </>
            )}
          </>
        ) : (
          <>
            <div className={formStyles.lead}>
              <h1 id="wc-register-title" className={formStyles.title}>{t('register.codeTitle')}</h1>
              <p>
                <SentTo phone={state.phone} />{' '}
                <button type="button" className={formStyles.linkButton} onClick={() => setChangingPhone(true)}>
                  {t('register.changeNumber')}
                </button>
              </p>
            </div>
            {state.notice?.kind === 'resent' ? <AuthNotice tone="success" title={t('otp.resentTitle')} text={t('otp.resentText')} /> : null}
            <OtpCodeField
              id={CODE_ID}
              secondsLeft={secondsLeft}
              autoFocus
              error={
                expired
                  ? t('otp.expired')
                  : state.codeError?.kind === 'invalid'
                    ? t('otp.invalidRegister', { count: state.codeError.attemptsLeft })
                    : null
              }
            />
            {state.delayed && !expired ? (
              <>
                <AuthNotice tone="warning" title={t('otp.delayedTitle')} text={t('register.delayedText')} />
                <div className={registerStyles.checkNumber}>
                  <span className={registerStyles.checkNumberTitle}>{t('register.phoneCorrect')}</span>
                  <span className={registerStyles.checkNumberText}>
                    {formatUzPhone(state.phone)} ·{' '}
                    <button type="button" className={formStyles.linkButton} onClick={() => setChangingPhone(true)}>
                      {t('register.changeNumber')}
                    </button>
                  </span>
                </div>
              </>
            ) : null}
            {state.notice?.kind === 'sendFailed' ? <AuthNotice tone="danger" title={t('otp.sendFailedTitle')} text={t('otp.sendFailedText')} /> : null}
            {state.notice?.kind === 'error' ? <AuthNotice tone="danger" title={t('login.failedTitle')} text={state.notice.message} /> : null}
            <div className={formStyles.actions}>
              {expired ? (
                <Button className={formStyles.submit} type="primary" block loading={pendingLoading(flow.sending)} onClick={() => requestCode(state.phone, true)}>
                  {t('otp.newCode')}
                </Button>
              ) : (
                <Button className={formStyles.submit} type="primary" htmlType="submit" block loading={pendingLoading(verify.isPending)}>
                  {t('register.confirm')}
                </Button>
              )}
              {expired || state.delayed ? null : (
                <p className={formStyles.caption}>
                  {t('otp.notReceived')}{' '}
                  <button type="button" className={formStyles.linkButton} disabled={flow.sending} onClick={() => requestCode(state.phone, true)}>
                    {t('otp.resend')}
                  </button>
                </p>
              )}
            </div>
          </>
        )}
      </Form>

      <ChangePhoneModal
        open={changingPhone}
        currentPhone={state.phone}
        requestCode={(phone) => flow.requestCode(phone, { quiet: true })}
        onDone={() => {
          setChangingPhone(false);
          form.setFieldValue('code', undefined);
        }}
        onCancel={() => setChangingPhone(false)}
      />
    </>
  );
}

/** «Kod +998 99 214 36 58 raqamiga yuborildi.» — raqam qalin, ajratilmaydi. */
function SentTo({ phone }: { phone: string }) {
  const { t } = useTranslation();
  const [before, after] = t('register.codeSent', { phone: '\u0000' }).split('\u0000');
  return (
    <>
      {before}
      <strong>{formatUzPhone(phone).replaceAll(' ', ' ')}</strong>
      {after}
    </>
  );
}
