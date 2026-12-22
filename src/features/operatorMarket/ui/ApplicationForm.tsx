import { Button, Form, Input, type FormRule } from 'antd';
import { useState, type ReactNode } from 'react';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDate } from '../../../shared/lib/tashkentTime';
import { AuthNotice } from '../../../shared/ui/AuthLayout/AuthNotice';
import formStyles from '../../../shared/ui/AuthLayout/authForm.module.css';
import { DateInput } from '../../../shared/ui/DateInput/DateInput';
import styles from '../../wholesalerCabinet/ui/gate/gate.module.css';
import own from './operatorMarket.module.css';
import { BANK_NAME_MAX, CERTIFICATE_MAX, digitsOf, fieldProblem, groupDigits, NAME_MAX, type ApplicationValues } from '../lib/marketRules';

/** Serverning maydon xatosi (409 `PINFL_TAKEN` — JShShIR band) — maydon ostida. */
export type ApplicationFieldErrors = Partial<Record<keyof ApplicationValues, string>>;

interface ApplicationFormProps {
  initial: ApplicationValues;
  /** Sarlavha va izoh (ro'yxat 2-qadami yoki rad etilgan arizani tuzatish). */
  head: ReactNode;
  submitLabel: string;
  submitting?: boolean;
  serverErrors?: ApplicationFieldErrors;
  onChange?: (values: ApplicationValues) => void;
  onBack?: () => void;
  onSubmit: (values: ApplicationValues) => void;
}

const MESSAGES: Record<'required' | 'format' | 'future', TranslationKey> = {
  required: 'omk.form.required',
  format: 'omk.form.format',
  future: 'omk.form.future',
};

const FORMAT: Partial<Record<keyof ApplicationValues, TranslationKey>> = {
  pinfl: 'omk.form.pinflFormat',
  tin: 'omk.form.tinFormat',
  bankMfo: 'omk.form.mfoFormat',
  bankAccount: 'omk.form.accountFormat',
  certificateDate: 'omk.form.dateFormat',
};

/**
 * YaTT operator arizasi (ro'yxat 2-qadami va rad etilgandan keyin tuzatish): F.I.Sh., JShShIR, STIR, YaTT guvohnomasi,
 * bank rekvizitlari. Optovik rekvizitlari formasi kabi: maydondan chiqqanda va yuborishda tekshiriladi.
 */
export function ApplicationForm({ initial, head, submitLabel, submitting = false, serverErrors, onChange, onBack, onSubmit }: ApplicationFormProps) {
  const { t } = useTranslation();
  const [form] = Form.useForm<ApplicationValues>();
  const [errorCount, setErrorCount] = useState(0);
  const today = tashkentDate();

  const rule = (field: keyof ApplicationValues): FormRule => ({
    validator: (_, value: string | undefined) => {
      const problem = fieldProblem(field, value, today);
      if (!problem) return Promise.resolve();
      const key = problem === 'format' ? FORMAT[field] ?? MESSAGES.format : MESSAGES[problem];
      return Promise.reject(new Error(t(key)));
    },
  });

  const label = (text: TranslationKey) => (
    <span className={styles.labelRow}>
      <span>
        {t(text)}
        <span className={styles.required}> *</span>
      </span>
    </span>
  );

  const serverError = (field: keyof ApplicationValues) => (serverErrors?.[field] ? { validateStatus: 'error' as const, help: serverErrors[field] } : {});

  return (
    <Form<ApplicationValues>
      form={form}
      className={formStyles.form}
      layout="vertical"
      requiredMark={false}
      initialValues={initial}
      validateTrigger={['onBlur', 'onSubmit']}
      onValuesChange={(_, values) => {
        setErrorCount(0);
        onChange?.({ ...initial, ...values });
      }}
      onFinish={(values) => onSubmit({ ...initial, ...values })}
      onFinishFailed={({ errorFields }) => setErrorCount(errorFields.length)}
      aria-labelledby="omk-form-title"
      data-testid="operator-application-form"
    >
      {head}
      {errorCount > 1 ? <AuthNotice tone="danger" title={t('omk.form.errorsTitle', { count: errorCount })} text={t('omk.form.errorsText')} /> : null}

      <div className={own.pair}>
        <Form.Item className={styles.field} name="lastName" label={label('omk.form.lastName')} rules={[rule('lastName')]}>
          <Input className={styles.input} autoComplete="family-name" maxLength={NAME_MAX} />
        </Form.Item>
        <Form.Item className={styles.field} name="firstName" label={label('omk.form.firstName')} rules={[rule('firstName')]}>
          <Input className={styles.input} autoComplete="given-name" maxLength={NAME_MAX} />
        </Form.Item>
      </div>
      <Form.Item
        className={styles.field}
        name="pinfl"
        label={label('omk.form.pinfl')}
        rules={[rule('pinfl')]}
        normalize={(value: string) => digitsOf(value, 14)}
        extra={t('omk.form.pinflHint')}
        {...serverError('pinfl')}
      >
        <Input className={styles.input} inputMode="numeric" autoComplete="off" />
      </Form.Item>

      <div className={styles.bankHead}>
        <p className={styles.bankTitle}>{t('omk.form.ypTitle')}</p>
        <p className={styles.bankLead}>{t('omk.form.ypLead')}</p>
      </div>
      <Form.Item
        className={styles.field}
        name="tin"
        label={label('omk.form.tin')}
        rules={[rule('tin')]}
        normalize={(value: string) => digitsOf(value, 9)}
        extra={t('omk.form.tinHint')}
        {...serverError('tin')}
      >
        <Input className={styles.input} inputMode="numeric" autoComplete="off" />
      </Form.Item>
      <div className={own.pair}>
        <Form.Item className={styles.field} name="certificateNumber" label={label('omk.form.certificate')} rules={[rule('certificateNumber')]}>
          <Input className={styles.input} autoComplete="off" maxLength={CERTIFICATE_MAX} />
        </Form.Item>
        <Form.Item
          className={styles.field}
          name="certificateDate"
          label={label('omk.form.certificateDate')}
          rules={[rule('certificateDate')]}
          getValueFromEvent={(value: string | null) => value ?? ''}
        >
          <DateInput className={styles.input} max={today} aria-label={t('omk.form.certificateDate')} />
        </Form.Item>
      </div>

      <div className={styles.bankHead}>
        <p className={styles.bankTitle}>{t('omk.form.bankTitle')}</p>
        <p className={styles.bankLead}>{t('omk.form.bankLead')}</p>
      </div>
      <Form.Item className={styles.field} name="bankName" label={label('omk.form.bank')} rules={[rule('bankName')]}>
        <Input className={styles.input} maxLength={BANK_NAME_MAX} />
      </Form.Item>
      <div className={styles.mfoRow}>
        <Form.Item
          className={styles.field}
          name="bankMfo"
          label={label('omk.form.mfo')}
          rules={[rule('bankMfo')]}
          normalize={(value: string) => digitsOf(value, 5)}
        >
          <Input className={styles.input} inputMode="numeric" autoComplete="off" />
        </Form.Item>
        <Form.Item
          className={styles.field}
          name="bankAccount"
          label={label('omk.form.account')}
          rules={[rule('bankAccount')]}
          normalize={(value: string) => groupDigits(value)}
          extra={t('omk.form.accountHint')}
        >
          <Input className={styles.input} inputMode="numeric" autoComplete="off" />
        </Form.Item>
      </div>

      <div className={formStyles.actions}>
        <div className={styles.buttons}>
          {onBack ? <Button onClick={onBack} disabled={submitting}>{t('omk.back')}</Button> : null}
          <Button type="primary" htmlType="submit" className={formStyles.submit} loading={submitting} data-testid="operator-application-submit">{submitLabel}</Button>
        </div>
      </div>
    </Form>
  );
}
