import { App } from 'antd';
import { CircleAlert, Percent, Pencil } from 'lucide-react';
import { useId, useState } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { useUpdateSharePercentMutation } from '../../../features/repeatPurchase/api/repeatPurchaseApi';
import { parsePercent } from '../../../features/repeatPurchase/lib/repeatPurchaseRules';
import { percentNumber, percentText } from '../../../features/repeatPurchase/lib/repeatText';
import { REPEAT_CHANNELS, type Maybe, type RepeatCampaignSettings } from '../../../features/repeatPurchase/model/repeatPurchaseTypes';
import { FraudErrorBlock } from '../../../features/adminFraud/ui/FraudStates';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import b from '../../AdminBroadcastsPage/AdminBroadcastsPage.module.css';
import list from '../../AdminSellersPage/AdminSellersPage.module.css';
import styles from '../AdminRepeatCampaignsPage.module.css';

interface SettingsCardProps {
  query: UseQueryResult<Maybe<RepeatCampaignSettings>>;
  superadmin: boolean;
  /** Rol ma'lum (admin uchun «faqat superadmin» izohi). */
  roleKnown: boolean;
}

/**
 * «Ulush va taklif»: joriy sotuvchi ulushi foizi (takroriy narx shundan), taklif muddati, yuborish oynasi, kanallar —
 * serverdan (sahifa foizni o'zi yozmaydi). SUPERADMIN foizni o'zgartiradi, ADMIN faqat ko'radi.
 */
export function SettingsCard({ query, superadmin, roleKnown }: SettingsCardProps) {
  const { t, language } = useTranslation();
  const [editing, setEditing] = useState(false);
  const result = query.data;
  const settings = result?.available ? result.data : null;

  let body;
  if (query.isPending) body = <div className={list.loading} role="status" aria-label={t('rp.loading')}><span /><span /></div>;
  else if (query.isError && !result) {
    body = <FraudErrorBlock title={t('rp.set.error')} text={t('rp.share.errorText')} error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} testId="repeat-settings-error" />;
  } else if (!settings) {
    body = <p className={list.sourceNote} data-testid="repeat-settings-missing"><CircleAlert aria-hidden />{t('rp.set.missing')}</p>;
  } else {
    const off = settings.sharePercent <= 0;
    const channels = REPEAT_CHANNELS.filter((channel) => settings.channels[channel]).map((channel) => t(`rp.channel.${channel}`)).join(', ');
    body = (
      <>
        <dl className={styles.facts}>
          <div className={styles.fact} data-main data-off={off || undefined}>
            <dt>{t('rp.set.percent')}</dt>
            <dd data-testid="repeat-settings-percent">{off ? t('rp.set.percentOff') : percentText(settings.sharePercent, language)}</dd>
            {off ? <span className={styles.factSub}>{t('rp.set.percentOffHint')}</span> : null}
          </div>
          <div className={styles.fact}><dt>{t('rp.set.ttl')}</dt><dd>{t('rp.hours', { hours: settings.offerTtlHours })}</dd></div>
          <div className={styles.fact}><dt>{t('rp.set.window')}</dt><dd>{t('rp.set.windowValue', { from: settings.sendWindow.from, to: settings.sendWindow.to })}</dd></div>
          <div className={styles.fact}><dt>{t('rp.set.channels')}</dt><dd>{channels || '—'}</dd></div>
        </dl>
        {settings.updatedAt ? (
          <p className={styles.meta} data-testid="repeat-settings-updated">
            {settings.updatedBy
              ? t('rp.set.updated', { time: tashkentDateTime(settings.updatedAt), name: settings.updatedBy.name })
              : t('rp.set.updatedNoName', { time: tashkentDateTime(settings.updatedAt) })}
          </p>
        ) : null}
        {roleKnown && !superadmin ? <p className={styles.meta} data-testid="repeat-settings-admin-note">{t('rp.set.adminNote')}</p> : null}
      </>
    );
  }

  return (
    <section className={b.card} aria-labelledby="repeat-settings-title" data-testid="repeat-settings">
      <div className={b.cardHead}>
        <div className={b.cardHeadText}>
          <h2 id="repeat-settings-title" className={b.title}>{t('rp.set.title')}</h2>
          <p className={b.desc}>{t('rp.set.sub')}</p>
        </div>
        {superadmin && settings ? (
          <button type="button" className={`${b.button} ${b.secondary}`} onClick={() => setEditing(true)} data-testid="repeat-settings-edit">
            <Pencil aria-hidden />{t('rp.set.edit')}
          </button>
        ) : null}
      </div>
      {body}
      {editing && settings ? <PercentDialog current={settings.sharePercent} language={language} onClose={() => setEditing(false)} /> : null}
    </section>
  );
}

function PercentDialog({ current, language, onClose }: { current: number; language: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const id = useId();
  const save = useUpdateSharePercentMutation();
  const [text, setText] = useState(() => percentNumber(current, language));
  const [tried, setTried] = useState(false);
  const value = parsePercent(text);
  const invalid = value === null;

  const submit = () => {
    setTried(true);
    if (value === null) return;
    save.mutate(value, {
      onSuccess: (settings) => {
        void message.success(t('rp.pct.saved', { percent: percentNumber(settings.sharePercent, language) }));
        onClose();
      },
    });
  };

  return (
    <Dialog
      open
      title={t('rp.pct.title')}
      description={t('rp.pct.desc')}
      icon={<Percent />}
      tone="action"
      locked={save.isPending}
      onClose={onClose}
      testId="repeat-percent-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={save.isPending}>{t('rp.form.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} saving={save.isPending} disabled={tried && invalid}>{t('rp.pct.save')}</DialogPrimary>
        </>
      )}
    >
      <div className={b.dialogForm}>
        <div className={b.field}>
          <label htmlFor={`${id}-percent`} className={b.fieldLabel}>{t('rp.pct.field')}</label>
          <div className={styles.idleInput}>
            <input
              id={`${id}-percent`}
              className={b.input}
              inputMode="decimal"
              value={text}
              onChange={(event) => setText(event.target.value)}
              aria-invalid={(tried && invalid) || undefined}
              aria-describedby={`${id}-hint`}
              data-testid="repeat-percent-input"
            />
            <span className={styles.idleSuffix} aria-hidden>%</span>
          </div>
          <p id={`${id}-hint`} className={b.hint}>{t('rp.pct.hint')}</p>
          {tried && invalid ? <p className={b.error} role="alert"><CircleAlert aria-hidden />{t('rp.pct.invalid')}</p> : null}
        </div>
        <p className={b.alert} data-tone="info"><CircleAlert aria-hidden /><span>{t('rp.pct.note')}</span></p>
        {save.isError ? (
          <p className={b.alert} data-tone="danger" role="alert" data-testid="repeat-percent-error">
            <CircleAlert aria-hidden /><span><strong>{t('rp.pct.error')}</strong> — {getApiErrorMessage(save.error)}</span>
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}
