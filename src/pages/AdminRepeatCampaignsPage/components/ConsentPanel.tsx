import { App } from 'antd';
import { CircleAlert, CircleCheck, CircleSlash, CircleX, Search, ShieldOff } from 'lucide-react';
import { useId, useState } from 'react';
import { useMarketingConsentQuery, useRevokeConsentMutation } from '../../../features/repeatPurchase/api/repeatPurchaseApi';
import { REVOKE_NOTE_MAX, consentPhone } from '../../../features/repeatPurchase/lib/repeatPurchaseRules';
import type { MarketingConsent } from '../../../features/repeatPurchase/model/repeatPurchaseTypes';
import { FraudErrorBlock } from '../../../features/adminFraud/ui/FraudStates';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatUzPhone } from '../../../shared/lib/phone';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { PhoneInput } from '../../../shared/ui/PhoneInput/PhoneInput';
import b from '../../AdminBroadcastsPage/AdminBroadcastsPage.module.css';
import list from '../../AdminSellersPage/AdminSellersPage.module.css';
import styles from '../AdminRepeatCampaignsPage.module.css';

type ConsentView = 'GRANTED' | 'REVOKED' | 'NONE';
const VIEW_ICON = { GRANTED: CircleCheck, REVOKED: CircleX, NONE: CircleSlash } as const;

/**
 * «Mijoz reklama roziligi» (SAYT-4, BE-108 — real): raqam bo'yicha holat, matn versiyasi, manba va tarix
 * (`GET /admin/marketing-consents?phone`); mijoz so'rasa — izoh bilan bekor qilish (`POST …/revoke`). Kampaniya
 * qabul qiluvchilari shu rozilikdan olinadi — bekor qilingan raqam keyingi ko'rib chiqishda chiqarilganlar sonida.
 */
export function ConsentPanel() {
  const { t } = useTranslation();
  const ids = useId();
  const [local, setLocal] = useState('');
  const [phone, setPhone] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const query = useMarketingConsentQuery(phone);
  const valid = consentPhone(local);
  const consent = query.data && query.data.phone === phone ? query.data : null;

  const check = () => {
    setTried(true);
    if (!valid) return;
    if (valid === phone) void query.refetch();
    setPhone(valid);
  };

  let result = null;
  if (phone && query.isPending) result = <div className={list.loading} role="status" aria-label={t('rp.loading')}><span /><span /></div>;
  else if (phone && query.isError) {
    result = <FraudErrorBlock title={t('rp.cons.error')} text={getApiErrorMessage(query.error)} error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} testId="repeat-consent-error" />;
  } else if (consent) result = <ConsentResult consent={consent} onRevoke={() => setRevoking(true)} />;

  return (
    <section className={b.card} aria-labelledby="repeat-consent-title" data-testid="repeat-consent">
      <div className={b.cardHead}>
        <div className={b.cardHeadText}>
          <h2 id="repeat-consent-title" className={b.title}>{t('rp.cons.title')}</h2>
          <p className={b.desc}>{t('rp.cons.sub')}</p>
        </div>
      </div>
      <form className={styles.consentForm} onSubmit={(event) => { event.preventDefault(); check(); }} noValidate>
        <div className={`${b.field} ${styles.consentPhone}`}>
          <label htmlFor={`${ids}-phone`} className={b.visuallyHidden}>{t('rp.cons.phone')}</label>
          <PhoneInput id={`${ids}-phone`} value={local} onChange={setLocal} status={tried && !valid ? 'error' : undefined} aria-invalid={(tried && !valid) || undefined} data-testid="repeat-consent-phone" />
          {tried && !valid ? <p className={b.error} role="alert"><CircleAlert aria-hidden />{t('rp.cons.phoneError')}</p> : null}
        </div>
        <button type="submit" className={`${b.button} ${b.secondary}`} disabled={Boolean(phone) && query.isFetching} data-testid="repeat-consent-check">
          <Search aria-hidden />{t('rp.cons.check')}
        </button>
      </form>
      {result}
      {revoking && consent ? <RevokeDialog consent={consent} onClose={() => setRevoking(false)} /> : null}
    </section>
  );
}

function ConsentResult({ consent, onRevoke }: { consent: MarketingConsent; onRevoke: () => void }) {
  const { t } = useTranslation();
  const view: ConsentView = consent.status ?? 'NONE';
  const Icon = VIEW_ICON[view];
  const text = view === 'GRANTED' ? t('rp.cons.grantedText') : view === 'REVOKED' ? t('rp.cons.revokedText') : t('rp.cons.noneText');
  return (
    <div className={styles.consentResult} data-testid="repeat-consent-result" data-status={view}>
      <div className={styles.consentHead}>
        <span className={styles.consentPhoneText}>{formatUzPhone(consent.phone)}</span>
        <span className={styles.consentStatus} data-status={view} data-testid="repeat-consent-status"><Icon aria-hidden />{t(`rp.cons.status.${view}`)}</span>
      </div>
      <p className={b.hint}>{text}</p>
      {consent.status ? (
        <dl className={b.summary}>
          {consent.source ? <div><dt>{t('rp.cons.source')}</dt><dd>{t(`rp.src.${consent.source}`)}</dd></div> : null}
          {consent.textVersion ? <div><dt>{t('rp.cons.version')}</dt><dd>{consent.textVersion}</dd></div> : null}
          {consent.grantedAt ? <div><dt>{t('rp.cons.grantedAt')}</dt><dd>{tashkentDateTime(consent.grantedAt)}</dd></div> : null}
          {consent.revokedAt ? <div><dt>{t('rp.cons.revokedAt')}</dt><dd>{tashkentDateTime(consent.revokedAt)}</dd></div> : null}
        </dl>
      ) : null}
      {consent.history.length ? (
        <div className={b.field}>
          <span className={b.fieldLabel}>{t('rp.cons.history')}</span>
          {/* Backend tarixni yangisidan eskisiga beradi (createdAt DESC) — tartib o'zgartirilmaydi */}
          <ul className={styles.history} data-testid="repeat-consent-history">
            {consent.history.map((event, index) => (
              <li key={`${event.at}-${String(index)}`} data-status={event.status}>
                <span className={styles.historyTop}>
                  <span>{t(`rp.cons.event.${event.status}`)} · {t(`rp.src.${event.source}`)}</span>
                  <time dateTime={event.at}>{tashkentDateTime(event.at)}</time>
                </span>
                {event.note ? <span className={styles.historySub}>{event.note}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {consent.status === 'GRANTED' ? (
        <div>
          <button type="button" className={`${b.button} ${b.secondary}`} onClick={onRevoke} data-testid="repeat-consent-revoke">
            <ShieldOff aria-hidden />{t('rp.cons.revoke')}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function RevokeDialog({ consent, onClose }: { consent: MarketingConsent; onClose: () => void }) {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const ids = useId();
  const revoke = useRevokeConsentMutation();
  const [note, setNote] = useState('');
  const trimmed = note.trim();
  const tooLong = trimmed.length > REVOKE_NOTE_MAX;

  const submit = () => {
    if (tooLong) return;
    revoke.mutate({ phone: consent.phone, ...(trimmed ? { note: trimmed } : {}) }, {
      onSuccess: () => {
        void message.success(t('rp.cons.revokeDone'));
        onClose();
      },
    });
  };

  return (
    <Dialog
      open
      title={t('rp.cons.revokeTitle')}
      description={t('rp.cons.revokeDesc', { phone: formatUzPhone(consent.phone) })}
      icon={<ShieldOff />}
      tone="danger"
      locked={revoke.isPending}
      onClose={onClose}
      testId="repeat-revoke-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={revoke.isPending}>{t('rp.cons.close')}</DialogCancel>
          <DialogPrimary danger shortcut={false} saving={revoke.isPending} disabled={tooLong} onClick={submit}>{t('rp.cons.revokeConfirm')}</DialogPrimary>
        </>
      )}
    >
      <div className={b.dialogForm}>
        <div className={b.field}>
          <div className={b.fieldHead}>
            <label htmlFor={`${ids}-note`} className={b.fieldLabel}>{t('rp.cons.note')} <span>· {t('rp.form.optional')}</span></label>
            <span className={b.counter} data-over={tooLong || undefined}>{t('rp.form.counter', { count: trimmed.length, max: REVOKE_NOTE_MAX })}</span>
          </div>
          <textarea
            id={`${ids}-note`}
            className={b.textarea}
            value={note}
            placeholder={t('rp.cons.notePlaceholder')}
            onChange={(event) => setNote(event.target.value)}
            aria-invalid={tooLong || undefined}
            data-testid="repeat-revoke-note"
          />
          {tooLong ? <p className={b.error} role="alert"><CircleAlert aria-hidden />{t('rp.cons.noteError', { max: REVOKE_NOTE_MAX })}</p> : null}
        </div>
        {revoke.isError ? (
          <p className={b.alert} data-tone="danger" role="alert" data-testid="repeat-revoke-error">
            <CircleAlert aria-hidden /><span><strong>{t('rp.cons.revokeError')}</strong> — {getApiErrorMessage(revoke.error)}</span>
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}
