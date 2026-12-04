import { Button, Form, Input, type FormRule } from 'antd';
import { CircleCheck } from 'lucide-react';
import { useState } from 'react';
import type { TranslationKey } from '../../../../shared/i18n/translations';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { formatUzPhone } from '../../../../shared/lib/phone';
import { tashkentClock, tashkentDate, tashkentDateTime } from '../../../../shared/lib/tashkentTime';
import { AuthNotice } from '../../../../shared/ui/AuthLayout/AuthNotice';
import formStyles from '../../../../shared/ui/AuthLayout/authForm.module.css';
import { digitsOnly, groupAccount, type CompanyValues, type LegalType } from '../../lib/registerDraft';
import styles from './gate.module.css';

interface CompanyStepProps {
  initial: CompanyValues;
  /** Tasdiqlangan raqam (`+998` siz) — lead matnida; null — «Raqamingiz tasdiqlandi». */
  phone: string | null;
  /** Qoralama tiklandi (sahifa qayta ochildi) — vaqti; «Boshidan to‘ldirish». */
  restoredAt: number | null;
  savedAt: number | null;
  onRestart: () => void;
  onChange: (values: CompanyValues) => void;
  onBack: () => void;
  onSubmit: (values: CompanyValues) => void;
  /** Rad etilgan arizani tuzatish: STIR xato (409) — maydon ostida. */
  tinError?: string | null;
}

const TYPES: ReadonlyArray<{ value: LegalType; title: TranslationKey; hint: TranslationKey }> = [
  { value: 'LEGAL_ENTITY', title: 'wc.reg.legalEntity', hint: 'wc.reg.legalEntityHint' },
  { value: 'SOLE_PROPRIETOR', title: 'wc.reg.soleProprietor', hint: 'wc.reg.soleProprietorHint' },
];

/**
 * 2-qadam «Kompaniya va bank rekvizitlari» (optovik-royxat): tur tanlanmaguncha maydonlar yopiq; STIR 9, MFO 5,
 * hisob 20 raqam — maydondan chiqqanda va «Davom etish»da tekshiriladi. Har o'zgarish qoralamaga yoziladi.
 */
export function CompanyStep({ initial, phone, restoredAt, savedAt, onRestart, onChange, onBack, onSubmit, tinError }: CompanyStepProps) {
  const { t } = useTranslation();
  const [form] = Form.useForm<CompanyValues>();
  const legalType = Form.useWatch('legalType', form) ?? initial.legalType;
  const name = Form.useWatch('name', form) ?? initial.name;
  const [errorCount, setErrorCount] = useState(0);
  const sole = legalType === 'SOLE_PROPRIETOR';

  const required: FormRule = { required: true, whitespace: true, message: t('wc.reg.required') };
  const digits = (count: number, message: TranslationKey): FormRule => ({
    validator: (_, value: string | undefined) => (!value || digitsOnly(value, 99).length === count ? Promise.resolve() : Promise.reject(new Error(t(message)))),
  });

  const label = (text: TranslationKey, mandatory: boolean, optional = false) => (
    <span className={styles.labelRow}>
      <span>
        {t(text)}
        {mandatory ? <span className={styles.required}> *</span> : null}
      </span>
      {optional ? <span className={styles.optional}>{t('wc.reg.optional')}</span> : null}
    </span>
  );

  const restoredLabel = restoredAt
    ? tashkentDate(restoredAt) === tashkentDate()
      ? t('wc.reg.draftWhenToday', { time: tashkentClock(restoredAt) })
      : t('wc.reg.draftWhenDate', { date: tashkentDateTime(restoredAt) })
    : '';

  return (
    <Form<CompanyValues>
      form={form}
      className={formStyles.form}
      layout="vertical"
      requiredMark={false}
      initialValues={initial}
      validateTrigger={['onBlur', 'onSubmit']}
      onValuesChange={(_, values) => {
        setErrorCount(0);
        onChange({ ...initial, ...values });
      }}
      onFinish={(values) => onSubmit({ ...initial, ...values })}
      onFinishFailed={({ errorFields }) => setErrorCount(errorFields.length)}
      aria-labelledby="wc-company-title"
    >
      <div className={formStyles.lead}>
        <h1 id="wc-company-title" className={formStyles.title}>{t('wc.reg.companyTitle')}</h1>
        <p>
          {phone ? (
            <PhoneLead phone={phone} />
          ) : (
            t('wc.reg.companyLeadNoPhone')
          )}
        </p>
      </div>

      {errorCount > 1 ? <AuthNotice tone="danger" title={t('wc.reg.errorsTitle', { count: errorCount })} text={t('wc.reg.errorsText')} /> : null}
      {restoredAt ? (
        <AuthNotice tone="info" title={t('wc.reg.draftRestoredTitle')} text={t('wc.reg.draftRestoredText', { when: restoredLabel })}>
          <button type="button" className={formStyles.linkButton} onClick={onRestart}>{t('wc.reg.draftRestart')}</button>
        </AuthNotice>
      ) : null}

      <Form.Item name="legalType" noStyle>
        <LegalTypeField />
      </Form.Item>

      {legalType ? (
        <>
          <Form.Item
            className={styles.field}
            name="name"
            label={label(sole ? 'wc.reg.fullName' : 'wc.reg.companyName', true)}
            rules={[required]}
            extra={sole ? (name?.trim() ? t('wc.reg.fullNameHint', { name: name.trim() }) : t('wc.reg.fullNameHintEmpty')) : undefined}
          >
            <Input className={styles.input} autoComplete={sole ? 'name' : 'organization'} maxLength={200} />
          </Form.Item>
          <Form.Item
            className={styles.field}
            name="tin"
            label={label('wc.reg.tin', true)}
            rules={[required, digits(9, 'wc.reg.tinFormat')]}
            normalize={(value: string) => digitsOnly(value, 9)}
            extra={t(sole ? 'wc.reg.tinHintSole' : 'wc.reg.tinHint')}
            validateStatus={tinError ? 'error' : undefined}
            help={tinError ?? undefined}
          >
            <Input className={styles.input} inputMode="numeric" autoComplete="off" />
          </Form.Item>
          {sole ? null : (
            <Form.Item className={styles.field} name="directorName" label={label('wc.reg.director', true)} rules={[required]}>
              <Input className={styles.input} autoComplete="name" maxLength={200} />
            </Form.Item>
          )}
          <Form.Item
            className={styles.field}
            name="address"
            label={label(sole ? 'wc.reg.addressSole' : 'wc.reg.address', false)}
            extra={sole ? t('wc.reg.addressSoleHint') : undefined}
          >
            <Input className={styles.input} autoComplete="street-address" maxLength={300} />
          </Form.Item>
          <Form.Item className={styles.field} name="description" label={label('wc.reg.description', false, true)}>
            <Input className={styles.input} maxLength={300} />
          </Form.Item>

          <div className={styles.bankHead}>
            <p className={styles.bankTitle}>{t('wc.reg.bankTitle')}</p>
            <p className={styles.bankLead}>{t('wc.reg.bankLead')}</p>
          </div>
          <Form.Item className={styles.field} name="bankName" label={label('wc.reg.bank', true)} rules={[required]}>
            <Input className={styles.input} maxLength={200} />
          </Form.Item>
          <div className={styles.mfoRow}>
            <Form.Item
              className={styles.field}
              name="bankMfo"
              label={label('wc.reg.mfo', true)}
              rules={[required, digits(5, 'wc.reg.mfoFormat')]}
              normalize={(value: string) => digitsOnly(value, 5)}
              extra={t('wc.reg.mfoHint')}
            >
              <Input className={styles.input} inputMode="numeric" autoComplete="off" />
            </Form.Item>
            <Form.Item
              className={styles.field}
              name="bankAccount"
              label={label('wc.reg.account', true)}
              rules={[required, digits(20, 'wc.reg.accountFormat')]}
              normalize={(value: string) => groupAccount(value)}
              extra={t('wc.reg.accountHint')}
            >
              <Input className={styles.input} inputMode="numeric" autoComplete="off" />
            </Form.Item>
          </div>
        </>
      ) : (
        <p className={styles.chooseHint}>{t('wc.reg.chooseType')}</p>
      )}

      <div className={formStyles.actions}>
        <div className={styles.buttons}>
          <Button onClick={onBack}>{t('wc.reg.back')}</Button>
          <Button type="primary" htmlType="submit" className={formStyles.submit} disabled={!legalType}>{t('wc.reg.continue')}</Button>
        </div>
        {legalType && savedAt ? (
          <p className={styles.draftNote}>
            <CircleCheck size={16} aria-hidden />
            <span>{t('wc.reg.draftSaved', { time: tashkentClock(savedAt) })}</span>
          </p>
        ) : null}
      </div>
    </Form>
  );
}

/** «… Tasdiqlangan raqam: <b>+998 99 214 36 58</b>.» */
function PhoneLead({ phone }: { phone: string }) {
  const { t } = useTranslation();
  const [before, after] = t('wc.reg.companyLead', { phone: '\u0000' }).split('\u0000');
  return (
    <>
      {before}
      <strong className={styles.phoneStrong}>{formatUzPhone(phone).replaceAll(' ', ' ')}</strong>
      {after}
    </>
  );
}

/** «Kim sifatida ishlaysiz» — ikki karta-radio (64 px). */
function LegalTypeField({ value, onChange }: { value?: LegalType; onChange?: (value: LegalType) => void }) {
  const { t } = useTranslation();
  return (
    <fieldset className={styles.fieldset}>
      <legend className={styles.legend}>
        {t('wc.reg.legalType')}
        <span className={styles.required}> *</span>
      </legend>
      <div className={styles.typeGrid}>
        {TYPES.map((type) => (
          <label key={type.value} className={styles.typeCard} data-checked={value === type.value}>
            <input type="radio" name="wc-legal-type" value={type.value} checked={value === type.value} onChange={() => onChange?.(type.value)} />
            <span className={styles.radio} aria-hidden />
            <span className={styles.typeText}>
              <span className={styles.typeTitle}>{t(type.title)}</span>
              <span className={styles.typeHint}>{t(type.hint)}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
