import { App } from 'antd';
import { Calendar, CircleAlert, Download, FileText, RefreshCw, Users } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FraudErrorBlock, FraudSpinner } from '../../features/adminFraud/ui/FraudStates';
import ui from '../../features/adminFraud/ui/fraudUi.module.css';
import { useMinuteNow } from '../../features/adminFraud/ui/useMinuteNow';
import { useBonusCsvMutation, useBonusStatementMutation, useOperatorBonusReportQuery } from '../../features/financeBonus/api/bonusQueries';
import { isMonthKey, monthOf, monthOptions } from '../../features/financeBonus/lib/bonusRules';
import type { MonthKey, OperatorBonusRow } from '../../features/financeBonus/model/bonusTypes';
import { httpStatus } from '../../features/wholesalerCabinet/lib/httpStatus';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { formatCsvDate } from '../../shared/lib/csv';
import { tashkentDateTime } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { usePageBack } from '../../shared/ui/PageHeader/pageTitle';
import { PillSelect } from '../../shared/ui/PillSelect/PillSelect';
import { BonusCards, BonusTable } from './components/BonusTable';
import { BonusLinesDialog } from './components/BonusLinesDialog';
import { minusMoney, money, monthLabel } from './components/bonusFormat';
import styles from './FinanceOperatorBonusesPage.module.css';

/**
 * «Operator bonuslari» (FE-44; moliya-operator-bonuslari №228 chizilmagan — FE-24 jadval uslubi va hujjat-operator-bonus
 * №284 ustunlari). Backend BE-51 oylik hisoboti (`GET /admin/finance/operator-bonuses`): har operator qatori (mijoz oldi,
 * sotuv bonusi, upsell bonusi, qaytarib olingan, jami) va serverdagi jami qatori; stavkalar ham hisobotdan. CSV — server
 * fayli (`…/csv`, «Jami» qatori bilan, auditga yoziladi). Tasdiq, rad va yakunlanmagan sonlari hisobotda hali yo'q —
 * dizayn ustunlari qoladi, katakda «—» va izoh (taklif §1). Bonus vedomosti PDF (BE-124) va qator bosilganda bonuslar
 * ro'yxati — taklif: server 404 bersa ochiq xabar, soxta ma'lumot yo'q.
 */
export default function FinanceOperatorBonusesPage() {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const now = useMinuteNow();
  usePageBack('none');
  const current = monthOf(now);
  const [params, setParams] = useSearchParams();
  const asked = params.get('oy');
  const month: MonthKey = isMonthKey(asked) && asked <= current ? asked : current;
  const report = useOperatorBonusReportQuery(month);
  const csv = useBonusCsvMutation();
  const statement = useBonusStatementMutation();
  const [statementMissing, setStatementMissing] = useState<MonthKey | null>(null);
  const [opened, setOpened] = useState<OperatorBonusRow | null>(null);

  const data = report.data?.available ? report.data.report : null;
  const items = data?.items ?? [];
  const totals = data?.totals ?? null;
  const placement = phone ? 'top' as const : 'bottomRight' as const;

  const pickMonth = (value: string) => {
    setStatementMissing(null);
    setParams((currentParams) => {
      const next = new URLSearchParams(currentParams);
      if (value === current) next.delete('oy');
      else next.set('oy', value);
      return next;
    }, { replace: true });
  };

  const downloadCsv = () => {
    if (!data) return;
    const shown = data;
    csv.mutate(month, {
      onSuccess: ({ fileName }) => notification.success({
        title: t('obn.toast.csv'),
        description: t('obn.toast.csvText', { name: fileName, count: shown.items.length, total: money(shown.totals.total) }),
        placement,
        duration: 5,
      }),
      onError: (error) => notification.error({ title: t('obn.toast.csvError'), description: httpStatus(error) === null ? t('obn.toast.network') : getApiErrorMessage(error), placement, duration: 6 }),
    });
  };

  const downloadStatement = () => {
    setStatementMissing(null);
    statement.mutate(month, {
      onSuccess: (result) => {
        if (result.saved) notification.success({ title: t('obn.toast.statement'), description: result.fileName, placement, duration: 5 });
        else setStatementMissing(month);
      },
      onError: (error) => notification.error({ title: t('obn.toast.statementError'), description: httpStatus(error) === null ? t('obn.toast.network') : getApiErrorMessage(error), placement, duration: 6 }),
    });
  };


  const head = (
    <div className={styles.head}>
      <h2>{t('obn.head', { month: monthLabel(month, t) })}</h2>
      <div className={styles.meta}>
        {data ? (
          <span className={styles.stage} data-closed={data.closed || undefined} data-testid="obn-stage">
            {data.closed ? t('obn.stage.closed') : t('obn.stage.open')}
          </span>
        ) : null}
        <span>
          <RefreshCw aria-hidden />
          <span>{data ? t('obn.head.generated', { when: tashkentDateTime(data.generatedAt) }) : t('obn.head.month')}</span>
        </span>
      </div>
    </div>
  );

  const toolbar = (
    <div className={styles.bar}>
      <PillSelect
        label={t('obn.month')}
        value={month}
        icon={Calendar}
        onChange={pickMonth}
        options={monthOptions(current).map((value) => ({ value, label: monthLabel(value, t) }))}
        className={styles.pill}
      />
      <div className={styles.actions}>
        <button type="button" className={ui.btn} onClick={downloadCsv} disabled={!data || csv.isPending} aria-busy={csv.isPending || undefined} data-testid="obn-csv">
          <Download aria-hidden />
          {csv.isPending ? t('obn.statement.loading') : t('obn.csv')}
        </button>
        <button type="button" className={ui.btn} onClick={downloadStatement} disabled={statement.isPending} aria-busy={statement.isPending || undefined} data-testid="obn-statement">
          <FileText aria-hidden />
          {statement.isPending ? t('obn.statement.loading') : t('obn.statement')}
        </button>
      </div>
    </div>
  );

  const statementNote = statementMissing === month ? (
    <div className={styles.notice} role="status" data-testid="obn-statement-missing">
      <CircleAlert aria-hidden />
      <p><strong>{t('obn.statement.missing')}</strong> {t('obn.statement.missingText')}</p>
    </div>
  ) : null;

  let body;
  if (report.isError) {
    const text = httpStatus(report.error) === 403 ? t('obn.error.forbidden') : t('obn.error.text');
    body = <FraudErrorBlock title={t('obn.error.title')} text={text} error={report.error} onRetry={() => void report.refetch()} retrying={report.isFetching} testId="obn-error" />;
  } else if (!report.data) {
    body = (
      <div className={styles.skeleton} aria-busy>
        {[82, 70, 76, 64].map((width, index) => <span key={index} className={ui.bar} style={{ width: `${width}%` }} />)}
        <FraudSpinner>{t('obn.loading')}</FraudSpinner>
      </div>
    );
  } else if (!report.data.available) {
    body = (
      <div className={styles.empty} data-testid="obn-unavailable" data-status={report.data.status}>
        <span className={ui.emptyIcon} aria-hidden><CircleAlert /></span>
        <h3>{t('obn.unavailable.title')}</h3>
        <p>{t('obn.unavailable.text')}</p>
      </div>
    );
  } else if (!items.length || !totals) {
    body = (
      <div className={styles.empty} data-testid="obn-empty">
        <span className={ui.emptyIcon} aria-hidden><Users /></span>
        <h3>{t('obn.empty.title')}</h3>
        <p>{t('obn.empty.text', { month: monthLabel(month, t) })}</p>
      </div>
    );
  } else {
    body = phone
      ? <BonusCards items={items} totals={totals} onOpen={setOpened} />
      : <BonusTable items={items} totals={totals} onOpen={setOpened} caption={t('obn.caption', { month: monthLabel(month, t) })} />;
  }

  const period = data ? `${formatCsvDate(data.from)}–${formatCsvDate(data.to)}` : '—';
  const rates = data ? t('obn.fact.rateValue', { sale: money(data.saleBonusSetting), upsell: money(data.upsellBonusSetting) }) : '—';

  return (
    <div className={styles.page} data-layout={phone ? 'phone' : undefined}>
      {head}
      {toolbar}
      {statementNote}
      <section className={styles.card} aria-label={t('obn.list')} data-testid="obn-report">
        <dl className={styles.facts}>
          <div><dt>{t('obn.fact.period')}</dt><dd>{period}</dd></div>
          <div><dt>{t('obn.fact.sales')}</dt><dd data-testid="obn-fact-sales">{data ? t('obn.fact.salesValue', { sales: data.totals.sales, upsells: data.totals.upsells }) : '—'}</dd></div>
          <div><dt>{t('obn.fact.cancelled')}</dt><dd data-testid="obn-fact-cancelled">{data ? t('obn.fact.cancelledValue', { count: data.totals.cancelledCount, amount: minusMoney(data.totals.cancelled) }) : '—'}</dd></div>
          <div><dt>{t('obn.fact.rate')}</dt><dd data-testid="obn-rate">{rates}</dd></div>
        </dl>
        <div className={styles.sectionHead}>
          <h3>{t('obn.operators')}</h3>
          <span>{t('obn.operatorsNote')}</span>
        </div>
        {data && items.length ? <p className={styles.gapNote} data-testid="obn-missing-note">{t('obn.missingCounts')}</p> : null}
        {body}
        <div className={styles.rules}>
          <h3>{t('obn.rules')}</h3>
          <ul>
            <li>{t('obn.rule.earn')}</li>
            <li>{t('obn.rule.cancel')}</li>
            <li>{t('obn.rule.sales')}</li>
            <li>{t('obn.rule.counts')}</li>
            <li>{t('obn.rule.csv')}</li>
          </ul>
        </div>
      </section>
      <BonusLinesDialog row={opened} month={month} onClose={() => setOpened(null)} />
    </div>
  );
}
