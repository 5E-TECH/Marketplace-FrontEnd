import { ChevronRight, CircleCheck, CircleX, Lock, Send, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { AffiliateStream } from '../../../features/affiliate/api/offersApi';
import { useJournalQuery, useTestPostbackMutation } from '../../../features/affiliateIntegrations/api/integrationsQueries';
import type { PostbackTestResult } from '../../../features/affiliateIntegrations/model/integrationTypes';
import { eventLabelKey, testErrorText } from '../../../features/affiliateIntegrations/ui/deliveryText';
import ui from '../../../features/affiliateIntegrations/ui/integrationUi.module.css';
import { TestResultDialog } from '../../../features/affiliateIntegrations/ui/TestResultDialog';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDateTime } from '../../../shared/lib/tashkentTime';
import type { StreamForm } from '../model/streamForm';
import styles from '../AffiliatePageSettingsPage.module.css';

interface PostbackPixelsCardProps {
  stream: AffiliateStream;
  form: StreamForm;
  set: (next: Partial<StreamForm>) => void;
  readOnly: boolean;
  pixels: { meta: boolean; tiktok: boolean };
  urlFormatError: boolean;
  /** BE-14 rad etgan manzil matni (masalan, «Ichki/xususiy manzilga so'rov taqiqlangan (SSRF)»). */
  urlServerError: string | null;
  /** «Yangi sir» / «Yangi token» bosilgan — saqlangan qiymat o'rnida maydon ochiq. */
  replacing: { secret: boolean; token: boolean };
  onReplace: (what: 'secret' | 'token') => void;
}

/**
 * «Postback va piksellar» (sotuvchi-sahifa-sozlash, FE-28): postback manzili va «Sinov postback», sir («Kalit so‘z»),
 * jurnal havolasi, Meta piksel, Meta CAPI tokeni va TikTok piksel. Sir va token faqat yoziladi: saqlangach
 * «••••••••» va «saqlangan», qayta ochilmaydi — almashtirish uchun «Yangi sir» / «Yangi token».
 */
export function PostbackPixelsCard({ stream, form, set, readOnly, pixels, urlFormatError, urlServerError, replacing, onReplace }: PostbackPixelsCardProps) {
  const { t } = useTranslation();
  const id = `pb-${stream.id}`;
  const test = useTestPostbackMutation();
  const [result, setResult] = useState<PostbackTestResult | null>(null);
  const [resultOpen, setResultOpen] = useState(false);
  const lastCapi = useJournalQuery({ kind: 'capi', page: 1, limit: 1, streamId: stream.id, period: 'all' }, stream.hasCapiToken).data?.items[0] ?? null;
  const url = form.postbackUrl.trim();
  const savedUrl = Boolean(stream.postbackUrl) && url === stream.postbackUrl;
  const journalLink = `/affiliate/postback/log?stream=${encodeURIComponent(stream.id)}`;
  const runTest = () => test.mutate(stream.id, { onSuccess: (next) => { setResult(next); setResultOpen(true); } });

  const urlNote = urlFormatError
    ? { error: true, text: t('pb.url.formatError') }
    : urlServerError
      ? { error: true, text: urlServerError }
      : { error: false, text: t(!url ? 'pb.settings.testEmpty' : savedUrl ? 'pb.settings.urlHint' : 'pb.settings.testUnsaved') };
  const testLine = !savedUrl || test.isPending ? null : test.isError
    ? { ok: false, text: testErrorText(t, test.error) }
    : result
      ? {
          ok: result.status === 'SENT',
          text: t('pb.settings.testResult', {
            status: t(`pb.status.${result.status}` as TranslationKey).toLocaleLowerCase(),
            time: tashkentClock(Date.parse(result.createdAt)),
            code: result.responseCode !== null ? `${t('pb.test.code')} ${result.responseCode}` : t('pb.test.noResponse'),
          }),
        }
      : null;
  const capiLast = lastCapi
    ? t('pb.settings.capiLast', {
        time: tashkentClock(Date.parse(lastCapi.createdAt)),
        event: t(eventLabelKey(lastCapi.event)),
        status: t(`pb.status.${lastCapi.status}` as TranslationKey).toLocaleLowerCase(),
      })
    : '';

  return (
    <section className={styles.card} aria-labelledby={`${id}-h`} data-testid="settings-postback">
      <div className={styles.cardHead}>
        <h2 id={`${id}-h`}>{t('pb.settings.title')}</h2>
        <span>{t('pb.settings.text')}</span>
      </div>

      <div className={styles.pbRow}>
        <div className={styles.pbUrl}>
          <label htmlFor={`${id}-url`} className={styles.fieldLabel}>{t('pb.url.label')}</label>
          <input
            id={`${id}-url`}
            className={styles.input}
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder="https://"
            maxLength={2048}
            value={form.postbackUrl}
            disabled={readOnly}
            aria-invalid={urlNote.error || undefined}
            aria-describedby={`${id}-url-h`}
            onChange={(event) => set({ postbackUrl: event.target.value })}
          />
          <p id={`${id}-url-h`} className={urlNote.error ? styles.fieldError : styles.fieldHint} data-testid={urlNote.error ? 'postback-url-error' : undefined}>
            {urlNote.error ? <CircleX aria-hidden /> : null}
            <span>{urlNote.text}</span>
          </p>
          {testLine ? (
            <p className={styles.testLine} data-ok={testLine.ok || undefined} role="status" data-testid="postback-test-status">
              {testLine.ok ? <CircleCheck aria-hidden /> : <TriangleAlert aria-hidden />}
              <span>{testLine.text}</span>
            </p>
          ) : null}
        </div>
        <div className={styles.pbTest}>
          <button type="button" className={ui.btn} disabled={readOnly || !savedUrl || test.isPending} onClick={runTest} data-testid="postback-test">
            <Send aria-hidden />
            {test.isPending ? t('pb.test.sending') : t('pb.test.button')}
          </button>
        </div>
      </div>
      <p className={styles.pbNote}>{t('pb.settings.events')}</p>

      <div className={styles.secretField}>
        {stream.hasPostbackSecret && !replacing.secret ? (
          <SavedSecret
            labelId={`${id}-secret-l`}
            label={t('pb.secret.label')}
            action={t('pb.secret.new')}
            hint={t('pb.settings.secretSavedHint')}
            readOnly={readOnly}
            onReplace={() => onReplace('secret')}
            testId="postback-secret"
          />
        ) : (
          <WriteOnlyInput
            id={`${id}-secret`}
            label={t('pb.secret.label')}
            placeholder={t('pb.settings.secretPlaceholder')}
            hint={t('pb.settings.secretHint')}
            value={form.postbackSecret}
            readOnly={readOnly}
            autoFocus={replacing.secret}
            onChange={(postbackSecret) => set({ postbackSecret })}
          />
        )}
      </div>

      <Link to={journalLink} className={styles.pbJournal}>
        {t('pb.settings.journal')}
        <ChevronRight aria-hidden />
      </Link>
      <div aria-hidden className={styles.pbDivider} />

      <div className={styles.pixels}>
        <div>
          <label htmlFor={`${id}-meta`} className={styles.fieldLabel}>{t('settings.metaPixel')}</label>
          <input
            id={`${id}-meta`}
            className={styles.input}
            inputMode="numeric"
            placeholder={t('settings.notSet')}
            maxLength={64}
            value={form.metaPixelId}
            disabled={readOnly}
            aria-invalid={pixels.meta || undefined}
            onChange={(event) => set({ metaPixelId: event.target.value })}
          />
          <p className={pixels.meta ? styles.fieldError : styles.fieldHint}>{t(pixels.meta ? 'settings.metaPixelError' : 'pb.settings.metaHint')}</p>
        </div>
        <div>
          {stream.hasCapiToken && !replacing.token ? (
            <SavedSecret
              labelId={`${id}-capi-l`}
              label={t('pb.capi.label')}
              action={t('pb.capi.replace')}
              hint={[t('pb.settings.capiHint'), capiLast].filter(Boolean).join(' ')}
              readOnly={readOnly}
              onReplace={() => onReplace('token')}
              testId="capi-token"
            />
          ) : (
            <WriteOnlyInput
              id={`${id}-capi`}
              label={t('pb.capi.label')}
              placeholder={t('settings.notSet')}
              hint={t('pb.settings.capiHint')}
              value={form.capiToken}
              readOnly={readOnly}
              autoFocus={replacing.token}
              onChange={(capiToken) => set({ capiToken })}
            />
          )}
        </div>
        <div>
          <label htmlFor={`${id}-tiktok`} className={styles.fieldLabel}>{t('settings.tiktokPixel')}</label>
          <input
            id={`${id}-tiktok`}
            className={styles.input}
            placeholder={t('settings.notSet')}
            maxLength={64}
            value={form.tiktokPixelId}
            disabled={readOnly}
            aria-invalid={pixels.tiktok || undefined}
            onChange={(event) => set({ tiktokPixelId: event.target.value })}
          />
          <p className={pixels.tiktok ? styles.fieldError : styles.fieldHint}>{t(pixels.tiktok ? 'settings.tiktokPixelError' : 'settings.tiktokPixelHint')}</p>
        </div>
      </div>

      {lastCapi?.status === 'FAILED' && !replacing.token ? (
        <div className={ui.callout} data-tone="danger" role="alert" data-testid="capi-alert">
          <CircleX aria-hidden />
          <div>
            <p>{t('pb.settings.capiFailTitle')}</p>
            <p>{t('pb.settings.capiFailText', { time: tashkentDateTime(lastCapi.createdAt) })}</p>
          </div>
        </div>
      ) : null}

      {resultOpen && result ? (
        <TestResultDialog test={result} code={stream.code} journalLink={journalLink} retesting={test.isPending} onRetest={runTest} onClose={() => setResultOpen(false)} />
      ) : null}
    </section>
  );
}

/** Saqlangan sir yoki token: «🔒 •••••••• saqlangan» va yonida almashtirish tugmasi — qiymat hech qachon ko'rsatilmaydi. */
function SavedSecret({ labelId, label, action, hint, readOnly, onReplace, testId }: {
  labelId: string;
  label: string;
  action: string;
  hint: string;
  readOnly: boolean;
  onReplace: () => void;
  testId: string;
}) {
  const { t } = useTranslation();
  return (
    <div>
      <p id={labelId} className={styles.fieldLabel}>{label}</p>
      <div className={styles.savedRow}>
        <div role="group" aria-labelledby={labelId} className={styles.savedBox} data-testid={testId}>
          <Lock aria-hidden />
          <span className={styles.savedDots} aria-label={t('pb.secret.hidden')}>••••••••</span>
          <span className={styles.savedMeta}>{t('pb.secret.saved')}</span>
        </div>
        <button type="button" className={ui.btn} disabled={readOnly} onClick={onReplace}>{action}</button>
      </div>
      <p className={styles.fieldHint}>{hint}</p>
    </div>
  );
}

/** Faqat yoziladigan maydon (sir, token): qulf belgisi bilan; saqlangach maydon o'rnida «saqlangan» guruhi chiqadi. */
function WriteOnlyInput({ id, label, placeholder, hint, value, readOnly, autoFocus, onChange }: {
  id: string;
  label: string;
  placeholder: string;
  hint: string;
  value: string;
  readOnly: boolean;
  autoFocus: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className={styles.fieldLabel}>{label}</label>
      <div className={styles.lockWrap}>
        <input
          id={id}
          className={styles.input}
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder}
          maxLength={512}
          value={value}
          disabled={readOnly}
          autoFocus={autoFocus}
          aria-describedby={`${id}-h`}
          onChange={(event) => onChange(event.target.value)}
        />
        <Lock aria-hidden />
      </div>
      <p id={`${id}-h`} className={styles.fieldHint}>{hint}</p>
    </div>
  );
}
