import { CircleCheck, CircleMinus, CircleX, Clock, Globe, History, Lock, RefreshCw, Send, TriangleAlert } from 'lucide-react';
import { useId } from 'react';
import type { AffiliateStream } from '../../../features/affiliate/api/offersApi';
import type { IntegrationStream, PostbackTestResult } from '../../../features/affiliateIntegrations/model/integrationTypes';
import { DeliveryBadge } from '../../../features/affiliateIntegrations/ui/DeliveryBadge';
import ui from '../../../features/affiliateIntegrations/ui/integrationUi.module.css';
import { rich } from '../../../shared/i18n/richText';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDay } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import styles from '../AffiliatePostbackPage.module.css';

const EVENTS = ['lead', 'confirmed', 'delivered', 'rejected'] as const;

export type PostbackState = 'configured' | 'empty' | 'unsaved';

interface PostbackCardProps {
  stream: AffiliateStream & Partial<IntegrationStream>;
  url: string;
  onUrl: (value: string) => void;
  /** Format xatosi (frontend) yoki backend matni (SSRF, BE-14). */
  urlError: string | null;
  state: PostbackState;
  readOnly: boolean;
  onNewSecret: () => void;
  /** «Sinov postback» — manzil saqlangan va o'zgartirilmagan bo'lsa. */
  canTest: boolean;
  testing: boolean;
  test: PostbackTestResult | null;
  /** Sinov endpointi serverda yo'q (taklif §1) yoki xato matni. */
  testError: string | null;
  onTest: () => void;
  onTestDetails: () => void;
}

/** «Postback» kartasi (sotuvchi-postback-piksel): manzil, sir, hodisalar, qayta urinish qoidasi va sinov. */
export function PostbackCard({ stream, url, onUrl, urlError, state, readOnly, onNewSecret, canTest, testing, test, testError, onTest, onTestDetails }: PostbackCardProps) {
  const { t } = useTranslation();
  const id = useId();
  const savedUrl = Boolean(stream.postbackUrl);
  const badge = state === 'configured'
    ? <Badge tone="success" icon={CircleCheck}>{t('pb.card.configured')}</Badge>
    : state === 'unsaved'
      ? <Badge tone="warning" icon={Clock}>{t('pb.card.unsaved')}</Badge>
      : <Badge tone="neutral" icon={CircleMinus}>{t('pb.card.notConfigured')}</Badge>;

  return (
    <section className={`${ui.card} ${styles.postbackCard}`} aria-labelledby={`${id}-h`} data-testid="postback-card">
      <div className={ui.cardHead}>
        <div className={ui.cardTitle}>
          <h2 id={`${id}-h`}>{t('pb.card.title')}</h2>
          <p>{t('pb.card.text')}</p>
        </div>
        {badge}
      </div>

      <div className={ui.field}>
        <label htmlFor={`${id}-url`} className={ui.fieldLabel}>{t('pb.url.label')}</label>
        <div className={ui.inputBox} data-invalid={urlError ? true : undefined} data-disabled={readOnly || undefined}>
          <Globe aria-hidden />
          <input
            id={`${id}-url`}
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder="https://"
            maxLength={2048}
            value={url}
            disabled={readOnly}
            aria-invalid={urlError ? true : undefined}
            aria-describedby={`${id}-url-hint`}
            onChange={(event) => onUrl(event.target.value)}
          />
        </div>
        {urlError ? (
          <p id={`${id}-url-hint`} className={ui.fieldError} role="alert" data-testid="postback-url-error"><CircleX aria-hidden />{urlError}</p>
        ) : (
          <p id={`${id}-url-hint`} className={ui.fieldHint}>{t('pb.url.hint')}</p>
        )}
        <p className={ui.fieldHint}>{rich(t('pb.url.macros'), { macros: <code className={styles.macros}>{'{status} {lead_id} {click_id} {product_id} {sub1}–{sub5}'}</code> })}</p>
      </div>

      <div className={ui.field}>
        <p id={`${id}-secret`} className={ui.fieldLabel}>{t('pb.secret.label')}</p>
        <div className={ui.secretRow}>
          <div role="group" aria-labelledby={`${id}-secret`} className={ui.secret} data-testid="postback-secret">
            <Lock aria-hidden />
            {stream.hasPostbackSecret ? (
              <>
                <span aria-hidden className={ui.secretDots}>••••••••</span>
                <span className={ui.visuallyHidden}>{t('pb.secret.hidden')}</span>
                <span className={ui.secretMeta}>{stream.postbackSecretSetAt ? t('pb.secret.savedAt', { date: tashkentDay(stream.postbackSecretSetAt) }) : t('pb.secret.saved')}</span>
              </>
            ) : (
              <span className={ui.secretMeta}>{savedUrl ? t('pb.secret.none') : t('pb.secret.afterUrl')}</span>
            )}
          </div>
          {savedUrl && !readOnly ? (
            <button type="button" className={ui.btn} data-size="sm" onClick={onNewSecret}>
              <RefreshCw aria-hidden />
              {stream.hasPostbackSecret ? t('pb.secret.new') : t('pb.secret.create')}
            </button>
          ) : null}
        </div>
        <p className={ui.fieldHint}>{stream.hasPostbackSecret ? t('pb.secret.hint') : t('pb.secret.hintEmpty')}</p>
      </div>

      <div className={ui.field}>
        <p id={`${id}-events`} className={styles.groupLabel}>{t('pb.events.label')}</p>
        <ul aria-labelledby={`${id}-events`} className={styles.chips}>
          {EVENTS.map((event) => <li key={event}>{t(`pb.event.${event}`)}</li>)}
        </ul>
        <p className={styles.eventsHint}>{t('pb.events.hint')}</p>
      </div>

      <div className={ui.note}>
        <History aria-hidden />
        <p>{rich(t('pb.retry.text'), { minutes: <strong>{t('pb.retry.minutes')}</strong> })}</p>
      </div>

      <hr className={ui.divider} />

      <div>
        <div className={styles.testRow}>
          <button type="button" className={ui.btn} onClick={onTest} disabled={!canTest || testing || readOnly} aria-busy={testing || undefined} data-testid="postback-test">
            <Send aria-hidden />
            {testing ? t('pb.test.sending') : t('pb.test.button')}
          </button>
          <TestStatus test={test} testing={testing} canTest={canTest} error={testError} onDetails={onTestDetails} />
        </div>
        {test && test.status !== 'SENT' ? (
          <p className={styles.testWarn}><TriangleAlert aria-hidden />{test.responseCode === null ? t('pb.test.noAnswer') : t('pb.test.rejected')}</p>
        ) : null}
        <p className={styles.testNote}>{t('pb.test.note')}</p>
      </div>
    </section>
  );
}

function TestStatus({ test, testing, canTest, error, onDetails }: { test: PostbackTestResult | null; testing: boolean; canTest: boolean; error: string | null; onDetails: () => void }) {
  const { t } = useTranslation();
  if (testing) return <span className={styles.testText} role="status">{t('pb.test.waiting')}</span>;
  if (error) return <span className={styles.testText} role="status" data-testid="postback-test-status">{error}</span>;
  if (!canTest) return <span className={styles.testText}>{t('pb.test.saveFirst')}</span>;
  if (!test) return null;
  const at = test.deliveredAt ?? test.createdAt;
  return (
    <div className={styles.testStatus} role="status" data-testid="postback-test-status">
      <DeliveryBadge row={test} />
      <span className={styles.testText}>
        {tashkentClock(Date.parse(at))}
        {' · '}
        {test.responseCode === null ? t('pb.test.noResponse') : <>{t('pb.test.code')} <strong>{test.responseCode}</strong></>}
        {test.status === 'PENDING' && test.nextAttemptAt ? <> · {t('pb.test.next', { time: tashkentClock(Date.parse(test.nextAttemptAt)) })}</> : null}
      </span>
      <button type="button" className={ui.link} onClick={onDetails}>{t('pb.test.details')}</button>
    </div>
  );
}
