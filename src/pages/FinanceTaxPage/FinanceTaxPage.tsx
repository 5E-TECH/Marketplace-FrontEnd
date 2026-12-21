import { App } from 'antd';
import { Calendar, CalendarCheck, CircleAlert, Download, FileSpreadsheet, Percent, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FraudErrorBlock, FraudSpinner } from '../../features/adminFraud/ui/FraudStates';
import ui from '../../features/adminFraud/ui/fraudUi.module.css';
import tabs from '../../features/adminFraud/ui/SectionTabs.module.css';
import { useMinuteNow } from '../../features/adminFraud/ui/useMinuteNow';
import { TooManyPayoutsError } from '../../features/financeTax/api/taxApi';
import { useRegistryXlsxMutation, useRevealPinflMutation, useTaxRegistryQuery } from '../../features/financeTax/api/taxQueries';
import { isMonthKey, monthOf, monthOptions, registryFileName, taxRegistryCsv } from '../../features/financeTax/lib/taxRegistry';
import type { MonthKey, TaxRegistryRow } from '../../features/financeTax/model/taxTypes';
import { httpStatus } from '../../features/wholesalerCabinet/lib/httpStatus';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { saveCsv } from '../../shared/api/download';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { formatCsvDate } from '../../shared/lib/csv';
import { tashkentClock } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { usePageBack } from '../../shared/ui/PageHeader/pageTitle';
import { PillSelect } from '../../shared/ui/PillSelect/PillSelect';
import { TaxRegistryCards, TaxRegistryTable, type RevealState } from './components/TaxRegistryTable';
import { money, monthLabel, REGISTRY_FILE_PREFIX, registryCsvLabels } from './components/taxFormat';
import styles from './FinanceTaxPage.module.css';

/**
 * «Soliq hisobotlari» (FE-43, MOL-8; moliya-soliq chizilmagan — moliya-cheklar sahifa naqshi: sarlavha va izoh, pill
 * tablar va eksport, karta ichida filtr va jadval, pastda qoidalar). Soliq turi hozir bitta — 1% (JShShIR bo'yicha);
 * QQS va aylanma keyingi bosqichda. Reestr serverdagi to'langan so'rovlardan yig'iladi (`GET /admin/finance/withdrawals
 * ?status=PAID`, hamma sahifa) — summalar so'rov qiymatlari, frontend faqat qo'shadi. JShShIR — sotuvchining amaldagi
 * arizasidan, niqoblangan; to'liq raqam `POST …/self-employed/{id}/reveal` (audit). CSV — FE-02 yordamchisi
 * (`buildCsv` + `saveCsv`); XLSX — server fayli (taklif: 404 bo'lsa ochiq xabar).
 */
export default function FinanceTaxPage() {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const now = useMinuteNow();
  usePageBack('none');
  const current = monthOf(now);
  const [params, setParams] = useSearchParams();
  const asked = params.get('oy');
  const month: MonthKey = isMonthKey(asked) && asked <= current ? asked : current;
  const query = useTaxRegistryQuery(month);
  const reveal = useRevealPinflMutation();
  const xlsx = useRegistryXlsxMutation();
  const [shown, setShown] = useState<Record<string, string>>({});
  const [xlsxMissing, setXlsxMissing] = useState<MonthKey | null>(null);
  const registry = query.registry;
  const placement = phone ? 'top' as const : 'bottomRight' as const;
  const label = monthLabel(month, t);

  const pickMonth = (value: string) => {
    setXlsxMissing(null);
    setParams((currentParams) => {
      const next = new URLSearchParams(currentParams);
      if (value === current) next.delete('oy');
      else next.set('oy', value);
      return next;
    }, { replace: true });
  };

  const fail = (title: string, error: unknown) => notification.error({
    title,
    description: httpStatus(error) === null ? t('tax.toast.network') : getApiErrorMessage(error),
    placement,
    duration: 6,
  });

  const revealState: RevealState = {
    shown,
    busy: reveal.isPending ? reveal.variables ?? null : null,
    toggle: (row: TaxRegistryRow) => {
      const id = row.applicationId;
      if (!id) return;
      if (shown[id]) {
        setShown((value) => Object.fromEntries(Object.entries(value).filter(([key]) => key !== id)));
        return;
      }
      reveal.mutate(id, {
        onSuccess: (pinfl) => setShown((value) => ({ ...value, [id]: pinfl })),
        onError: (error) => fail(t('tax.pinfl.revealError'), error),
      });
    },
  };

  const downloadCsv = () => {
    if (!registry) return;
    const { content, fileName } = taxRegistryCsv(registry, registryCsvLabels(t));
    saveCsv(content, fileName);
    notification.success({
      title: t('tax.toast.csv'),
      description: t('tax.toast.csvText', { name: fileName, count: registry.totals.sellers, tax: money(registry.totals.tax) }),
      placement,
      duration: 5,
    });
  };

  const downloadXlsx = () => {
    setXlsxMissing(null);
    xlsx.mutate({ month, fallbackName: registryFileName(REGISTRY_FILE_PREFIX, month, 'xlsx') }, {
      onSuccess: (result) => {
        if (result.saved) notification.success({ title: t('tax.toast.xlsx'), description: result.fileName, placement, duration: 5 });
        else setXlsxMissing(month);
      },
      onError: (error) => fail(t('tax.toast.error'), error),
    });
  };

  const totals = registry?.totals ?? null;
  let title = t('tax.headLoading', { month: label });
  if (totals) title = totals.sellers ? t('tax.head', { month: label, sellers: totals.sellers, tax: money(totals.tax) }) : t('tax.headEmpty', { month: label });

  const head = (
    <div className={styles.head}>
      <h2 data-testid="tax-head">{title}</h2>
      <div className={styles.meta}>
        <span>
          <RefreshCw aria-hidden />
          <span>{registry && Number.isFinite(query.updatedAt) ? t('tax.updated', { time: tashkentClock(query.updatedAt) }) : t('tax.updatedLoading')}</span>
        </span>
        {totals && totals.sellers ? (
          <span data-testid="tax-summary">{t('tax.summary', { count: totals.payouts, gross: money(totals.gross), net: money(totals.net) })}</span>
        ) : null}
      </div>
    </div>
  );

  const toolbar = (
    <div className={styles.bar}>
      <div role="tablist" aria-label={t('tax.types')} className={tabs.tabs} data-testid="tax-types">
        <button type="button" role="tab" aria-selected className={tabs.tab}>
          {t('tax.type.pit')}
          {totals ? <span className={tabs.count}>{totals.sellers}</span> : null}
        </button>
        <button type="button" role="tab" aria-selected={false} aria-disabled className={`${tabs.tab} ${styles.soonTab}`} title={t('tax.type.soonTitle')}>
          {t('tax.type.vat')}
          <span className={styles.soon}>{t('tax.type.soon')}</span>
        </button>
        <button type="button" role="tab" aria-selected={false} aria-disabled className={`${tabs.tab} ${styles.soonTab}`} title={t('tax.type.soonTitle')}>
          {t('tax.type.turnover')}
          <span className={styles.soon}>{t('tax.type.soon')}</span>
        </button>
      </div>
      <div className={styles.actions}>
        <button type="button" className={ui.btn} onClick={downloadCsv} disabled={!registry} title={t('tax.csvTitle')} data-testid="tax-csv">
          <Download aria-hidden />
          {t('tax.csv')}
        </button>
        <button type="button" className={ui.btn} onClick={downloadXlsx} disabled={xlsx.isPending} aria-busy={xlsx.isPending || undefined} title={t('tax.xlsxTitle')} data-testid="tax-xlsx">
          <FileSpreadsheet aria-hidden />
          {xlsx.isPending ? t('tax.busy') : t('tax.xlsx')}
        </button>
      </div>
    </div>
  );

  const xlsxNote = xlsxMissing === month ? (
    <div className={styles.notice} role="status" data-testid="tax-xlsx-missing">
      <CircleAlert aria-hidden />
      <p><strong>{t('tax.xlsxMissing')}</strong> {t('tax.xlsxMissingText')}</p>
    </div>
  ) : null;

  let body;
  if (query.isError) {
    const status = httpStatus(query.error);
    let text = t('tax.error.text');
    if (status === 403) text = t('tax.error.forbidden');
    else if (query.error instanceof TooManyPayoutsError) text = t('tax.error.tooMany', { count: query.error.total });
    body = <FraudErrorBlock title={t('tax.error.title')} text={text} error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} testId="tax-error" />;
  } else if (!registry) {
    body = (
      <div className={styles.skeleton} aria-busy>
        {[82, 70, 76, 64].map((width, index) => <span key={index} className={ui.bar} style={{ width: `${width}%` }} />)}
        <FraudSpinner>{t('tax.loading')}</FraudSpinner>
      </div>
    );
  } else if (!registry.rows.length) {
    body = (
      <div className={styles.empty} data-testid="tax-empty">
        <span className={ui.emptyIcon} aria-hidden><Users /></span>
        <h3>{t('tax.empty.title')}</h3>
        <p>{t('tax.empty.text', { month: label })}</p>
      </div>
    );
  } else {
    body = phone
      ? <TaxRegistryCards rows={registry.rows} totals={registry.totals} reveal={revealState} />
      : <TaxRegistryTable rows={registry.rows} totals={registry.totals} reveal={revealState} caption={t('tax.caption', { month: label })} />;
  }

  const period = registry ? `${formatCsvDate(registry.from)}–${formatCsvDate(registry.to)}` : '—';

  return (
    <div className={styles.page} data-layout={phone ? 'phone' : undefined}>
      {head}
      {toolbar}
      {xlsxNote}
      <section className={styles.card} aria-label={t('tax.list')} data-testid="tax-registry" data-month={month}>
        <div className={styles.filters}>
          <PillSelect
            label={t('tax.month')}
            value={month}
            icon={Calendar}
            onChange={pickMonth}
            options={monthOptions(current).map((value) => ({ value, label: monthLabel(value, t) }))}
            className={styles.pill}
          />
          {registry && registry.rows.length ? <span className={styles.count}>{t('tax.count', { count: registry.rows.length })}</span> : null}
        </div>
        <dl className={styles.facts}>
          <div><dt>{t('tax.fact.period')}</dt><dd data-testid="tax-fact-period">{period}</dd></div>
          <div><dt>{t('tax.fact.payouts')}</dt><dd data-testid="tax-fact-payouts">{totals ? t('tax.fact.payoutsValue', { count: totals.payouts }) : '—'}</dd></div>
          <div><dt>{t('tax.fact.gross')}</dt><dd data-testid="tax-fact-gross">{totals ? t('tax.sum', { amount: money(totals.gross) }) : '—'}</dd></div>
          <div><dt>{t('tax.fact.tax')}</dt><dd data-testid="tax-fact-tax">{totals ? t('tax.sum', { amount: money(totals.tax) }) : '—'}</dd></div>
        </dl>
        {body}
      </section>
      <section className={styles.card} aria-labelledby="tax-rules">
        <h3 id="tax-rules" className={styles.rulesTitle}>{t('tax.rules')}</h3>
        <div className={styles.rules}>
          <div>
            <span className={styles.ruleIcon} aria-hidden><CalendarCheck /></span>
            <div><p className={styles.ruleTitle}>{t('tax.rule.which')}</p><p className={styles.ruleText}>{t('tax.rule.whichText')}</p></div>
          </div>
          <div>
            <span className={styles.ruleIcon} aria-hidden><Percent /></span>
            <div><p className={styles.ruleTitle}>{t('tax.rule.sum')}</p><p className={styles.ruleText}>{t('tax.rule.sumText')}</p></div>
          </div>
          <div>
            <span className={styles.ruleIcon} aria-hidden><ShieldCheck /></span>
            <div><p className={styles.ruleTitle}>{t('tax.rule.pinfl')}</p><p className={styles.ruleText}>{t('tax.rule.pinflText')}</p></div>
          </div>
        </div>
      </section>
    </div>
  );
}
