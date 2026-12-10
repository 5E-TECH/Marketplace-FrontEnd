import { CircleAlert, CircleCheck, CircleX, ExternalLink, Eye, EyeOff, FileText, Info, TriangleAlert, ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import { money } from '../../../features/financeWithdrawals/lib/withdrawalView';
import type { Withdrawal } from '../../../features/financeWithdrawals/model/withdrawalTypes';
import type { SelfEmployedApplication, SelfEmployedDetail } from '../../../features/selfEmployedReview/model/selfEmployedTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import { CheckBox } from '../../../shared/ui/CheckBox/CheckBox';
import { duration, firstSentence, fullDayClock } from '../../../features/financeWithdrawals/lib/withdrawalText';
import { REVIEW_LIMIT_MS, type ReviewEnv } from '../model/reviewEnv';
import { ReviewAvatar, ReviewChip } from './reviewBits';
import styles from '../AdminSelfEmployedPage.module.css';

const CHECKS = ['jsh.check.pinfl', 'jsh.check.status', 'jsh.check.activity', 'jsh.check.name'] as const;

interface DetailProps {
  item: SelfEmployedApplication;
  detail: SelfEmployedDetail | undefined;
  env: ReviewEnv;
  /** Navbatda eng eskisi — «avval shuni ko'rib chiqing». */
  oldest: boolean;
  /** Sotuvchining oxirgi pul yechish so'rovi (rad etilgan bo'lsa — sababi izohda). */
  lastWithdrawal: Withdrawal | null;
  saving: boolean;
  onReveal: () => Promise<string>;
  onOpenDocument: () => void;
  documentBusy: boolean;
  onApprove: () => void;
  onReject: () => void;
}

/**
 * Tanlangan JShShIR so'rovi (admin-jshshir): sotuvchi, JShShIR (to'liq ko'rish — auditga yoziladi), faoliyat turi,
 * kutish va 24 soatlik muddat, to'lov kutayotgan pul, sotuvchi yuborgan ma'lumot, tekshiruv ro'yxati (4 band
 * belgilanmaguncha «Tasdiqlash» o'chiq), hujjat va qaror. Admin faqat ko'radi — qarorni moliya qabul qiladi.
 */
export function ReviewDetail({ item, detail, env, oldest, lastWithdrawal, saving, onReveal, onOpenDocument, documentBusy, onApprove, onReject }: DetailProps) {
  const { t } = useTranslation();
  const [checked, setChecked] = useState<ReadonlySet<number>>(() => new Set());
  const [pinfl, setPinfl] = useState<string | null>(null);
  const [revealing, setRevealing] = useState(false);
  const pending = item.status === 'PENDING';
  const waited = env.now - Date.parse(item.submittedAt);
  const late = pending && waited > REVIEW_LIMIT_MS;
  const available = detail?.available ?? item.available ?? null;
  const uploaded = detail?.documentUploadedAt ?? null;
  const allChecked = checked.size === CHECKS.length;

  const reveal = async () => {
    if (pinfl) {
      setPinfl(null);
      return;
    }
    setRevealing(true);
    try {
      setPinfl(await onReveal());
    } catch {
      // Xato toastda ko'rsatildi (`onReveal`).
    } finally {
      setRevealing(false);
    }
  };

  const toggle = (index: number, value: boolean) => setChecked((current) => {
    const next = new Set(current);
    if (value) next.add(index);
    else next.delete(index);
    return next;
  });

  let payNote = null;
  if (pending && available !== null && available > 0) {
    payNote = (
      <div className={styles.note} role="note" data-testid="review-pay-note">
        <TriangleAlert aria-hidden />
        <div>
          <p>{t('jsh.note.payTitle', { amount: money(available) })}</p>
          <p>
            {lastWithdrawal && lastWithdrawal.status === 'REJECTED'
              ? t('jsh.note.payRejected', { date: fullDayClock(lastWithdrawal.createdAt), amount: money(lastWithdrawal.amount), reason: firstSentence(lastWithdrawal.rejectReason) })
              : t('jsh.note.payText')}
          </p>
        </div>
      </div>
    );
  } else if (pending && available === 0) {
    payNote = (
      <div className={styles.note} data-tone="neutral" role="note">
        <Info aria-hidden />
        <div><p>{t('jsh.note.zero')}</p></div>
      </div>
    );
  }

  return (
    <div className={styles.detail} role="region" aria-labelledby={`review-${item.id}`} data-testid="review-detail">
      <div className={styles.detailHead}>
        <ReviewAvatar name={item.fullName} large />
        <div>
          <div className={styles.detailTitle}>
            <h2 id={`review-${item.id}`}>{item.fullName}</h2>
            <ReviewChip item={item} now={env.now} />
          </div>
          <p>{t('jsh.detail.sub', { name: shortPersonName(item.fullName), date: fullDayClock(item.submittedAt) })}</p>
        </div>
        {env.isAdmin ? (
          <Link className={styles.cardLink} to={`/admin/users/${encodeURIComponent(String(item.affiliateId))}`}>
            {t('jsh.detail.card')}
            <ArrowRight aria-hidden />
          </Link>
        ) : null}
      </div>

      {late ? (
        <div className={styles.note} data-tone="danger" role="note">
          <CircleAlert aria-hidden />
          <div>
            <p>{t('jsh.note.lateTitle')}</p>
            <p>
              {t('jsh.note.lateText', { waiting: duration(waited, t), late: duration(waited - REVIEW_LIMIT_MS, t) })}
              {oldest ? ` ${t('jsh.note.lateOldest')}` : ''}
            </p>
          </div>
        </div>
      ) : null}

      <dl className={styles.facts}>
        <div>
          <dt>{t('jsh.detail.pinfl')}</dt>
          <dd data-testid="review-pinfl">
            {pinfl ?? `···· ${item.pinflLast4 ?? '—'}`}
            {env.canAct ? (
              <button
                type="button"
                className={styles.iconButton}
                aria-label={pinfl ? t('jsh.detail.hide') : t('jsh.detail.reveal')}
                title={pinfl ? t('jsh.detail.hide') : t('jsh.detail.revealTitle')}
                aria-pressed={Boolean(pinfl)}
                disabled={revealing}
                onClick={() => void reveal()}
                data-testid="review-reveal"
              >
                {pinfl ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
              </button>
            ) : null}
          </dd>
        </div>
        <div>
          <dt>{t('jsh.detail.activity')}</dt>
          <dd>{t('jsh.detail.activityValue')}</dd>
        </div>
        {pending ? (
          <>
            <div>
              <dt>{t('jsh.detail.waiting')}</dt>
              <dd>{duration(waited, t)}</dd>
            </div>
            <div>
              <dt>{t('jsh.detail.deadline')}</dt>
              <dd data-danger={late || undefined}>
                {late ? t('jsh.detail.late', { late: duration(waited - REVIEW_LIMIT_MS, t) }) : t('jsh.detail.left', { left: duration(REVIEW_LIMIT_MS - waited, t) })}
              </dd>
            </div>
          </>
        ) : (
          <div>
            <dt>{t('jsh.detail.checked')}</dt>
            <dd>{item.checkedAt ? t('jsh.detail.checkedValue', { who: env.staff(item.checkedBy, item.checkedByName), date: fullDayClock(item.checkedAt) }) : '—'}</dd>
          </div>
        )}
      </dl>

      {payNote}

      {item.status === 'REJECTED' && (item.reason || item.comment) ? (
        <div className={styles.decided} data-testid="review-decided">
          <p>{t('jsh.decided.reason')}</p>
          <p>{item.reason ? t(`jsh.reason.${item.reason}`) : item.reasonText}{item.comment ? `. ${item.comment}` : ''}</p>
        </div>
      ) : null}

      <div className={styles.columns}>
        <div>
          <p className={styles.label}>{t('jsh.sent.title')}</p>
          <dl className={styles.sent}>
            <div><dt>{t('jsh.sent.name')}</dt><dd>{item.fullName}<small>{t('jsh.sent.nameHint')}</small></dd></div>
            <div><dt>{t('jsh.sent.activity')}</dt><dd>{item.activity}<small>{t('jsh.sent.activityHint')}</small></dd></div>
            <div><dt>{t('jsh.sent.auto')}</dt><dd data-muted>{t('jsh.sent.autoValue')}</dd></div>
          </dl>
          {pending ? (
            <>
              <p className={styles.label}>{t('jsh.check.title')}</p>
              <ul className={styles.checklist} data-testid="review-checklist">
                {CHECKS.map((key, index) => (
                  <li key={key}>
                    <CheckBox
                      id={`review-check-${item.id}-${index}`}
                      checked={checked.has(index)}
                      disabled={!env.canAct}
                      onChange={(event) => toggle(index, event.target.checked)}
                    />
                    <label htmlFor={`review-check-${item.id}-${index}`}>{t(key)}</label>
                  </li>
                ))}
              </ul>
              {env.canAct && !allChecked ? <p className={styles.checkHint}>{t('jsh.check.hint')}</p> : null}
            </>
          ) : null}
        </div>
        <div>
          <p className={styles.label}>{t('jsh.doc.title')}</p>
          {item.documentName ? (
            <div className={styles.doc}>
              <span className={styles.docIcon} aria-hidden><FileText /></span>
              <span>
                <strong>{item.documentName}</strong>
                <span className={styles.small}>{uploaded ? t('jsh.doc.uploaded', { date: fullDayClock(uploaded) }) : t('jsh.doc.privateShort')}</span>
              </span>
              {env.canAct ? (
                <button type="button" className={styles.smallButton} title={t('jsh.doc.private')} disabled={documentBusy} onClick={onOpenDocument} data-testid="review-document">
                  <ExternalLink aria-hidden />
                  {t('jsh.doc.open')}
                </button>
              ) : null}
            </div>
          ) : (
            <p className={styles.small}>{t('jsh.doc.none')}</p>
          )}
          <div className={styles.preview}>
            <FileText aria-hidden />
            <span>{env.canAct ? t('jsh.doc.preview') : t('jsh.doc.previewAdmin')}</span>
          </div>
        </div>
      </div>

      {pending ? (
        <div className={styles.foot}>
          <p data-testid={env.canAct ? undefined : 'review-readonly'}>{env.canAct ? t('jsh.foot') : t('jsh.readOnly')}</p>
          {env.canAct ? (
            <div className={styles.footActions}>
              <button type="button" className={`${ui.btn} ${ui.dangerSoft}`} disabled={saving} onClick={onReject} data-testid="review-reject">
                <CircleX aria-hidden />
                {t('jsh.action.reject')}
              </button>
              <button type="button" className={`${ui.btn} ${ui.primary}`} disabled={!allChecked || saving} onClick={onApprove} data-testid="review-approve">
                <CircleCheck aria-hidden />
                {t('jsh.action.approve')}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
