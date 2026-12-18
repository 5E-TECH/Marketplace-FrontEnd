import { CircleCheck, CircleMinus, CircleX, Clock, Info, RefreshCw, ShieldAlert } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router-dom';
import { REJECT_REASON_MAX, SYSTEM_CHECKS, systemBlocked } from '../../../features/adminProducts/ui/adminProductModerationConfig';
import type { ChecklistItem } from '../../../features/moderationRules/lib/moderationRules';
import type { BannedGoods } from '../../../features/moderationRules/model/moderationRulesTypes';
import { decisionProgress, emptyDecision, type DecisionState } from '../model/decision';
import type { AdminProduct } from '../../../features/adminProducts/model/adminProductTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import styles from '../AdminModerationPage.module.css';

interface DecisionPanelProps {
  product: AdminProduct;
  state: DecisionState;
  onChange: (state: DecisionState) => void;
  onApprove: () => void;
  onReject: () => void;
  /** Boshqa admin qaror qilgan yoki mahsulot navbatda emas — hammasi o'chiq (8.1). */
  conflict: boolean;
  onReloadQueue: () => void;
  /** Telefonda tugmalar pastki panelda. */
  phone: boolean;
  /** «Tekshiruv» bandlari — taqiqlar va reklama qoidalari ro'yxatidan (FE-45). */
  checklist: readonly ChecklistItem[];
  /** Mahsulot toifasi tushgan taqiqlar (TC4); bo'sh — mos yo'q. */
  bannedHits: readonly BannedGoods[];
  categoryName: string | null;
}

/** TC4: toifa taqiqlangan ro'yxatda — ogohlantirish, band qizil, tasdiqlash yopiq. */
function BannedWarning({ hits, categoryName }: { hits: readonly BannedGoods[]; categoryName: string | null }) {
  const { t } = useTranslation();
  const first = hits[0];
  return (
    <div className={styles.bannedWarning} role="alert" data-testid="moderation-banned-warning">
      <ShieldAlert aria-hidden />
      <div>
        <p className={styles.bannedWarningTitle}>{t('bn.warn.title')}</p>
        <p>{t('bn.warn.text', { category: categoryName ?? first.categoryName ?? '—', names: hits.map((item) => `«${item.name}»`).join(', ') })}</p>
        <p className={styles.bannedWarningBasis}>{t('bn.warn.basis', { basis: first.basis })}</p>
        <Link to="/admin/moderation/banned" className={styles.systemLink}>{t('bn.warn.link')}</Link>
      </div>
    </div>
  );
}

/** «Qaror — mahsulotni admin tasdiqlaydi» (admin-moderatsiya): tekshiruv, tizim tekshiruvi, sabab, tugmalar. */
export function DecisionPanel({ product, state, onChange, onApprove, onReject, conflict, onReloadQueue, phone, checklist, bannedHits, categoryName }: DecisionPanelProps) {
  const { t } = useTranslation();
  const reasonId = useId();
  const progress = decisionProgress(checklist, state);
  const blocked = systemBlocked(product);
  const shop = product.shop?.name || t('moderation.field.shop');

  return (
    <div className={styles.decisionBody}>
      {conflict ? (
        <div className={styles.conflict} role="status">
          <Info aria-hidden />
          <div>
            <p className={styles.conflictTitle}>{t('moderation.conflictTitle')}</p>
            <p>{t('moderation.conflictText')}</p>
            <button type="button" className={styles.smallButton} onClick={onReloadQueue}>
              <RefreshCw aria-hidden />
              {t('moderation.reloadQueue')}
            </button>
          </div>
        </div>
      ) : null}

      {bannedHits.length && !conflict ? <BannedWarning hits={bannedHits} categoryName={categoryName} /> : null}

      <div>
        <h3 className={styles.blockTitle}>{t('moderation.check')} <span>{t('moderation.checkHint')}</span></h3>
        <p className={styles.checkText}>{t('moderation.checkText')}</p>
        <div className={styles.rules}>
          {checklist.map((rule) => {
            if (rule.blocked) {
              return (
                <div key={rule.key} className={styles.rule} data-blocked data-testid={`moderation-rule-${rule.key}`}>
                  <CircleX aria-hidden />
                  <span className={styles.ruleText}>
                    <span>{rule.title}</span>
                    <span>{rule.blocked}</span>
                  </span>
                </div>
              );
            }
            return rule.applies ? (
              <label key={rule.key} className={styles.rule} data-testid={`moderation-rule-${rule.key}`}>
                <span className={styles.box}>
                  <input
                    type="checkbox"
                    checked={Boolean(state.checks[rule.key])}
                    disabled={conflict}
                    onChange={(event) => onChange({ ...state, checks: { ...state.checks, [rule.key]: event.target.checked } })}
                  />
                  <svg viewBox="0 0 14 14" aria-hidden><path d="M3 7.2 5.8 10 11 4" /></svg>
                </span>
                <span className={styles.ruleText}>
                  <span>{rule.title}</span>
                  {rule.hint ? <span>{rule.hint}</span> : null}
                </span>
              </label>
            ) : (
              <div key={rule.key} className={styles.rule} data-na>
                <CircleMinus aria-hidden />
                <span className={styles.ruleText}>
                  <span>{rule.title}</span>
                  <span>{rule.naHint}</span>
                </span>
              </div>
            );
          })}
        </div>
        <p className={styles.progress} data-complete={progress.complete || undefined} aria-live="polite">
          {progress.complete ? <CircleCheck aria-hidden /> : <Clock aria-hidden />}
          {t('moderation.progress', { total: progress.total, done: progress.done })}
        </p>
      </div>

      <div>
        <p className={styles.systemTitle}>{t('moderation.system')}</p>
        <ul className={styles.system}>
          {SYSTEM_CHECKS.map((check) => {
            const passes = check.passes(product);
            return (
              <li key={check.key} data-fail={passes ? undefined : true}>
                {passes ? <CircleCheck aria-hidden /> : <CircleX aria-hidden />}
                <span>
                  {t(passes ? check.ok : check.fail)}
                  {!passes && check.key === 'fiscal' ? <Link to={`/admin/products/${encodeURIComponent(product.id)}`} className={styles.systemLink}>{t('moderation.system.fiscalLink')}</Link> : null}
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      <div>
        <div className={styles.reasonHead}>
          <label htmlFor={reasonId}>{t('moderation.reason')}</label>
          <span>{t('moderation.reasonRequired')}</span>
        </div>
        <textarea
          id={reasonId}
          className={styles.textarea}
          value={state.reason}
          maxLength={REJECT_REASON_MAX}
          disabled={conflict}
          placeholder={t('moderation.reasonPlaceholder')}
          onChange={(event) => onChange({ ...state, reason: event.target.value })}
        />
        <p className={styles.reasonHint}>{t('moderation.reasonVisible', { shop })}</p>
      </div>

      <div className={styles.decide}>
        {phone ? null : (
          <div className={styles.actions}>
            <button type="button" className={styles.approve} disabled={conflict || !progress.complete || blocked} onClick={onApprove} aria-keyshortcuts="Control+Enter" aria-describedby={blocked || progress.blocked ? `${reasonId}-blocked` : undefined}>
              {t('moderation.approve')}
              <kbd>Ctrl+Enter</kbd>
            </button>
            <button type="button" className={styles.reject} disabled={conflict} onClick={onReject}>{t('moderation.reject')}</button>
            <button type="button" className={styles.cancel} disabled={conflict} onClick={() => onChange(emptyDecision())}>{t('moderation.cancel')}</button>
          </div>
        )}
        {blocked && !conflict ? <p className={styles.blocked} id={`${reasonId}-blocked`}><CircleX aria-hidden />{t('moderation.systemBlocked')}</p> : null}
        {!blocked && progress.blocked && !conflict ? <p className={styles.blocked} id={`${reasonId}-blocked`}><CircleX aria-hidden />{t('bn.warn.blocked')}</p> : null}
        <ul className={styles.notes}>
          <li><Info aria-hidden />{t('moderation.afterApprove')}</li>
          <li><Info aria-hidden />{t('moderation.afterApproveCatalog')}</li>
        </ul>
      </div>
    </div>
  );
}
