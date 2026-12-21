import { App } from 'antd';
import { ChevronDown, CircleCheck, Clock, Download, Info, Lock, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { downloadLegalAcceptancesCsv } from '../../../features/legalDocuments/api/legalDocumentsApi';
import { useLegalAcceptancesQuery } from '../../../features/legalDocuments/api/legalDocumentsQueries';
import type { AcceptanceStatus, LegalAcceptance, LegalAcceptanceCounts, LegalType } from '../../../features/legalDocuments/model/legalTypes';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { useDebouncedValue } from '../../../shared/lib/useDebouncedValue';
import { Pager } from '../../../shared/ui/Pager/Pager';
import { SearchInput } from '../../../shared/ui/SearchInput/SearchInput';
import type { SettingsLayout } from '../components/FraudSection';
import { LoadError, LoadingRow } from '../platform/SettingsParts';
import { isContract } from './legalCatalog';
import styles from './Legal.module.css';

const PAGE_SIZE = 10;
type Tab = 'ALL' | AcceptanceStatus;
const TABS: readonly Tab[] = ['ALL', 'CURRENT', 'REACCEPT', 'BLOCKED'];
const COUNT_KEY: Record<Tab, keyof LegalAcceptanceCounts> = { ALL: 'all', CURRENT: 'current', REACCEPT: 'reaccept', BLOCKED: 'blocked' };
const STATUS: Record<AcceptanceStatus, { tone: string; icon: LucideIcon; label: TranslationKey }> = {
  CURRENT: { tone: 'success', icon: CircleCheck, label: 'lgd.j.st.CURRENT' },
  REACCEPT: { tone: 'warning', icon: Clock, label: 'lgd.j.st.REACCEPT' },
  BLOCKED: { tone: 'danger', icon: Lock, label: 'lgd.j.st.BLOCKED' },
};

/**
 * «Qabul jurnali» (superadmin-ofertalar, holat 6): kim qaysi versiyani qachon va qayerda qabul qilgani, filtr
 * (hammasi / joriyni qabul qilgan / qayta qabul kerak / bloklangan), qidiruv, CSV. Endpoint — taklif (fe-49 §2):
 * yo'q bo'lsa (404) halol izoh. Telefonda kartalar va «Yana 10 ta».
 */
export function LegalJournalCard({ type, layout, currentVersion }: { type: LegalType; layout: SettingsLayout; currentVersion: string }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const contract = isContract(type);
  const phone = layout === 'phone';
  const [tab, setTab] = useState<Tab>('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [shown, setShown] = useState(PAGE_SIZE);
  const [exporting, setExporting] = useState(false);
  const q = useDebouncedValue(search.trim());
  const status = tab === 'ALL' ? undefined : tab;
  const query = useLegalAcceptancesQuery(type, { status, q: q || undefined, page: phone ? 1 : page, limit: phone ? shown : PAGE_SIZE });
  const data = query.data;

  const pick = (next: Tab) => {
    setTab(next);
    setPage(1);
    setShown(PAGE_SIZE);
  };
  const exportCsv = async () => {
    setExporting(true);
    try {
      await downloadLegalAcceptancesCsv(type, status);
    } catch (error) {
      notification.error({ title: t('lgd.j.csvError'), description: getApiErrorMessage(error), placement: phone ? 'top' : 'bottomRight', duration: 5 });
    } finally {
      setExporting(false);
    }
  };

  const head = (
    <div className={styles.head}>
      <div className={styles.headText}>
        <h2 id="lgd-jur-h" className={styles.title}>{t('lgd.j.title')}</h2>
        <p className={styles.desc}>{tab === 'REACCEPT' ? t('lgd.j.descReaccept', { version: currentVersion }) : contract ? t('lgd.j.descContract') : t('lgd.j.desc')}</p>
      </div>
      {data ? (
        <div className={`${styles.actions} ${styles.tools}`}>
          <div className={styles.searchWrap}>
            <SearchInput
              className={styles.search}
              value={search}
              onValueChange={(value) => { setSearch(value); setPage(1); setShown(PAGE_SIZE); }}
              placeholder={contract ? t('lgd.j.searchContract') : t('lgd.j.search')}
              aria-label={contract ? t('lgd.j.searchContract') : t('lgd.j.search')}
              data-testid="legal-journal-search"
            />
          </div>
          <button type="button" className={`${styles.button} ${styles.secondary} ${layout === 'desktop' ? '' : styles.large}`} onClick={() => void exportCsv()} disabled={exporting} data-testid="legal-journal-csv">
            <Download aria-hidden />{t('lgd.j.csv')}
          </button>
        </div>
      ) : null}
    </div>
  );

  if (query.isPending) return <section className={styles.card} data-layout={layout}>{head}<LoadingRow /></section>;
  if (query.isError) {
    return (
      <section className={styles.card} data-layout={layout}>
        {head}
        <LoadError error={query.error} retrying={query.isFetching} onRetry={() => void query.refetch()} />
      </section>
    );
  }
  if (data === null || data === undefined) {
    return (
      <section className={styles.card} data-layout={layout} aria-labelledby="lgd-jur-h" data-testid="legal-journal">
        {head}
        <div className={styles.note} role="note" data-testid="legal-journal-none"><Info aria-hidden /><div className={styles.noteBody}><p className={styles.noteText}>{t('lgd.j.none')}</p></div></div>
      </section>
    );
  }

  const tabLabel = (item: Tab) => (item === 'ALL' ? t('lgd.j.all') : item === 'CURRENT' ? t('lgd.j.current', { version: currentVersion }) : item === 'REACCEPT' ? t('lgd.j.reaccept') : t('lgd.j.blocked'));
  const sourceText = (row: LegalAcceptance) => (row.source === 'REGISTRATION' ? t('lgd.j.REGISTRATION') : contract ? t('lgd.j.CABINETContract') : t('lgd.j.CABINET'));
  const chip = (row: LegalAcceptance) => {
    const { tone, icon: Icon, label } = STATUS[row.status];
    return <span className={styles.chip} data-tone={tone}><Icon aria-hidden />{t(label)}</span>;
  };
  const previous = (row: LegalAcceptance) => (row.previous ? t('lgd.j.previous', { version: row.previous.version, at: tashkentDateTime(row.previous.acceptedAt) }) : null);
  const name = (row: LegalAcceptance) => (row.role === 'WHOLESALER' ? row.name : shortPersonName(row.name));
  const empty = q ? t('lgd.j.searchEmpty', { query: q }) : t('lgd.j.empty');

  const tabs = (
    <div role="tablist" aria-label={t('lgd.j.filter')} className={styles.tabs}>
      {TABS.map((item) => (
        <button key={item} type="button" role="tab" aria-selected={tab === item} className={styles.tab} onClick={() => pick(item)} data-testid={`legal-journal-tab-${item}`}>
          {tabLabel(item)}<span className={styles.tabCount}>{data.counts[COUNT_KEY[item]]}</span>
        </button>
      ))}
    </div>
  );

  const table = (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <caption className={styles.srOnly}>{t('lgd.j.title')}</caption>
        <thead>
          <tr>
            <th scope="col">{contract ? t('lgd.j.colWholesaler') : t('lgd.j.colSeller')}</th>
            <th scope="col">{t('lgd.j.colVersion')}</th>
            <th scope="col">{t('lgd.j.colAccepted')}</th>
            {layout === 'desktop' ? <th scope="col">{t('lgd.j.colSource')}</th> : null}
            <th scope="col">{t('lgd.j.colStatus')}</th>
          </tr>
        </thead>
        <tbody>
          {data.items.map((row) => (
            <tr key={row.userId} data-testid="legal-journal-row">
              <td>
                <span className={styles.cellStack}>
                  <span className={styles.cellStrong}>{name(row)}</span>
                  <span className={styles.cellSub}>{layout === 'desktop' ? (row.role === 'WHOLESALER' ? t('lgd.j.roleWholesaler') : t('lgd.j.roleSeller')) : sourceText(row)}</span>
                </span>
              </td>
              <td>
                <span className={styles.cellStack}>
                  <span className={styles.cellStrong}>{t('lgd.j.version', { version: row.version })}</span>
                  {previous(row) ? <span className={styles.cellSub}>{previous(row)}</span> : null}
                </span>
              </td>
              <td>{tashkentDateTime(row.acceptedAt)}</td>
              {layout === 'desktop' ? <td>{sourceText(row)}</td> : null}
              <td>{chip(row)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const cards = (
    <ul className={styles.jList}>
      {data.items.map((row) => (
        <li key={row.userId} className={styles.jItem} data-testid="legal-journal-row">
          <div className={styles.jTop}><span className={styles.jName}>{name(row)}</span>{chip(row)}</div>
          <span className={styles.jLine}>{t('lgd.j.version', { version: row.version })} · {sourceText(row)}</span>
          <span className={styles.jSub}>{t('lgd.j.acceptedAt', { at: tashkentDateTime(row.acceptedAt) })}{previous(row) ? ` · ${previous(row)}` : ''}</span>
        </li>
      ))}
    </ul>
  );

  return (
    <section className={styles.card} data-layout={layout} data-gap="14" aria-labelledby="lgd-jur-h" data-testid="legal-journal">
      {head}
      {tabs}
      {data.items.length === 0 ? <p className={styles.empty}>{empty}</p> : phone ? cards : table}
      {phone ? (
        data.total > data.items.length ? (
          <div className={styles.moreWrap}>
            <button type="button" className={`${styles.button} ${styles.secondary} ${styles.large}`} onClick={() => setShown((value) => value + PAGE_SIZE)} data-testid="legal-journal-more">
              <ChevronDown aria-hidden />{t(contract ? 'lgd.j.moreContract' : 'lgd.j.more', { count: Math.min(PAGE_SIZE, data.total - data.items.length) })}
            </button>
            <p className={styles.moreHint}>{t('lgd.j.shown', { shown: data.items.length, total: data.total })}</p>
          </div>
        ) : null
      ) : data.total > 0 ? (
        <Pager
          page={page}
          pageSize={PAGE_SIZE}
          total={data.total}
          onPage={setPage}
          totalLabel={contract ? t('lgd.j.totalContract', { total: data.total }) : t('lgd.j.total', { total: data.total })}
        />
      ) : null}
    </section>
  );
}
