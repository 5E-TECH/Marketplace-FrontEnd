import { CircleX, Info } from 'lucide-react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { MAX_ATTEMPTS } from '../lib/integrations';
import type { DeliveryDetail, JournalRow } from '../model/integrationTypes';
import { DeliveryBadge } from './DeliveryBadge';
import { eventText } from './deliveryText';
import styles from './DeliveryDetails.module.css';

interface DeliveryDetailsProps {
  row: JournalRow;
  /** Tafsilot [taklif §2] — `null`: hali yuklanmoqda yoki serverda yo'q. */
  detail: DeliveryDetail | null;
  detailState: 'loading' | 'ready' | 'missing';
  /** Sinov natijasi: so'rov manzili va treker javobi tafsilotsiz ham bor. */
  fallbackUrl?: string | null;
  fallbackBody?: string | null;
}

/**
 * Yuborish tafsiloti (sotuvchi-yuborish-jurnali «So‘rov va javob», sotuvchi-postback-piksel «Sinov natijasi»): holat,
 * urinishlar, javob kodi, keyingi/oxirgi urinish; CAPI xatosi (BE-31 `lastError`); urinishlar ro'yxati, so'rov va
 * treker javobi — taklif (§2), kelmasa izoh. Token va telefon hech qachon ko'rsatilmaydi (backend ham bermaydi).
 */
export function DeliveryDetails({ row, detail, detailState, fallbackUrl, fallbackBody }: DeliveryDetailsProps) {
  const { t } = useTranslation();
  const clock = (value: string | null) => (value ? tashkentClock(Date.parse(value)) : '—');
  const lastLabel = row.status === 'PENDING' ? t('pb.detail.next') : row.status === 'SENT' ? t('pb.detail.sentAt') : t('pb.detail.lastAttempt');
  const lastValue = row.status === 'PENDING' ? clock(row.nextAttemptAt) : row.status === 'SENT' ? clock(row.deliveredAt) : lastAttemptTime(detail);
  const request = detail?.request ?? (fallbackUrl ? { method: 'GET', url: fallbackUrl, headers: {}, body: null } : null);
  const response = detail?.response ?? (fallbackBody !== undefined && fallbackBody !== null ? { status: row.responseCode, body: fallbackBody } : null);

  return (
    <div className={styles.details}>
      <dl className={styles.grid}>
        <div>
          <dt>{t('pb.detail.status')}</dt>
          <dd><DeliveryBadge row={row} /></dd>
        </div>
        <div>
          <dt>{t('pb.detail.attempts')}</dt>
          <dd>{row.attempts} / {MAX_ATTEMPTS}</dd>
        </div>
        <div>
          <dt>{t('pb.detail.code')}</dt>
          <dd data-bad={row.responseCode !== null && row.responseCode >= 400 ? true : undefined}>{row.responseCode ?? '—'}</dd>
        </div>
        <div>
          <dt>{row.event === 'test' || row.status === 'SENT' ? t('pb.detail.event') : lastLabel}</dt>
          <dd>{row.event === 'test' || row.status === 'SENT' ? eventText(t, row) : lastValue}</dd>
        </div>
      </dl>

      {row.lastError ? (
        <div className={styles.error} role="note" data-testid="delivery-last-error">
          <CircleX aria-hidden />
          <p><strong>{row.kind === 'capi' ? t('pb.detail.metaError') : t('pb.detail.error')}</strong> {row.lastError}</p>
        </div>
      ) : null}

      {detail && detail.attempts.length ? (
        <section className={styles.block} aria-label={t('pb.detail.attemptList')}>
          <h4>{t('pb.detail.attemptList')}</h4>
          <ol className={styles.attempts}>
            {detail.attempts.map((attempt) => (
              <li key={attempt.number}>
                <span>{t('pb.detail.attemptN', { n: attempt.number, time: clock(attempt.at) })}</span>
                <span>{attempt.responseCode !== null ? t('pb.detail.attemptCode', { code: attempt.responseCode }) : attempt.error ?? t('pb.test.noResponse')}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {request ? (
        <section className={styles.block}>
          <h4>{t('pb.detail.request')}</h4>
          <pre className={styles.code} data-testid="delivery-request">{[
            `${request.method} ${request.url}`,
            ...Object.entries(request.headers).map(([name, value]) => `${name}: ${value}`),
            ...(request.body ? ['', request.body] : []),
          ].join('\n')}</pre>
        </section>
      ) : null}

      {response ? (
        <section className={styles.block}>
          <h4>{row.kind === 'capi' ? t('pb.detail.metaResponse') : t('pb.detail.response')}</h4>
          <pre className={styles.code}>{[response.status ?? t('pb.test.noResponse'), ...(response.body ? ['', response.body] : [])].join('\n')}</pre>
        </section>
      ) : null}

      {detailState === 'missing' && !request ? (
        <p className={styles.missing}><Info aria-hidden />{t('pb.detail.missing')}</p>
      ) : null}
      {detailState === 'loading' ? <p className={styles.missing} aria-busy="true">{t('pb.detail.loading')}</p> : null}
    </div>
  );
}

function lastAttemptTime(detail: DeliveryDetail | null): string {
  const last = detail?.attempts.at(-1);
  return last ? tashkentClock(Date.parse(last.at)) : '—';
}
