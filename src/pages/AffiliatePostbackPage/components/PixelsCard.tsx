import { Check, CircleCheck, CircleX, Clock, Lock, Plus, RefreshCw, TriangleAlert } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router-dom';
import type { AffiliateStream } from '../../../features/affiliate/api/offersApi';
import type { IntegrationStream, JournalRow } from '../../../features/affiliateIntegrations/model/integrationTypes';
import { eventLabelKey } from '../../../features/affiliateIntegrations/ui/deliveryText';
import ui from '../../../features/affiliateIntegrations/ui/integrationUi.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { tashkentClock, tashkentDay } from '../../../shared/lib/tashkentTime';
import styles from '../AffiliatePostbackPage.module.css';

interface PixelsCardProps {
  stream: AffiliateStream & Partial<IntegrationStream>;
  metaPixelId: string;
  tiktokPixelId: string;
  errors: { meta: boolean; tiktok: boolean };
  readOnly: boolean;
  onMeta: (value: string) => void;
  onTiktok: (value: string) => void;
  /** Token kiritish rejimi: «Yangi token» / «Token qo‘shish» bosilgan. */
  tokenEditing: boolean;
  tokenDraft: string;
  tokenSaving: boolean;
  tokenError: string | null;
  onTokenEdit: () => void;
  onTokenDraft: (value: string) => void;
  onTokenCancel: () => void;
  onTokenSave: () => void;
  /** Oxirgi CAPI yuborish (BE-31 `GET /affiliate/capi-deliveries?streamId&limit=1`). */
  lastCapi: JournalRow | null;
  journalLink: string;
}

/**
 * «Piksellar» (sotuvchi-postback-piksel): Meta piksel ID, Meta CAPI tokeni (faqat yoziladi — saqlangach «••••••••
 * saqlangan», qayta ochilmaydi; BE-11 shifrlaydi) va TikTok piksel ID. CAPI xato bo'lsa — qizil holat va jurnalga havola.
 */
export function PixelsCard(props: PixelsCardProps) {
  const { stream, metaPixelId, tiktokPixelId, errors, readOnly, onMeta, onTiktok, tokenEditing, tokenDraft, tokenSaving, tokenError, onTokenEdit, onTokenDraft, onTokenCancel, onTokenSave, lastCapi, journalLink } = props;
  const { t } = useTranslation();
  const id = useId();
  const failed = lastCapi?.status === 'FAILED';

  return (
    <section className={ui.card} aria-labelledby={`${id}-h`} data-testid="pixels-card">
      <div className={ui.cardHead}>
        <div className={ui.cardTitle}>
          <h2 id={`${id}-h`}>{t('pb.px.title')}</h2>
          <p>{t('pb.px.text')}</p>
        </div>
      </div>
      <h3 className={ui.subhead}>{t('pb.px.meta')}</h3>
      <div className={ui.field}>
        <label htmlFor={`${id}-meta`} className={ui.fieldLabel}>{t('settings.metaPixel')}</label>
        <input
          id={`${id}-meta`}
          className={ui.input}
          inputMode="numeric"
          placeholder={t('settings.notSet')}
          maxLength={64}
          value={metaPixelId}
          disabled={readOnly}
          aria-invalid={errors.meta || undefined}
          onChange={(event) => onMeta(event.target.value)}
        />
        <p className={errors.meta ? ui.fieldError : ui.fieldHint}>{errors.meta ? <><CircleX aria-hidden />{t('settings.metaPixelError')}</> : t('pb.px.metaHint')}</p>
      </div>

      <div className={ui.field}>
        {tokenEditing ? (
          <>
            <label htmlFor={`${id}-token`} className={ui.fieldLabel}>{t('pb.capi.label')}</label>
            <div className={ui.inputBox} data-invalid={tokenError ? true : undefined}>
              <Lock aria-hidden />
              <input
                id={`${id}-token`}
                type="password"
                autoComplete="off"
                spellCheck={false}
                maxLength={512}
                placeholder={t('pb.capi.placeholder')}
                value={tokenDraft}
                aria-invalid={tokenError ? true : undefined}
                onChange={(event) => onTokenDraft(event.target.value)}
                data-testid="capi-token-input"
              />
            </div>
            {tokenError ? <p className={ui.fieldError} role="alert"><CircleX aria-hidden />{tokenError}</p> : <p className={ui.fieldHint}>{t('pb.capi.editHint')}</p>}
            <div className={styles.tokenActions}>
              <button type="button" className={ui.btn} data-size="sm" onClick={onTokenCancel} disabled={tokenSaving}>{t('pb.cancel')}</button>
              <button type="button" className={ui.btn} data-size="sm" data-tone="primary" onClick={onTokenSave} disabled={tokenSaving || !tokenDraft.trim()} aria-busy={tokenSaving || undefined}>
                <Check aria-hidden />
                {tokenSaving ? t('pb.saving') : t('pb.capi.save')}
              </button>
            </div>
          </>
        ) : (
          <>
            <p id={`${id}-capi`} className={ui.fieldLabel}>{t('pb.capi.label')}</p>
            <div className={ui.secretRow}>
              <div role="group" aria-labelledby={`${id}-capi`} className={ui.secret} data-testid="capi-token">
                <Lock aria-hidden />
                {stream.hasCapiToken ? (
                  <>
                    <span aria-hidden className={ui.secretDots}>••••••••</span>
                    <span className={ui.visuallyHidden}>{t('pb.secret.hidden')}</span>
                    <span className={ui.secretMeta}>{stream.capiTokenSetAt ? t('pb.secret.savedAt', { date: tashkentDay(stream.capiTokenSetAt) }) : t('pb.secret.saved')}</span>
                  </>
                ) : (
                  <span className={ui.secretMeta}>{t('settings.notSet')}</span>
                )}
              </div>
              {readOnly ? null : (
                <button type="button" className={ui.btn} data-size="sm" onClick={onTokenEdit}>
                  {stream.hasCapiToken ? <RefreshCw aria-hidden /> : <Plus aria-hidden />}
                  {stream.hasCapiToken ? t('pb.capi.replace') : t('pb.capi.add')}
                </button>
              )}
            </div>
            {stream.hasCapiToken ? <CapiStatus last={lastCapi} hasPixel={Boolean(stream.metaPixelId)} /> : null}
          </>
        )}
        {failed && !tokenEditing ? (
          <div className={`${ui.callout} ${styles.capiAlert}`} data-tone="danger" role="alert" data-testid="capi-alert">
            <TriangleAlert aria-hidden />
            <div>
              <p>{t('pb.capi.failTitle')}</p>
              <p>{t('pb.capi.failText')}</p>
              <Link to={journalLink} className={ui.link}>{t('pb.capi.toJournal')}</Link>
            </div>
          </div>
        ) : null}
        <p className={ui.fieldHint}>{t('pb.capi.hint')}</p>
      </div>

      <hr className={ui.divider} />
      <h3 className={ui.subhead}>{t('pb.px.tiktok')}</h3>
      <div className={ui.field}>
        <label htmlFor={`${id}-tiktok`} className={ui.fieldLabel}>{t('settings.tiktokPixel')}</label>
        <input
          id={`${id}-tiktok`}
          className={ui.input}
          placeholder={t('settings.notSet')}
          maxLength={64}
          value={tiktokPixelId}
          disabled={readOnly}
          aria-invalid={errors.tiktok || undefined}
          onChange={(event) => onTiktok(event.target.value)}
        />
        <p className={errors.tiktok ? ui.fieldError : ui.fieldHint}>{errors.tiktok ? <><CircleX aria-hidden />{t('settings.tiktokPixelError')}</> : t('pb.px.tiktokHint')}</p>
      </div>
    </section>
  );
}

/** «Oxirgi server hodisasi: 14:32 · Lead · L-1284 — Meta qabul qildi» yoki rad etildi / navbatda. */
function CapiStatus({ last, hasPixel }: { last: JournalRow | null; hasPixel: boolean }) {
  const { t } = useTranslation();
  if (!hasPixel) return <p className={styles.capiLine} data-tone="warning"><TriangleAlert aria-hidden /><span>{t('pb.capi.needPixel')}</span></p>;
  if (!last) return <p className={styles.capiLine}><Clock aria-hidden /><span>{t('pb.capi.noEvents')}</span></p>;
  const time = tashkentClock(Date.parse(last.deliveredAt ?? last.createdAt));
  const what = `${time} · ${t(eventLabelKey(last.event))}${last.leadId ? ` · ${leadNumber(last.leadId)}` : ''}`;
  if (last.status === 'SENT') return <p className={styles.capiLine} data-tone="success" data-testid="capi-last"><CircleCheck aria-hidden /><span>{t('pb.capi.lastOk', { what })}</span></p>;
  if (last.status === 'PENDING') return <p className={styles.capiLine} data-tone="warning" data-testid="capi-last"><Clock aria-hidden /><span>{t('pb.capi.lastPending', { what })}</span></p>;
  return <p className={styles.capiLine} data-tone="danger" data-testid="capi-last"><CircleX aria-hidden /><span>{t('pb.capi.lastFailed', { what })}</span></p>;
}
