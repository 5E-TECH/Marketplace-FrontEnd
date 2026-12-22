import { ChevronRight, ClipboardCheck, Info } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCurrentUserQuery } from '../../../features/auth/api/useCurrentUserQuery';
import { useCallReviewQuery, useReviewQuotaQuery, useReviewTemplateQuery } from '../../../features/callEvaluation/api/evaluationQueries';
import { currentWeek, emptyQuotaRow, quotaStateOf, scoreText, scoreTone } from '../../../features/callEvaluation/lib/evaluationRules';
import { ScoreBreakdown } from '../../../features/callEvaluation/ui/ScoreParts';
import type { CallReview, QuotaRow } from '../../../features/callEvaluation/model/evaluationTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortOptionalName } from '../../../shared/lib/personName';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import type { CallView } from '../model/callView';
import page from '../SupervisorRecordingsPage.module.css';
import { EvaluationForm } from './EvaluationForm';
import styles from './Evaluation.module.css';

interface EvaluationCardProps {
  view: CallView | null;
  now: number;
  /** «Baholash varaqasi ›» — nazoratchida faqat ko'rish, adminda tahrir. */
  scorecardHref: string;
  /** Admin, superadmin: varaqa hali kiritilmagan bo'lsa — «Varaqani kiritish» havolasi. */
  admin?: boolean;
}

const Bones = () => <div aria-hidden><span className={page.bone} style={{ width: '40%' }} /><span className={page.bone} style={{ width: '70%', marginTop: 10 }} /></div>;

/**
 * «Sifat bahosi» (nazoratchi-baholash №129, TEL-12; backend BE-89): pleyer yonida — tanlangan qo'ng'iroq operatorining
 * haftalik kvotasi, baho (mezonlar, ball, izoh) yoki «Baholanmagan» va baholash formasi. Baholaydi — nazoratchi, admin va
 * superadmin; faqat suhbat bo'lgan va yozuvi saqlangan qo'ng'iroq, o'z qo'ng'irog'i emas. Varaqa hali kiritilmagan bo'lsa —
 * izoh; server bermasa — halol izoh, pleyer va boshqa kartalar ishlayveradi.
 */
export function EvaluationCard({ view, now, scorecardHref, admin = false }: EvaluationCardProps) {
  const { t } = useTranslation();
  const me = useCurrentUserQuery().data?.id ?? null;
  const call = view?.call ?? null;
  const template = useReviewTemplateQuery(Boolean(view));
  const review = useCallReviewQuery(call);
  const quota = useReviewQuotaQuery(currentWeek(now), Boolean(view));
  const [editing, setEditing] = useState(false);
  const missing = template.data?.available === false || review.data?.available === false;
  const quotaData = quota.data?.available ? quota.data.data : null;
  // Operator kvotada bo'lmasa (shu haftada suhbat ham, baho ham yo'q) — 0 ta.
  const quotaRow = call && quotaData
    ? quotaData.operators.find((row) => row.operatorId === call.operatorId) ?? emptyQuotaRow(call.operatorId, quotaData.required, quotaData.closed)
    : null;
  // BE-89: faqat suhbat bo'lgan va yozuvi saqlangan (muddati o'tmagan) qo'ng'iroq baholanadi.
  const reviewable = view?.state === 'READY' && call?.endReason === 'ANSWERED';
  const own = Boolean(me && call && call.operatorId === me);

  let body;
  if (!view) {
    body = <p className={page.muted}>{t('cev.card.pick')}</p>;
  } else if (missing) {
    body = (
      <div className={styles.missing} role="status" data-testid="evaluation-missing">
        <p className={styles.missingTitle}>{t('cev.card.missingTitle')}</p>
        <p className={styles.missingText}>{t('cev.card.missingText')}</p>
      </div>
    );
  } else if (review.isPending) {
    body = <Bones />;
  } else if (review.isError || !review.data?.available) {
    body = <LoadError variant="row" error={review.error} onRetry={() => void review.refetch()} title={t('cev.card.loadError')} />;
  } else if (review.data.data) {
    body = <EvaluationResult review={review.data.data} now={now} mine={review.data.data.reviewerId === me} />;
  } else if (!reviewable) {
    body = <p className={page.note} data-testid="evaluation-not-ready"><Info aria-hidden /><span>{t('cev.card.notReady')}</span></p>;
  } else if (own) {
    body = <p className={page.note} data-testid="evaluation-own"><Info aria-hidden /><span>{t('cev.card.own')}</span></p>;
  } else if (template.isPending) {
    body = <Bones />;
  } else if (template.isError || !template.data?.available) {
    body = <LoadError variant="row" error={template.error} onRetry={() => void template.refetch()} title={t('cev.sc.loadError')} />;
  } else if (template.data.data === null) {
    body = (
      <div className={styles.missing} role="status" data-testid="evaluation-no-template">
        <p className={styles.missingTitle}>{t('cev.card.noTemplateTitle')}</p>
        <p className={styles.missingText}>{t(admin ? 'cev.card.noTemplateAdmin' : 'cev.card.noTemplateText')}</p>
      </div>
    );
  } else if (editing) {
    body = <EvaluationForm view={view} template={template.data.data} onCancel={() => setEditing(false)} onDone={() => setEditing(false)} />;
  } else {
    body = (
      <div className={styles.pending} data-testid="evaluation-pending">
        <div className={styles.pendingBody}>
          <p className={styles.pendingTitle}>{t('cev.card.notEvaluated')}</p>
          <p className={styles.pendingText}>{t('cev.card.notEvaluatedText')}</p>
        </div>
        <button type="button" className={page.primaryButton} onClick={() => setEditing(true)} data-testid="evaluation-start">
          <ClipboardCheck aria-hidden />{t('cev.card.evaluate')}
        </button>
      </div>
    );
  }

  return (
    <section className={page.card} aria-labelledby="call-quality-title" data-testid="call-evaluation">
      <div className={page.cardHead}>
        <h2 id="call-quality-title" className={page.cardTitle}>{t('cev.card.title')}</h2>
        <Link to={scorecardHref} className={page.headLink}>{t('cev.card.scorecard')}<ChevronRight aria-hidden /></Link>
      </div>
      {call && quotaRow && !missing ? <QuotaLine row={quotaRow} name={shortOptionalName(call.operatorName) || `#${call.operatorId}`} /> : null}
      {body}
      {/* Telefon: havola kartaning pastida. */}
      <Link to={scorecardHref} className={page.footLink}>{t('cev.card.scorecard')}<ChevronRight aria-hidden /></Link>
    </section>
  );
}

/** «Dilnoza R. · bu hafta 2 / 5 baholandi · yana 3 ta» — TC1: baho saqlangach son oshadi. */
function QuotaLine({ row, name }: { row: QuotaRow; name: string }) {
  const { t } = useTranslation();
  const state = quotaStateOf(row);
  return (
    <p className={styles.quotaLine} data-testid="evaluation-quota" data-state={state}>
      <span>{t('cev.card.quota', { name, done: row.reviews, target: row.required })}</span>
      <span className={styles.chip} data-state={state}>{state === 'met' ? t('cev.card.quotaMet') : t('cev.card.quotaLeft', { count: row.missing })}</span>
    </p>
  );
}

function EvaluationResult({ review, now, mine }: { review: CallReview; now: number; mine: boolean }) {
  const { t } = useTranslation();
  const tone = scoreTone(review.total);
  return (
    <div className={styles.form} data-testid="evaluation-result">
      <div className={styles.result}>
        <span className={styles.resultValue} data-testid="evaluation-score-total">{scoreText(review.total)} <small>/ 100</small></span>
        <span className={styles.tone} data-tone={tone}>{t('cev.card.evaluated')} · {t(`cev.tone.${tone}`)}</span>
        <span className={styles.version}>{t('cev.card.version', { version: review.templateVersion })}</span>
      </div>
      <ScoreBreakdown review={review} now={now} by={mine ? t('cev.you') : null} />
    </div>
  );
}
