import { App } from 'antd';
import { ArrowLeft, CircleX, Info, Link2, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAffiliateStreamsQuery } from '../../features/affiliate/api/affiliateApi';
import { useAffiliateOfferQuery, useUpdateStreamMutation, type AffiliateStream } from '../../features/affiliate/api/offersApi';
import { useJournalQuery, useTestPostbackMutation } from '../../features/affiliateIntegrations/api/integrationsQueries';
import { newPostbackSecret, withoutFieldName } from '../../features/affiliateIntegrations/lib/integrations';
import type { IntegrationStream, PostbackTestResult } from '../../features/affiliateIntegrations/model/integrationTypes';
import { IntegrationTabs } from '../../features/affiliateIntegrations/ui/IntegrationTabs';
import ui from '../../features/affiliateIntegrations/ui/integrationUi.module.css';
import { ShownOnceDialog } from '../../features/affiliateIntegrations/ui/ShownOnceDialog';
import { testErrorText } from '../../features/affiliateIntegrations/ui/deliveryText';
import { TestResultDialog } from '../../features/affiliateIntegrations/ui/TestResultDialog';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { tashkentDateTime, tashkentDay } from '../../shared/lib/tashkentTime';
import { useLeaveGuard } from '../../shared/lib/useLeaveGuard';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { Dialog, DialogCancel, DialogPrimary } from '../../shared/ui/Dialog/Dialog';
import { EmptyState } from '../../shared/ui/EmptyState/EmptyState';
import { LoadError } from '../../shared/ui/LoadError/LoadError';
import { PageActionBar } from '../../shared/ui/PageActionBar/PageActionBar';
import { PixelsCard } from './components/PixelsCard';
import { PostbackCard, type PostbackState } from './components/PostbackCard';
import { RecentDeliveries } from './components/RecentDeliveries';
import { StreamPicker } from './components/StreamPicker';
import { needsFirstSecret, postbackFormErrors, postbackFormOf, postbackPatch, type PostbackForm } from './model/postbackForm';
import styles from './AffiliatePostbackPage.module.css';

type Stream = AffiliateStream & Partial<IntegrationStream>;

/** Bir marta ko'rsatiladigan sir: qaysi sahifa, qachon, eski sir almashdimi. */
interface ShownSecret {
  value: string;
  code: string;
  at: number;
  replaced: boolean;
}

/**
 * «Postback va API» → «Postback va piksellar» (FE-28; SOT-3, SOT-5; sotuvchi-postback-piksel). Sahifa tanlanadi
 * (`?stream=`), keyin postback manzili, sir (bir marta ko'rsatiladi), Meta / TikTok piksel va Meta CAPI tokeni (faqat
 * yoziladi). Ichki tarmoq manzilini BE-14 rad etadi — uning matni maydon ostida. Sotuvchi ID si so'rovlarda yo'q:
 * backend uni tokendan oladi, boshqa sotuvchining sahifasi ro'yxatda ham, `?stream=` da ham ochilmaydi (TC6).
 */
export default function AffiliatePostbackPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const streams = useAffiliateStreamsQuery();
  // Saqlash, sir va sinov — sahifa darajasida: sahifa almashsa ham javob yo'qolmaydi (sir faqat shu javobda).
  const update = useUpdateStreamMutation();
  const secretUpdate = useUpdateStreamMutation();
  const test = useTestPostbackMutation();
  const [tests, setTests] = useState<Record<string, PostbackTestResult>>({});
  const [shown, setShown] = useState<ShownSecret | null>(null);

  const items: Stream[] = streams.data?.items ?? [];
  const wanted = params.get('stream');
  const stream = wanted ? items.find((item) => item.id === wanted) : items[0];
  const select = (next: AffiliateStream) => setParams((current) => {
    const copy = new URLSearchParams(current);
    copy.set('stream', next.id);
    return copy;
  }, { replace: true });

  let body;
  if (streams.isError && !streams.data) body = <LoadError variant="page" error={streams.error} onRetry={() => void streams.refetch()} />;
  else if (!streams.data) body = <div className={styles.loading} aria-busy="true" aria-label={t('pb.loading')} />;
  else if (items.length === 0) {
    body = (
      <section className={ui.card}>
        <EmptyState title={t('pb.noStreams')} description={t('pb.noStreamsText')} actionLabel={t('nav.offers')} onAction={() => void navigate('/affiliate/offers')} />
      </section>
    );
  } else if (!stream) {
    body = (
      <section className={ui.card} data-testid="stream-not-found">
        <EmptyState title={t('pb.streamNotFound')} description={t('pb.streamNotFoundText')} actionLabel={t('pb.streamNotFoundAction')} actionIcon={<ArrowLeft aria-hidden />} onAction={() => select(items[0])} />
      </section>
    );
  } else {
    body = (
      <PostbackSettings
        key={stream.id}
        stream={stream}
        streams={items}
        onSelect={select}
        update={update}
        secretUpdate={secretUpdate}
        test={tests[stream.id] ?? null}
        testing={test.isPending && test.variables === stream.id}
        testError={test.isError && test.variables === stream.id ? testErrorText(t, test.error) : null}
        onTest={() => test.mutate(stream.id, { onSuccess: (result) => setTests((current) => ({ ...current, [stream.id]: result })) })}
        onSecretShown={setShown}
      />
    );
  }

  return (
    <div className={ui.page}>
      <IntegrationTabs current="settings" />
      {body}
      {shown ? (
        <ShownOnceDialog
          open
          title={t('pb.secretDialog.title')}
          subtitle={[shown.code, tashkentDateTime(shown.at), shown.replaced ? t('pb.secretDialog.replaced') : null].filter(Boolean).join(' · ')}
          value={shown.value}
          copyLabel={t('pb.secretDialog.copy')}
          warningTitle={t('pb.secretDialog.warnTitle')}
          warningText={t('pb.secretDialog.warnText')}
          confirmLabel={t('pb.secretDialog.confirm')}
          onClose={() => setShown(null)}
          testId="secret-dialog"
        />
      ) : null}
    </div>
  );
}

interface PostbackSettingsProps {
  stream: Stream;
  streams: Stream[];
  onSelect: (stream: AffiliateStream) => void;
  update: ReturnType<typeof useUpdateStreamMutation>;
  secretUpdate: ReturnType<typeof useUpdateStreamMutation>;
  test: PostbackTestResult | null;
  testing: boolean;
  testError: string | null;
  onTest: () => void;
  onSecretShown: (secret: ShownSecret) => void;
}

function PostbackSettings({ stream, streams, onSelect, update, secretUpdate, test, testing, testError, onTest, onSecretShown }: PostbackSettingsProps) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const offer = useAffiliateOfferQuery(stream.productId);
  const lastCapi = useJournalQuery({ kind: 'capi', page: 1, limit: 1, streamId: stream.id, period: 'all' }, stream.hasCapiToken);
  const [form, setForm] = useState<PostbackForm>(() => postbackFormOf(stream));
  const [urlServerError, setUrlServerError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmSecret, setConfirmSecret] = useState(false);
  const [tokenEditing, setTokenEditing] = useState(false);
  const [tokenDraft, setTokenDraft] = useState('');
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [pendingSwitch, setPendingSwitch] = useState<AffiliateStream | null>(null);
  const [testOpen, setTestOpen] = useState(false);

  const errors = postbackFormErrors(form);
  const patch = postbackPatch(stream, form);
  const dirty = Object.keys(patch).length > 0;
  const invalid = errors.url || errors.meta || errors.tiktok;
  const urlChanged = form.postbackUrl.trim() !== (stream.postbackUrl ?? '');
  const guard = useLeaveGuard(dirty);
  const journalLink = (kind: 'postback' | 'capi') => `/affiliate/postback/log?kind=${kind}&stream=${encodeURIComponent(stream.id)}`;
  const toast = (title: string, description: string) => notification.success({ title, description, placement: phone ? 'top' : 'bottomRight', duration: 4 });
  const set = (next: Partial<PostbackForm>) => {
    setSaveError(null);
    setForm((current) => ({ ...current, ...next }));
  };

  const save = (after?: () => void) => {
    if (!dirty || invalid || update.isPending) return;
    const secret = needsFirstSecret(stream, patch) ? newPostbackSecret() : undefined;
    update.mutate({ id: stream.id, patch: secret ? { ...patch, postbackSecret: secret } : patch }, {
      onSuccess: (saved) => {
        setForm(postbackFormOf(saved));
        setUrlServerError(null);
        setSaveError(null);
        toast(t('pb.toast.saved'), t('pb.toast.savedText', { code: saved.code }));
        if (secret) onSecretShown({ value: secret, code: saved.code, at: Date.now(), replaced: false });
        after?.();
      },
      onError: (error) => {
        // BE-14: ichki manzil — `message: ['postbackUrl Ichki/xususiy …']`; matn maydon ostida va pastki qatorda.
        const raw = getApiErrorMessage(error);
        const text = withoutFieldName(raw, 'postbackUrl');
        if (raw.startsWith('postbackUrl ')) setUrlServerError(text);
        setSaveError(text);
      },
    });
  };

  const createSecret = () => {
    setConfirmSecret(false);
    const secret = newPostbackSecret();
    const replaced = stream.hasPostbackSecret;
    secretUpdate.mutate({ id: stream.id, patch: { postbackSecret: secret } }, {
      onSuccess: (saved) => {
        onSecretShown({ value: secret, code: saved.code, at: Date.now(), replaced });
        toast(t('pb.toast.secret'), t('pb.toast.secretText', { code: saved.code }));
      },
      onError: (error) => notification.error({ title: t('pb.toast.secretFailed'), description: getApiErrorMessage(error), placement: phone ? 'top' : 'bottomRight' }),
    });
  };

  const saveToken = () => {
    const token = tokenDraft.trim();
    if (!token) return;
    setTokenError(null);
    secretUpdate.mutate({ id: stream.id, patch: { capiToken: token } }, {
      onSuccess: (saved) => {
        setTokenEditing(false);
        setTokenDraft('');
        toast(t('pb.toast.token'), t('pb.toast.tokenText', { code: saved.code }));
      },
      onError: (error) => setTokenError(withoutFieldName(getApiErrorMessage(error), 'capiToken')),
    });
  };

  const trySelect = (next: AffiliateStream) => {
    if (dirty) setPendingSwitch(next);
    else onSelect(next);
  };
  const reset = () => {
    setForm(postbackFormOf(stream));
    setUrlServerError(null);
    setSaveError(null);
  };

  const urlError = errors.url ? t('pb.url.formatError') : urlServerError;
  const state: PostbackState = urlChanged ? 'unsaved' : stream.postbackUrl ? 'configured' : 'empty';
  const saveButtons = (
    <>
      <button type="button" className={ui.btn} onClick={reset} disabled={!dirty || update.isPending}>{t('pb.cancel')}</button>
      <button type="button" className={ui.btn} data-tone="primary" onClick={() => save()} disabled={!dirty || invalid || update.isPending} aria-busy={update.isPending || undefined} data-testid="postback-save">
        {update.isPending ? t('pb.saving') : t('pb.save')}
      </button>
    </>
  );

  return (
    <>
      <StreamPicker streams={streams} selected={stream} deliveryFee={offer.data?.centerDeliveryFee ?? null} phone={phone} onSelect={trySelect} />

      <div className={styles.columns}>
        <div className={styles.mainColumn}>
          <PostbackCard
            stream={stream}
            url={form.postbackUrl}
            onUrl={(postbackUrl) => { setUrlServerError(null); set({ postbackUrl }); }}
            urlError={urlError}
            state={state}
            readOnly={false}
            onNewSecret={() => (stream.hasPostbackSecret ? setConfirmSecret(true) : createSecret())}
            canTest={Boolean(stream.postbackUrl) && !urlChanged}
            testing={testing}
            test={test}
            testError={testError}
            onTest={onTest}
            onTestDetails={() => setTestOpen(true)}
          />
        </div>
        <div className={styles.sideColumn}>
          <PixelsCard
            stream={stream}
            metaPixelId={form.metaPixelId}
            tiktokPixelId={form.tiktokPixelId}
            errors={errors}
            readOnly={false}
            onMeta={(metaPixelId) => set({ metaPixelId })}
            onTiktok={(tiktokPixelId) => set({ tiktokPixelId })}
            tokenEditing={tokenEditing}
            tokenDraft={tokenDraft}
            tokenSaving={secretUpdate.isPending && tokenEditing}
            tokenError={tokenError}
            onTokenEdit={() => { setTokenEditing(true); setTokenError(null); }}
            onTokenDraft={(value) => { setTokenDraft(value); setTokenError(null); }}
            onTokenCancel={() => { setTokenEditing(false); setTokenDraft(''); setTokenError(null); }}
            onTokenSave={saveToken}
            lastCapi={lastCapi.data?.items[0] ?? null}
            journalLink={journalLink('capi')}
          />
          <RecentDeliveries streamId={stream.id} code={stream.code} journalLink={journalLink('postback')} />
        </div>
      </div>

      <div className={`${ui.card} ${styles.saveBar}`} data-testid="postback-save-bar">
        {saveError ? (
          <p className={styles.saveText} data-tone="danger" role="alert"><CircleX aria-hidden /><span>{t('pb.saveFailed', { reason: saveError })}</span></p>
        ) : dirty ? (
          <p className={styles.saveText} data-tone="warning"><TriangleAlert aria-hidden /><span>{t('pb.unsaved')}</span></p>
        ) : (
          <p className={styles.saveText}><Info aria-hidden /><span>{t('pb.scope', { code: stream.code })}</span></p>
        )}
        {phone ? null : <div className={styles.saveButtons}>{saveButtons}</div>}
      </div>
      {phone && (dirty || update.isPending) ? <PageActionBar>{saveButtons}</PageActionBar> : null}

      <Dialog
        open={confirmSecret}
        title={t('pb.newSecret.title')}
        description={stream.postbackSecretSetAt ? t('pb.newSecret.subtitleAt', { code: stream.code, date: tashkentDay(stream.postbackSecretSetAt) }) : t('pb.newSecret.subtitle', { code: stream.code })}
        icon={<TriangleAlert />}
        tone="warning"
        width={440}
        onClose={() => setConfirmSecret(false)}
        footer={(
          <>
            <DialogCancel onClick={() => setConfirmSecret(false)}>{t('pb.cancel')}</DialogCancel>
            <DialogPrimary shortcut={false} onClick={createSecret}>{t('pb.newSecret.confirm')}</DialogPrimary>
          </>
        )}
      >
        <p className={styles.dialogText}>{t('pb.newSecret.text')}</p>
      </Dialog>

      <Dialog
        open={pendingSwitch !== null || guard.pending !== null}
        title={t('pb.leave.title')}
        description={t('pb.leave.text', { code: stream.code })}
        icon={<Link2 />}
        tone="warning"
        width={460}
        onClose={() => { setPendingSwitch(null); guard.stay(); }}
        footer={(
          <>
            <DialogCancel onClick={() => {
              const next = pendingSwitch;
              setPendingSwitch(null);
              if (next) onSelect(next);
              else guard.leave();
            }}
            >
              {t('pb.leave.discard')}
            </DialogCancel>
            <DialogPrimary shortcut={false} disabled={invalid} saving={update.isPending} savingLabel={t('pb.saving')} onClick={() => {
              const next = pendingSwitch;
              save(() => {
                setPendingSwitch(null);
                if (next) onSelect(next);
                else guard.leave();
              });
            }}
            >
              {t('pb.leave.save')}
            </DialogPrimary>
          </>
        )}
      >
        <p className={styles.dialogText}>{t('pb.leave.body')}</p>
      </Dialog>

      {testOpen && test ? (
        <TestResultDialog test={test} code={stream.code} journalLink={journalLink('postback')} retesting={testing} onRetest={onTest} onClose={() => setTestOpen(false)} />
      ) : null}
    </>
  );
}
