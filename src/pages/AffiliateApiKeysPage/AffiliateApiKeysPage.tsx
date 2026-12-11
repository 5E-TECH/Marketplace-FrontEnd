import { App } from 'antd';
import { Ban, ChevronRight, CircleCheck, CircleX, Gauge, Info, KeyRound, Plus, RefreshCw, ShieldAlert, TriangleAlert } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCurrentUserQuery } from '../../features/auth/api/useCurrentUserQuery';
import { useApiKeysQuery, useCreateApiKeyMutation, useRevokeApiKeyMutation } from '../../features/affiliateIntegrations/api/integrationsQueries';
import { DEFAULT_RATE_LIMIT, maskedKey, partnerLeadsUrl } from '../../features/affiliateIntegrations/lib/integrations';
import type { ApiKey, CreatedApiKey } from '../../features/affiliateIntegrations/model/integrationTypes';
import { BigEmpty, InlineState } from '../../features/affiliateIntegrations/ui/IntegrationStates';
import { DOCS_PATH, IntegrationTabs } from '../../features/affiliateIntegrations/ui/IntegrationTabs';
import ui from '../../features/affiliateIntegrations/ui/integrationUi.module.css';
import { ShownOnceDialog } from '../../features/affiliateIntegrations/ui/ShownOnceDialog';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { httpClient } from '../../shared/api/httpClient';
import { rich } from '../../shared/i18n/richText';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { shortPersonName } from '../../shared/lib/personName';
import { tashkentClock, tashkentDateTime, tashkentDay } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { Badge } from '../../shared/ui/Badge/Badge';
import { Dialog, DialogCancel, DialogPrimary } from '../../shared/ui/Dialog/Dialog';
import { PageActionBar } from '../../shared/ui/PageActionBar/PageActionBar';
import styles from './AffiliateApiKeysPage.module.css';

const NAME_MAX = 60;

/**
 * «Postback va API» → «API kalitlari» (FE-28; SOT-6; sotuvchi-api-kalitlar): lid API kalitlari (BE-43). To'liq kalit
 * faqat yaratilganda bir marta ko'rsatiladi (bazada xeshi); ro'yxatda niqoblangan. Bekor qilish tasdiq bilan; bekor
 * qilingan kalit bilan so'rov 401. Har kalitga daqiqasiga 60 so'rov (`rateLimitPerMinute`).
 */
export default function AffiliateApiKeysPage() {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const keys = useApiKeysQuery();
  const create = useCreateApiKeyMutation();
  const revoke = useRevokeApiKeyMutation();
  const user = useCurrentUserQuery().data;
  const [createOpen, setCreateOpen] = useState(false);
  const [created, setCreated] = useState<CreatedApiKey | null>(null);
  const [revoking, setRevoking] = useState<ApiKey | null>(null);
  const id = useId();
  const placement = phone ? 'top' : 'bottomRight';
  const owner = t('pb.keys.owner', { name: user ? shortPersonName(user.name) : '' });

  const list = keys.data ?? [];
  const active = list.filter((key) => !key.revokedAt);
  const limit = list[0]?.rateLimitPerMinute ?? DEFAULT_RATE_LIMIT;
  const throttled = active.find((key) => (key.throttledToday ?? 0) > 0) ?? null;
  const newKey = (
    <button type="button" className={phone ? `${ui.btn} ${styles.barButton}` : ui.btn} data-size={phone ? undefined : 'sm'} data-tone="primary" onClick={() => setCreateOpen(true)} data-testid="api-key-new">
      <Plus aria-hidden />
      {t('pb.keys.new')}
    </button>
  );

  const submit = (name: string) => create.mutate(name, {
    onSuccess: (key) => {
      setCreateOpen(false);
      setCreated(key);
      notification.success({ title: t('pb.keys.createdToast'), description: t('pb.keys.createdToastText', { name: key.name ?? name, key: maskedKey(key) }), placement });
    },
  });

  const confirmRevoke = () => {
    if (!revoking) return;
    const target = revoking;
    revoke.mutate(target.id, {
      onSuccess: () => {
        setRevoking(null);
        notification.success({ title: t('pb.keys.revokedToast'), description: t('pb.keys.revokedToastText', { name: keyName(t, target), key: maskedKey(target) }), placement });
      },
    });
  };

  let table;
  if (keys.isError && !keys.data) {
    table = (
      <InlineState
        tone="danger"
        icon={<CircleX />}
        title={t('pb.keys.error')}
        text={getApiErrorMessage(keys.error)}
        action={<button type="button" className={ui.btn} data-size="sm" onClick={() => void keys.refetch()}><RefreshCw aria-hidden />{t('pb.retryLoad')}</button>}
      />
    );
  } else if (!keys.data) {
    table = <div className={ui.skeleton} aria-busy="true" aria-label={t('pb.loading')}>{[90, 84].map((width) => <span key={width} className={ui.bar} style={{ width: `${width}%`, height: 20 }} />)}</div>;
  } else if (list.length === 0) {
    table = (
      <BigEmpty
        icon={<KeyRound />}
        title={t('pb.keys.empty')}
        text={t('pb.keys.emptyText')}
        testId="api-keys-empty"
        action={<Link className={ui.btn} to={DOCS_PATH}>{t('pb.docsLink')}</Link>}
      />
    );
  } else if (phone) {
    table = <KeyCards keys={list} onRevoke={setRevoking} />;
  } else {
    table = <KeyTable keys={list} titleId={`${id}-h`} onRevoke={setRevoking} />;
  }

  return (
    <div className={ui.page}>
      <IntegrationTabs current="keys" actions={phone ? undefined : newKey} />
      <div className={styles.columns}>
        <div className={styles.main}>
          <section className={ui.card} aria-labelledby={`${id}-h`} data-testid="api-keys">
            <div className={ui.cardHead}>
              <div className={ui.cardTitle}>
                <h2 id={`${id}-h`}>{t('pb.keys.title')}</h2>
                <p>{t('pb.keys.text')}</p>
              </div>
            </div>
            {keys.data && list.length > 0 && active.length === 0 ? (
              <div className={ui.callout} data-tone="warning" role="status" data-testid="api-keys-no-active">
                <TriangleAlert aria-hidden />
                <div>
                  <p>{t('pb.keys.noActive')}</p>
                  <p>{t('pb.keys.noActiveText')}</p>
                </div>
              </div>
            ) : null}
            {throttled ? (
              <div className={ui.callout} data-tone="warning" role="status" data-testid="api-keys-throttled">
                <Gauge aria-hidden />
                <div>
                  <p>{t('pb.keys.throttled', { limit })}</p>
                  <p>{t('pb.keys.throttledText', { name: keyName(t, throttled), time: throttled.lastThrottledAt ? tashkentClock(Date.parse(throttled.lastThrottledAt)) : '—', count: throttled.throttledToday ?? 0 })}</p>
                  <Link to={`${DOCS_PATH}#limit`} className={ui.link}>{t('pb.keys.throttledLink')}<ChevronRight aria-hidden /></Link>
                </div>
              </div>
            ) : null}
            {table}
            {list.length > 0 ? (
              <>
                <div className={ui.callout} role="note">
                  <Info aria-hidden />
                  <div>
                    <p>{t('pb.keys.onceTitle')}</p>
                    <p>{t('pb.keys.onceText')}</p>
                  </div>
                </div>
                <div className={ui.note} data-testid="api-keys-limit">
                  <Gauge aria-hidden />
                  <p>{rich(t('pb.keys.limit'), { limit: <strong>{t('pb.keys.limitValue', { limit })}</strong> })}</p>
                </div>
                <div className={styles.steps}>
                  <h3>{t('pb.keys.howTitle')}</h3>
                  <ol>
                    {(['1', '2', '3'] as const).map((step) => (
                      <li key={step}>
                        <span aria-hidden>{step}</span>
                        <span>
                          <span>{t(`pb.keys.step${step}`)}</span>
                          <span>{t(`pb.keys.step${step}Text`)}</span>
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              </>
            ) : (
              <div className={ui.note} data-testid="api-keys-limit">
                <Gauge aria-hidden />
                <p>{rich(t('pb.keys.limit'), { limit: <strong>{t('pb.keys.limitValue', { limit })}</strong> })}</p>
              </div>
            )}
          </section>
        </div>
        <div className={styles.side}>
          <ApiSummary />
        </div>
      </div>

      {phone ? <PageActionBar>{newKey}</PageActionBar> : null}

      {createOpen ? (
        <CreateKeyDialog owner={owner} limit={limit} saving={create.isPending} error={create.isError ? getApiErrorMessage(create.error) : null} onSubmit={submit} onClose={() => { setCreateOpen(false); create.reset(); }} />
      ) : null}
      {created ? (
        <ShownOnceDialog
          open
          title={t('pb.keys.createdTitle', { name: created.name ?? '' })}
          subtitle={`${tashkentDateTime(created.createdAt)} · ${maskedKey(created)}`}
          value={created.key}
          copyLabel={t('pb.keys.copy')}
          warningTitle={t('pb.keys.onceWarnTitle')}
          warningText={t('pb.keys.onceWarnText')}
          confirmLabel={t('pb.keys.onceConfirm')}
          onClose={() => setCreated(null)}
          testId="api-key-created"
        />
      ) : null}
      {revoking ? (
        <Dialog
          open
          title={t('pb.keys.revokeTitle')}
          description={owner}
          icon={<ShieldAlert />}
          tone="danger"
          width={440}
          locked={revoke.isPending}
          onClose={() => setRevoking(null)}
          testId="api-key-revoke"
          footer={(
            <>
              <DialogCancel onClick={() => setRevoking(null)} disabled={revoke.isPending}>{t('pb.close')}</DialogCancel>
              <DialogPrimary danger shortcut={false} saving={revoke.isPending} savingLabel={t('pb.saving')} onClick={confirmRevoke}>{t('pb.keys.revokeConfirm')}</DialogPrimary>
            </>
          )}
        >
          <div className={styles.revokeKey}>
            <span>
              <strong>{keyName(t, revoking)}</strong>
              <span>{t('pb.keys.createdOn', { date: tashkentDay(revoking.createdAt) })}</span>
            </span>
            <span className={styles.keyChip}>{maskedKey(revoking)}</span>
          </div>
          <p className={styles.dialogText}>{t('pb.keys.revokeText')}</p>
          {revoke.isError ? <p className={ui.fieldError} role="alert"><CircleX aria-hidden />{getApiErrorMessage(revoke.error)}</p> : null}
        </Dialog>
      ) : null}
    </div>
  );
}

function keyName(t: ReturnType<typeof useTranslation>['t'], key: ApiKey): string {
  return key.name || t('pb.keys.unnamed');
}

function KeyStatus({ apiKey }: { apiKey: ApiKey }) {
  const { t } = useTranslation();
  if (!apiKey.revokedAt) return <Badge tone="success" icon={CircleCheck}>{t('pb.keys.active')}</Badge>;
  return (
    <span className={styles.revoked}>
      <Badge tone="neutral" icon={Ban}>{t('pb.keys.revoked')}</Badge>
      <span>{tashkentDay(apiKey.revokedAt)}</span>
    </span>
  );
}

function KeyTable({ keys, titleId, onRevoke }: { keys: ApiKey[]; titleId: string; onRevoke: (key: ApiKey) => void }) {
  const { t } = useTranslation();
  return (
    <div className={ui.tableWrap}>
      <table className={`${ui.table} ${styles.table}`} aria-labelledby={titleId}>
        <thead>
          <tr>
            <th scope="col">{t('pb.keys.colName')}</th>
            <th scope="col">{t('pb.keys.colKey')}</th>
            <th scope="col">{t('pb.keys.colCreated')}</th>
            <th scope="col">{t('pb.keys.colStatus')}</th>
            <th scope="col" style={{ width: 150, textAlign: 'right' }}><span className={ui.visuallyHidden}>{t('pb.col.action')}</span></th>
          </tr>
        </thead>
        <tbody>
          {keys.map((key) => (
            <tr key={key.id} data-testid="api-key-row" data-revoked={key.revokedAt ? true : undefined}>
              <td><span className={styles.keyName}>{keyName(t, key)}</span></td>
              <td><span className={styles.keyChip} data-testid="api-key-masked">{maskedKey(key)}</span></td>
              <td className={styles.num}>{tashkentDay(key.createdAt)}</td>
              <td><KeyStatus apiKey={key} /></td>
              <td style={{ textAlign: 'right' }}>
                {key.revokedAt ? <span className={styles.muted}>—</span> : (
                  <button type="button" className={ui.btn} data-size="sm" data-tone="dangerSoft" aria-label={t('pb.keys.revokeAria', { name: keyName(t, key) })} onClick={() => onRevoke(key)}>
                    {t('pb.keys.revoke')}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Telefon (sotuvchi-api-kalitlar.mobil): har kalit — karta. */
function KeyCards({ keys, onRevoke }: { keys: ApiKey[]; onRevoke: (key: ApiKey) => void }) {
  const { t } = useTranslation();
  return (
    <ul className={styles.cards}>
      {keys.map((key) => (
        <li key={key.id} data-testid="api-key-row" data-revoked={key.revokedAt ? true : undefined}>
          <span className={styles.cardTop}>
            <strong>{keyName(t, key)}</strong>
            {key.revokedAt ? <Badge tone="neutral" icon={Ban}>{t('pb.keys.revoked')}</Badge> : <Badge tone="success" icon={CircleCheck}>{t('pb.keys.active')}</Badge>}
          </span>
          <span className={styles.keyChip} data-testid="api-key-masked">{maskedKey(key)}</span>
          <span className={styles.cardMeta}>
            <span>{t('pb.keys.createdOn', { date: tashkentDay(key.createdAt) })}</span>
            {key.revokedAt ? <span>{t('pb.keys.revokedOn', { date: tashkentDay(key.revokedAt) })}</span> : null}
          </span>
          {key.revokedAt ? null : (
            <button type="button" className={ui.btn} data-tone="dangerSoft" aria-label={t('pb.keys.revokeAria', { name: keyName(t, key) })} onClick={() => onRevoke(key)}>{t('pb.keys.revoke')}</button>
          )}
        </li>
      ))}
    </ul>
  );
}

/** «Lid API qisqacha» (sotuvchi-api-kalitlar o'ng karta): backend `POST /partner/leads` (BE-43) bo'yicha. */
function ApiSummary() {
  const { t } = useTranslation();
  const id = useId();
  const url = partnerLeadsUrl(httpClient.defaults.baseURL, window.location.origin);
  const rows = [
    { term: t('pb.sum.request'), value: <><strong>POST</strong> <span className={styles.url}>{url}</span></> },
    { term: t('pb.sum.headers'), value: t('pb.sum.headersText') },
    { term: t('pb.sum.required'), value: t('pb.sum.requiredText') },
    { term: t('pb.sum.optional'), value: t('pb.sum.optionalText') },
    { term: t('pb.sum.response'), value: t('pb.sum.responseText') },
    { term: t('pb.sum.repeat'), value: t('pb.sum.repeatText') },
  ];
  return (
    <section className={`${ui.card} ${styles.summary}`} aria-labelledby={`${id}-h`}>
      <div className={ui.cardHead}>
        <div className={ui.cardTitle}>
          <h2 id={`${id}-h`}>{t('pb.sum.title')}</h2>
          <p>{t('pb.sum.text')}</p>
        </div>
      </div>
      <dl className={styles.summaryList}>
        {rows.map((row) => (
          <div key={row.term}>
            <dt>{row.term}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
      <Link to={DOCS_PATH} className={ui.link}>{t('pb.sum.openDocs')}<ChevronRight aria-hidden /></Link>
      <div className={styles.warnNote} role="note">
        <ShieldAlert aria-hidden />
        <p>{t('pb.sum.warning')}</p>
      </div>
    </section>
  );
}

function CreateKeyDialog({ owner, limit, saving, error, onSubmit, onClose }: { owner: string; limit: number; saving: boolean; error: string | null; onSubmit: (name: string) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const id = useId();
  const [name, setName] = useState('');
  const [touched, setTouched] = useState(false);
  const empty = name.trim() === '';
  const submit = () => {
    setTouched(true);
    if (!empty) onSubmit(name.trim());
  };
  return (
    <Dialog
      open
      title={t('pb.keys.createTitle')}
      description={owner}
      icon={<KeyRound />}
      width={480}
      locked={saving}
      onClose={onClose}
      testId="api-key-create"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={saving}>{t('pb.cancel')}</DialogCancel>
          <DialogPrimary shortcut={false} saving={saving} savingLabel={t('pb.saving')} onClick={submit}>{t('pb.keys.createSubmit')}</DialogPrimary>
        </>
      )}
    >
      <form className={styles.createForm} onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <div className={ui.field}>
          <label htmlFor={`${id}-name`} className={ui.fieldLabel}>{t('pb.keys.nameLabel')}</label>
          <input
            id={`${id}-name`}
            className={ui.input}
            maxLength={NAME_MAX}
            placeholder={t('pb.keys.namePlaceholder')}
            value={name}
            autoFocus
            aria-invalid={touched && empty ? true : undefined}
            onChange={(event) => setName(event.target.value)}
          />
          {touched && empty
            ? <p className={ui.fieldError} role="alert"><CircleX aria-hidden />{t('pb.keys.nameError')}</p>
            : <p className={ui.fieldHint}>{t('pb.keys.nameHint')}</p>}
        </div>
        <p className={styles.createNote}><Info aria-hidden />{t('pb.keys.createNote', { limit })}</p>
        {error ? <p className={ui.fieldError} role="alert"><CircleX aria-hidden />{error}</p> : null}
      </form>
    </Dialog>
  );
}
