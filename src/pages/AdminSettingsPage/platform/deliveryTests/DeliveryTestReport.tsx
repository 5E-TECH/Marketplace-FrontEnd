import { CheckCheck, CircleCheck, CircleStop, Info, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { getApiErrorStatus } from '../../../../shared/api/apiError';
import { useDeliveryTestReportQuery } from '../../../../features/deliveryTests/api/deliveryTestsQueries';
import {
  COMPARISON_KEYS,
  armMode,
  canStop,
  differenceText,
  intervalText,
  isClosed,
  leader,
  moneyText,
  pValueText,
  reportOutcome,
  shareText,
} from '../../../../features/deliveryTests/lib/deliveryTestRules';
import type { ComparisonKey, DeliveryTest, DeliveryTestArm, DeliveryTestReport as Report } from '../../../../features/deliveryTests/model/deliveryTestTypes';
import type { TranslationKey } from '../../../../shared/i18n/translations';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../../shared/lib/tashkentTime';
import { Badge } from '../../../../shared/ui/Badge/Badge';
import type { SettingsLayout } from '../../components/FraudSection';
import base from '../../components/FraudSection.module.css';
import styles from '../Delivery.module.css';
import { LoadError, LoadingRow } from '../SettingsParts';
import { useModeText } from '../useModeText';
import ab from './DeliveryTests.module.css';
import { ArmMark, StateBadge, VerdictBadge } from './DeliveryTestParts';

type Translate = ReturnType<typeof useTranslation>['t'];

const METRIC_LABEL: Record<ComparisonKey, TranslationKey> = {
  confirmRate: 'dlt.m.confirmRate',
  saleRate: 'dlt.m.saleRate',
  platformResultPerLead: 'dlt.m.perLead',
};

/** Ko'rsatkichning guruhdagi qiymati: ulush — «50%», natija — «7 200 so‘m». */
function armValue(arm: DeliveryTestArm, key: ComparisonKey, t: Translate): string {
  if (key === 'confirmRate') return shareText(arm.confirmRate);
  if (key === 'saleRate') return shareText(arm.saleRate);
  return arm.platformResultPerLead === null ? '—' : t('dlt.sum', { amount: moneyText(arm.platformResultPerLead) });
}

/** Farq va oraliq birligi: ulushda — foiz punkti («f.p.»), natijada — so'm. */
function withUnit(key: ComparisonKey, text: string, t: Translate): string {
  if (text === '—') return text;
  return key === 'platformResultPerLead' ? t('dlt.sum', { amount: text }) : t('dlt.points', { value: text });
}

interface ReportProps {
  test: DeliveryTest;
  productName: string;
  layout: SettingsLayout;
  onStop: () => void;
  onApply: () => void;
}

/**
 * Hisobot (NRX-11, «S1 va S3 sinovi» naqshi): sarlavhada hukm, ikki guruh kartasi (bir lidga natija — katta raqam),
 * farq jadvali (A − B, 95% oraliq, p-qiymat, hukm), hukm izohi va usul izohlari. Hamma son — server javobidan.
 */
export function DeliveryTestReport({ test, productName, layout, onStop, onApply }: ReportProps) {
  const { t } = useTranslation();
  const modeText = useModeText();
  const query = useDeliveryTestReportQuery(test.id);
  const report = query.data ?? null;
  const outcome = report ? reportOutcome(report) : null;
  const titleState = outcome ? t(`dlt.r.title.${outcome}` as TranslationKey) : null;
  const period = `${tashkentDateTime(test.startsAt)} – ${tashkentDateTime(test.stoppedAt ?? test.endsAt)}`;

  const actions = (
    <div className={ab.headButtons}>
      {canStop(test.state) ? (
        <button type="button" className={`${base.button} ${base.secondary} ${ab.danger} ${layout === 'phone' ? base.large : ''}`} aria-haspopup="dialog" onClick={onStop} data-testid="ab-stop">
          <CircleStop aria-hidden />{t('dlt.stop')}
        </button>
      ) : null}
      {isClosed(test.state) ? (
        <button type="button" className={`${base.button} ${base.secondary} ${layout === 'phone' ? base.large : ''}`} aria-haspopup="dialog" onClick={onApply} data-testid="ab-apply">
          <CheckCheck aria-hidden />{t('dlt.apply')}
        </button>
      ) : null}
    </div>
  );

  let body: ReactNode;
  if (query.isError && !report) {
    const forbidden = getApiErrorStatus(query.error) === 403;
    body = (
      <div data-testid="ab-report-error">
        <LoadError
          error={query.error}
          retrying={query.isFetching}
          onRetry={() => void query.refetch()}
          title={forbidden ? t('dlt.forbidden') : t('dlt.r.error')}
          text={forbidden ? t('dlt.forbiddenText') : t('dlt.r.errorText')}
        />
      </div>
    );
  } else if (!report) {
    body = <LoadingRow />;
  } else {
    body = <ReportBody report={report} layout={layout} t={t} modeText={modeText} />;
  }

  return (
    <section className={styles.card} data-layout={layout} data-gap="14" aria-labelledby="ab-report-title" data-testid="ab-report" data-outcome={outcome ?? undefined}>
      <div className={base.head}>
        <div className={styles.headText}>
          <h2 id="ab-report-title" className={base.title}>
            {titleState ? t('dlt.r.title', { id: test.id, state: titleState }) : t('dlt.r.titlePlain', { id: test.id })}
          </h2>
          <p className={base.desc} data-testid="ab-report-sub">
            {t('dlt.r.sub', { product: productName, a: modeText(test.modeA), b: modeText(test.modeB), period })}
          </p>
        </div>
        {actions}
      </div>
      <div className={ab.chips}>
        <StateBadge state={test.state} />
        {report ? (
          report.balanced
            ? <Badge tone="success" icon={CircleCheck} testId="ab-balanced">{t('dlt.r.balanced', { a: report.test.pagesA, b: report.test.pagesB })}</Badge>
            : <Badge tone="warning" icon={TriangleAlert} testId="ab-balanced">{t('dlt.r.unbalanced', { a: report.test.pagesA, b: report.test.pagesB })}</Badge>
        ) : null}
      </div>
      {body}
    </section>
  );
}

function ReportBody({ report, layout, t, modeText }: { report: Report; layout: SettingsLayout; t: Translate; modeText: ReturnType<typeof useModeText> }) {
  const outcome = reportOutcome(report);
  const [a, b] = report.arms;
  const significant = COMPARISON_KEYS.filter((key) => report.comparison[key].verdict === 'SIGNIFICANT');
  const better = significant.map((key) => {
    const arm = leader(report.comparison[key]);
    return arm ? t('dlt.r.better', { metric: t(METRIC_LABEL[key]), arm, mode: modeText(armMode(report.test, arm)) }) : null;
  }).filter((item): item is string => item !== null);

  const banner = outcome === 'noLeads'
    ? <Banner tone="neutral" icon={<Info aria-hidden />} testId="ab-verdict"><strong>{t('dlt.r.noLeads')}</strong> {t('dlt.r.noLeadsText')}</Banner>
    : outcome === 'insufficient'
      ? <Banner tone="warning" icon={<TriangleAlert aria-hidden />} testId="ab-verdict"><strong>{t('dlt.r.insufficient')}</strong> {t('dlt.r.insufficientText')}</Banner>
      : <Banner tone="success" icon={<CircleCheck aria-hidden />} testId="ab-verdict"><strong>{t('dlt.r.significant')}</strong> {better.join('; ')}{better.length ? '. ' : ''}{t('dlt.r.significantText')}</Banner>;

  return (
    <>
      <div className={ab.variants}>
        {[a, b].map((arm) => (
          <div key={arm.arm} className={ab.variant} data-testid={`ab-arm-${arm.arm}`}>
            <div className={ab.variantHead}>
              <span className={ab.variantName}><ArmMark arm={arm.arm} />{modeText(arm.mode)}</span>
              <span className={ab.variantAmount}>
                <strong data-testid={`ab-arm-${arm.arm}-perlead`}>{arm.platformResultPerLead === null ? '—' : t('dlt.sum', { amount: moneyText(arm.platformResultPerLead) })}</strong>
                <span>{t('dlt.r.perLeadHint')}</span>
              </span>
            </div>
            <dl className={ab.variantList}>
              <div><dt>{t('dlt.r.pages')}</dt><dd data-testid={`ab-arm-${arm.arm}-pages`}>{arm.pages}</dd></div>
              <div><dt>{t('dlt.r.leads')}</dt><dd data-testid={`ab-arm-${arm.arm}-leads`}>{moneyText(arm.leads)}</dd></div>
              <div><dt>{t('dlt.r.confirmed')}</dt><dd data-testid={`ab-arm-${arm.arm}-confirmed`}>{`${moneyText(arm.confirmed)} · ${shareText(arm.confirmRate)}`}</dd></div>
              <div><dt>{t('dlt.r.deliveredRefused')}</dt><dd data-testid={`ab-arm-${arm.arm}-delivered`}>{`${moneyText(arm.delivered)} · ${moneyText(arm.refused)}`}</dd></div>
              <div><dt>{t('dlt.r.saleRate')}</dt><dd data-testid={`ab-arm-${arm.arm}-sale`}>{shareText(arm.saleRate)}</dd></div>
              <div><dt>{t('dlt.r.platformResult')}</dt><dd data-testid={`ab-arm-${arm.arm}-result`}>{t('dlt.sum', { amount: moneyText(arm.platformResult) })}</dd></div>
            </dl>
          </div>
        ))}
      </div>
      <h3 className={ab.compareTitle}>{t('dlt.r.compareTitle')}</h3>
      {layout === 'phone' ? (
        <ul className={ab.compareList} aria-label={t('dlt.r.compareTitle')} data-testid="ab-compare">
          {COMPARISON_KEYS.map((key) => {
            const diff = report.comparison[key];
            return (
              <li key={key} className={ab.compareItem} data-metric={key}>
                <span className={ab.compareItemTop}><strong>{t(METRIC_LABEL[key])}</strong><VerdictBadge verdict={diff.verdict} /></span>
                <dl className={ab.compareFacts}>
                  <div><dt>{t('dlt.r.colArm', { arm: 'A', mode: modeText(a.mode) })}</dt><dd>{armValue(a, key, t)}</dd></div>
                  <div><dt>{t('dlt.r.colArm', { arm: 'B', mode: modeText(b.mode) })}</dt><dd>{armValue(b, key, t)}</dd></div>
                  <div><dt>{t('dlt.r.colDiff')}</dt><dd data-testid={`ab-diff-${key}`}>{withUnit(key, differenceText(key, diff.difference), t)}</dd></div>
                  <div><dt>{t('dlt.r.colP')}</dt><dd data-testid={`ab-p-${key}`}>{pValueText(diff.pValue)}</dd></div>
                  <div><dt>{t('dlt.r.colCi')}</dt><dd>{withUnit(key, intervalText(key, diff.ciLow, diff.ciHigh), t)}</dd></div>
                </dl>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className={styles.tableBox}>
          <table className={`${styles.table} ${ab.compare}`} data-testid="ab-compare">
            <caption className={base.srOnly}>{t('dlt.r.compareTitle')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('dlt.r.colMetric')}</th>
                <th scope="col" className={styles.right}>{t('dlt.r.colArm', { arm: 'A', mode: modeText(a.mode) })}</th>
                <th scope="col" className={styles.right}>{t('dlt.r.colArm', { arm: 'B', mode: modeText(b.mode) })}</th>
                <th scope="col" className={styles.right}>{t('dlt.r.colDiff')}</th>
                <th scope="col" className={styles.right}>{t('dlt.r.colP')}</th>
                <th scope="col">{t('dlt.r.colVerdict')}</th>
              </tr>
            </thead>
            <tbody>
              {COMPARISON_KEYS.map((key) => {
                const diff = report.comparison[key];
                return (
                  <tr key={key} data-metric={key}>
                    <td className={styles.strong}>{t(METRIC_LABEL[key])}</td>
                    <td className={`${styles.num} ${styles.right}`}>{armValue(a, key, t)}</td>
                    <td className={`${styles.num} ${styles.right}`}>{armValue(b, key, t)}</td>
                    {/* 95% oraliq — farq ostida (o'ng ustunlar ish stolida tor asosiy ustunga sig'sin). */}
                    <td className={`${styles.num} ${styles.right}`}>
                      <span data-testid={`ab-diff-${key}`}>{withUnit(key, differenceText(key, diff.difference), t)}</span>
                      <span className={`${styles.cellSub} ${ab.ci}`}>{`${t('dlt.r.colCi')}: `}<span>{withUnit(key, intervalText(key, diff.ciLow, diff.ciHigh), t)}</span></span>
                    </td>
                    <td className={`${styles.num} ${styles.right}`} data-testid={`ab-p-${key}`}>{pValueText(diff.pValue)}</td>
                    <td><VerdictBadge verdict={diff.verdict} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {banner}
      <ul className={ab.footList}>
        <li>{t('dlt.r.foot1')}</li>
        <li>{t('dlt.r.foot2')}</li>
        <li>{t('dlt.r.foot3', { at: tashkentDateTime(report.generatedAt) })}</li>
      </ul>
    </>
  );
}

function Banner({ tone, icon, testId, children }: { tone: 'info' | 'warning' | 'success' | 'neutral'; icon: ReactNode; testId: string; children: ReactNode }) {
  return (
    <div className={ab.banner} data-tone={tone} role="status" data-testid={testId}>
      {icon}
      <p>{children}</p>
    </div>
  );
}
