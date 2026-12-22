import { ChevronDown, ClipboardCheck, ClipboardList } from 'lucide-react';
import { useState } from 'react';
import { MY_EVALUATIONS_LIMIT } from '../../features/callEvaluation/api/evaluationApi';
import { useMyEvaluationsQuery } from '../../features/callEvaluation/api/evaluationQueries';
import { whenText } from '../../features/callEvaluation/lib/whenText';
import { ScoreBadge, ScoreBreakdown } from '../../features/callEvaluation/ui/ScoreParts';
import type { CallEvaluation, MyEvaluationsPage } from '../../features/callEvaluation/model/evaluationTypes';
import { OperatorPhoneStub } from '../../features/operator/ui/OperatorPhoneStub';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { leadNumber } from '../../shared/lib/leadNumber';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { useNow } from '../../shared/lib/useNow';
import { LoadError } from '../../shared/ui/LoadError/LoadError';
import { usePageBack } from '../../shared/ui/PageHeader/pageTitle';
import { Pager } from '../../shared/ui/Pager/Pager';
import { StatsTabs } from '../OperatorStatsPage/components/StatsTabs';
import styles from './OperatorEvaluationsPage.module.css';

type Translate = ReturnType<typeof useTranslation>['t'];

/**
 * «Sifat baholarim» (operator-baholarim №112, TEL-12; FE-64): Statistikam ichidagi tab — o'rtacha baho (30 kun),
 * shu haftada baholangan qo'ng'iroqlar (kvota 5), baholar ro'yxati (ball, nazoratchi izohi, mezonlar). Operator faqat
 * o'z baholarini ko'radi. Taklif API `GET /operator/evaluations`; server bermasa — halol izoh.
 */
export default function OperatorEvaluationsPage() {
  usePageBack('none');
  const phone = useMediaQuery('(max-width: 767.98px)');
  return phone ? <PhoneView /> : <DesktopView />;
}

function DesktopView() {
  const { t } = useTranslation();
  const now = useNow();
  const [page, setPage] = useState(1);
  const query = useMyEvaluationsQuery(page);
  const result = query.data?.available ? query.data.data : null;
  const missing = query.data?.available === false;

  return (
    <div className={styles.page} data-testid="operator-evaluations-page">
      <StatsTabs current="evaluations" />
      {missing ? (
        <section className={styles.card} aria-labelledby="evaluations-title">
          <div className={styles.headText}><h2 id="evaluations-title">{t('cev.op.title')}</h2></div>
          <div className={styles.empty} role="status" data-testid="operator-evaluations-missing">
            <span className={styles.emptyIcon} aria-hidden><ClipboardList /></span>
            <h3>{t('cev.op.missingTitle')}</h3>
            <p>{t('cev.op.missingText')}</p>
          </div>
        </section>
      ) : (
        <>
          <SummaryCard t={t} result={result} loading={query.isPending} now={now} />
          <section className={styles.card} aria-labelledby="evaluations-title" aria-busy={query.isFetching || undefined} data-testid="operator-evaluations">
            <div className={styles.headText}>
              <h2 id="evaluations-title">{t('cev.op.title')}</h2>
              <p>{t('cev.op.sub')}</p>
            </div>
            {query.isPending ? (
              <p className={styles.loading} role="status"><span className={styles.ring} aria-hidden />{t('cev.op.loading')}</p>
            ) : !result ? (
              <LoadError variant="row" error={query.error} onRetry={() => void query.refetch()} title={t('cev.op.error')} />
            ) : result.items.length === 0 ? (
              <div className={styles.empty} data-testid="operator-evaluations-empty">
                <span className={styles.emptyIcon} aria-hidden><ClipboardCheck /></span>
                <h3>{t('cev.op.emptyTitle')}</h3>
                <p>{t('cev.op.emptyText')}</p>
              </div>
            ) : (
              <>
                <ul className={styles.list} aria-label={t('cev.op.title')}>
                  {result.items.map((item) => <EvaluationRow key={item.id} t={t} item={item} now={now} />)}
                </ul>
                {result.total > MY_EVALUATIONS_LIMIT ? (
                  <Pager page={result.page} pageSize={MY_EVALUATIONS_LIMIT} total={result.total} onPage={setPage} totalLabel={t('cev.op.pagerTotal', { total: result.total })} />
                ) : null}
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}

/** KPI: o'rtacha baho (oxirgi 30 kun), shu hafta baholangan / kvota, oxirgi baho. */
function SummaryCard({ t, result, loading, now }: { t: Translate; result: MyEvaluationsPage | null; loading: boolean; now: number }) {
  if (!result) {
    return loading ? (
      <section className={styles.card} aria-hidden>
        <div className={styles.tiles}>
          {[0, 1, 2].map((index) => (
            <div key={index} className={styles.tile}>
              <span className={styles.skeleton} style={{ width: 90, height: 12 }} />
              <span className={styles.skeleton} style={{ width: 64, height: 28 }} />
              <span className={styles.skeleton} style={{ width: 140, height: 10 }} />
            </div>
          ))}
        </div>
      </section>
    ) : null;
  }
  const { summary } = result;
  const last = result.page === 1 ? result.items[0] ?? null : null;
  return (
    <section className={styles.card} aria-label={t('cev.op.title')} data-testid="operator-evaluations-summary">
      <div className={styles.tiles}>
        <div className={styles.tile} data-testid="kpi-eval-average">
          <span className={styles.tileLabel}>{t('cev.op.kpi.average')}</span>
          <span className={styles.tileValue}>{summary.averagePercent === null ? '—' : `${summary.averagePercent.toString()}%`}</span>
          <span className={styles.tileSub}>{summary.averagePercent === null ? t('cev.op.kpi.averageNone') : t('cev.op.kpi.averageSub', { count: summary.count30 })}</span>
        </div>
        <div className={styles.tile} data-testid="kpi-eval-week">
          <span className={styles.tileLabel}>{t('cev.op.kpi.week')}</span>
          <span className={styles.tileValue}>{summary.weekEvaluated} <small>/ {summary.target}</small></span>
          <span className={styles.tileSub}>{t('cev.op.kpi.weekSub', { target: summary.target })}</span>
        </div>
        <div className={styles.tile} data-testid="kpi-eval-last">
          <span className={styles.tileLabel}>{t('cev.op.kpi.last')}</span>
          <span className={styles.tileValue}>{last ? <>{last.total} <small>/ {last.maxTotal}</small></> : '—'}</span>
          <span className={styles.tileSub}>{last ? `${leadNumber(last.leadId)} · ${whenText(t, last.createdAt, now)}` : t('cev.op.kpi.lastNone')}</span>
        </div>
      </div>
    </section>
  );
}

/** Baho qatori: qo'ng'iroq vaqti, lid va mahsulot, izoh boshi, ball; «Batafsil» — mezonlar va to'liq izoh. */
function EvaluationRow({ t, item, now }: { t: Translate; item: CallEvaluation; now: number }) {
  const [open, setOpen] = useState(false);
  const detailsId = `evaluation-${item.id}`;
  const lead = leadNumber(item.leadId);
  return (
    <li className={styles.item} data-testid="operator-evaluation">
      <div className={styles.row}>
        <span className={styles.when}>{whenText(t, item.callAt, now)}</span>
        <span className={styles.main}>
          <span className={styles.mainTop}>
            <span className={styles.lead}>{lead}</span>
            {item.productName ? <span className={styles.product}>{item.productName}</span> : null}
          </span>
          <span className={styles.snippet} data-testid="operator-evaluation-comment">{item.comment}</span>
        </span>
        <ScoreBadge total={item.total} max={item.maxTotal} testId="operator-evaluation-score" />
        <button
          type="button"
          className={styles.toggle}
          aria-expanded={open}
          aria-controls={detailsId}
          aria-label={`${open ? t('cev.op.hide') : t('cev.op.details')}: ${t('cev.op.rowLabel', { lead, when: whenText(t, item.callAt, now), total: item.total, max: item.maxTotal })}`}
          onClick={() => setOpen(!open)}
        >
          {open ? t('cev.op.hide') : t('cev.op.details')}<ChevronDown aria-hidden />
        </button>
      </div>
      {open ? <div id={detailsId} className={styles.details}><ScoreBreakdown evaluation={item} now={now} /></div> : null}
    </li>
  );
}

/** Telefon (operator ish joyi faqat kompyuterda): holat kartasida «Bu hafta baholandi · 2 / 5». */
function PhoneView() {
  const { t } = useTranslation();
  const query = useMyEvaluationsQuery(1);
  const summary = query.data?.available ? query.data.data.summary : null;
  return (
    <OperatorPhoneStub
      note={t('cev.op.phoneNote')}
      extra={summary ? { label: t('cev.op.phoneWeek'), value: `${summary.weekEvaluated.toString()} / ${summary.target.toString()}` } : null}
      testId="operator-evaluations-phone"
    />
  );
}
