import { ChevronRight, ClipboardCheck, Info } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCallEvaluationQuery, useEvaluationQuotaQuery, useEvaluationTemplateQuery } from '../../../features/callEvaluation/api/evaluationQueries';
import { currentWeek, quotaState, scoreTone } from '../../../features/callEvaluation/lib/evaluationRules';
import { ScoreBreakdown } from '../../../features/callEvaluation/ui/ScoreParts';
import type { CallEvaluation, QuotaRow } from '../../../features/callEvaluation/model/evaluationTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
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
  /** Admin: bahoni ko'radi, baholamaydi (baholaydi — faqat nazoratchi). */
  readOnly?: boolean;
}

/**
 * «Sifat bahosi» (nazoratchi-baholash №129, TEL-12): pleyer yonida — tanlangan qo'ng'iroq operatorining haftalik
 * kvotasi, baho (mezonlar, ball, izoh) yoki «Baholanmagan» va baholash formasi. Server bermasa — halol izoh, pleyer va
 * boshqa kartalar ishlayveradi. Adminda — faqat ko'rish.
 */
export function EvaluationCard({ view, now, scorecardHref, readOnly = false }: EvaluationCardProps) {
  const { t } = useTranslation();
  const callId = view?.id ?? null;
  const template = useEvaluationTemplateQuery(Boolean(view));
  const evaluation = useCallEvaluationQuery(callId);
  const quota = useEvaluationQuotaQuery(currentWeek(now), Boolean(view));
  const [editing, setEditing] = useState(false);
  const missing = template.data?.available === false || evaluation.data?.available === false;
  const quotaRow = view && quota.data?.available ? quota.data.data.operators.find((row) => row.operatorId === view.call.operatorId) ?? null : null;
  const target = quota.data?.available ? quota.data.data.target : null;

  let body;
  if (!view) {
    body = <p className={page.muted}>{t('cev.card.pick')}</p>;
  } else if (missing) {
    body = (
      <div className={styles.missing} role="status" data-testid="evaluation-missing">
        <p className={styles.missingTitle}>{t('cev.card.missingTitle')}</p>
        <p className={styles.missingText}>{t(readOnly ? 'cev.card.missingTextAdmin' : 'cev.card.missingText')}</p>
      </div>
    );
  } else if (evaluation.isPending || (template.isPending && !evaluation.data)) {
    body = <div aria-hidden><span className={page.bone} style={{ width: '40%' }} /><span className={page.bone} style={{ width: '70%', marginTop: 10 }} /></div>;
  } else if (evaluation.isError || !evaluation.data?.available) {
    body = <LoadError variant="row" error={evaluation.error} onRetry={() => void evaluation.refetch()} title={t('cev.card.loadError')} />;
  } else if (evaluation.data.data) {
    body = <EvaluationResult evaluation={evaluation.data.data} now={now} />;
  } else if (view.state !== 'READY') {
    body = <p className={page.note} data-testid="evaluation-not-ready"><Info aria-hidden /><span>{t('cev.card.notReady')}</span></p>;
  } else if (readOnly) {
    body = <p className={page.muted} data-testid="evaluation-pending">{t('cev.card.notEvaluatedYet')}</p>;
  } else if (editing && template.data?.available) {
    body = <EvaluationForm view={view} template={template.data.data} onCancel={() => setEditing(false)} onDone={() => setEditing(false)} />;
  } else {
    body = (
      <div className={styles.pending} data-testid="evaluation-pending">
        <div className={styles.pendingBody}>
          <p className={styles.pendingTitle}>{t('cev.card.notEvaluated')}</p>
          <p className={styles.pendingText}>{t('cev.card.notEvaluatedText')}</p>
        </div>
        {template.isError ? (
          <LoadError variant="row" error={template.error} onRetry={() => void template.refetch()} title={t('cev.sc.loadError')} />
        ) : (
          <button type="button" className={page.primaryButton} disabled={!template.data?.available} onClick={() => setEditing(true)} data-testid="evaluation-start">
            <ClipboardCheck aria-hidden />{t('cev.card.evaluate')}
          </button>
        )}
      </div>
    );
  }

  return (
    <section className={page.card} aria-labelledby="call-quality-title" data-testid="call-evaluation">
      <div className={page.cardHead}>
        <h2 id="call-quality-title" className={page.cardTitle}>{t('cev.card.title')}</h2>
        <Link to={scorecardHref} className={page.headLink}>{t('cev.card.scorecard')}<ChevronRight aria-hidden /></Link>
      </div>
      {view && quotaRow && target !== null && !missing ? <QuotaLine row={quotaRow} target={target} now={now} /> : null}
      {body}
      {/* Telefon: havola kartaning pastida. */}
      <Link to={scorecardHref} className={page.footLink}>{t('cev.card.scorecard')}<ChevronRight aria-hidden /></Link>
    </section>
  );
}

/** «Dilnoza R. · bu hafta 2 / 5 baholandi · yana 3 ta» — TC1: baho saqlangach son oshadi. */
function QuotaLine({ row, target, now }: { row: QuotaRow; target: number; now: number }) {
  const { t } = useTranslation();
  const state = quotaState(row.evaluated, target, currentWeek(now), now);
  return (
    <p className={styles.quotaLine} data-testid="evaluation-quota" data-state={state}>
      <span>{t('cev.card.quota', { name: row.operatorName, done: row.evaluated, target })}</span>
      <span className={styles.chip} data-state={state}>{state === 'met' ? t('cev.card.quotaMet') : t('cev.card.quotaLeft', { count: target - row.evaluated })}</span>
    </p>
  );
}

function EvaluationResult({ evaluation, now }: { evaluation: CallEvaluation; now: number }) {
  const { t } = useTranslation();
  const tone = scoreTone(evaluation.percent);
  return (
    <div className={styles.form} data-testid="evaluation-result">
      <div className={styles.result}>
        <span className={styles.resultValue} data-testid="evaluation-score-total">{evaluation.total} <small>/ {evaluation.maxTotal}</small></span>
        <span className={styles.tone} data-tone={tone}>{t('cev.card.evaluated')} · {t(`cev.tone.${tone}`)}</span>
      </div>
      <ScoreBreakdown evaluation={evaluation} now={now} />
    </div>
  );
}
