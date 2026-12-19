import { App, Drawer } from 'antd';
import { ChevronRight, Download, History, X } from 'lucide-react';
import { useState } from 'react';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDate } from '../../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { Pager } from '../../../shared/ui/Pager/Pager';
import { isRouteMissing } from '../api/accountsApi';
import { useAccountEntriesQuery, useEntriesExportMutation } from '../api/accountsQueries';
import { bucketFormula, money } from '../lib/ledgerView';
import type { AccountType, EntriesPage, EntryView } from '../model/accountTypes';
import { EntryItem, NotServed, SkeletonRows } from './parts';
import { isMissing, accountStyles as styles } from './helpers';

const VIEWS: readonly EntryView[] = ['HOLD', 'REVERSED', 'AVAILABLE'];
const PREVIEW = 3;
const PAGE = 20;

interface EntriesPanelProps {
  open: boolean;
  accountId: string;
  /** Sarlavha («Namuna Savdo MChJ — yozuvlar»), izoh — hisob turi va balanslar. */
  title: string;
  subtitle: string;
  accountType: AccountType;
  onClose: () => void;
}

/**
 * Yozuvlar paneli (moliya-hisoblar.holatlar №2, moliya-elchi-hisobi.holatlar №1): o'ngdan 600 px, telefonda to'liq
 * sahifa (R8). Tablar — «Hammasi», «Ushlab turilgan», «Mavjud», «Teskari»; «Hammasi» da har holatning 3 ta yangi yozuvi
 * va «Hammasi · N» havolasi, pastda formula: ushlab turilgan / mavjud yig'indisi = qoldiq (MOL-1). Teskari yozuv
 * eskisini o'chirmaydi — asl yozuv «Mavjud» da qoladi, yonida −summa «Teskari yozildi».
 */
export function EntriesPanel({ open, accountId, title, subtitle, accountType, onClose }: EntriesPanelProps) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const [tab, setTab] = useState<EntryView | 'ALL'>('ALL');
  const [page, setPage] = useState(1);
  const overview = useAccountEntriesQuery(open ? accountId : null, 'ALL', 1);
  const hold = useAccountEntriesQuery(open && tab === 'ALL' ? accountId : null, 'HOLD', PREVIEW);
  const reversed = useAccountEntriesQuery(open && tab === 'ALL' ? accountId : null, 'REVERSED', PREVIEW);
  const available = useAccountEntriesQuery(open && tab === 'ALL' ? accountId : null, 'AVAILABLE', PREVIEW);
  const list = useAccountEntriesQuery(open && tab !== 'ALL' ? accountId : null, tab, PAGE, page);
  const exporter = useEntriesExportMutation();
  const previews: Record<EntryView, typeof hold> = { HOLD: hold, REVERSED: reversed, AVAILABLE: available };
  const data = overview.data && !isMissing(overview.data) ? overview.data : null;

  const choose = (next: EntryView | 'ALL') => {
    setTab(next);
    setPage(1);
  };
  const runExport = () => {
    exporter.mutate({ id: accountId, day: tashkentDate() }, {
      onSuccess: (file) => notification.success({ title: t('fac.toast.exported'), description: file.fileName, placement: phone ? 'top' : 'bottomRight', duration: 5 }),
      onError: (error) => notification.error({
        title: t('fac.toast.exportFailed'), description: isRouteMissing(error) ? t('fac.notServed.export') : getApiErrorMessage(error), placement: phone ? 'top' : 'bottomRight',
      }),
    });
  };

  let body;
  if (overview.isError && !overview.data) {
    body = <LoadError variant="row" error={overview.error} onRetry={() => void overview.refetch()} />;
  } else if (overview.data && isMissing(overview.data)) {
    body = <NotServed text={t('fac.notServed.entries')} />;
  } else if (!data) {
    body = <SkeletonRows rows={5} label={t('fac.loading.entries')} />;
  } else if (data.counts.ALL === 0) {
    body = <p className={styles.note}>{t('fac.account.emptyTitle')}</p>;
  } else {
    body = (
      <>
        <div className={styles.tabs} role="tablist" aria-label={t('fac.entries.tabs')}>
          {(['ALL', 'HOLD', 'AVAILABLE', 'REVERSED'] as const).map((value) => (
            <button key={value} type="button" role="tab" aria-selected={tab === value} className={styles.pill} onClick={() => choose(value)}>
              {t(value === 'ALL' ? 'fac.entries.all' : value === 'REVERSED' ? 'fac.entries.reversedTab' : `fac.view.${value}`)}
              <span className={styles.count}>{data.counts[value]}</span>
            </button>
          ))}
        </div>
        {tab === 'ALL'
          ? VIEWS.filter((view) => data.counts[view] > 0).map((view) => (
            <EntryGroup key={view} view={view} data={data} accountType={accountType} preview={previews[view]} onAll={() => choose(view)} />
          ))
          : (
            <EntryList tab={tab} data={data} accountType={accountType} query={list} page={page} phone={phone} onPage={setPage} />
          )}
        <Formulas data={data} />
        <p className={styles.note}>{t('fac.entries.footNote')}</p>
      </>
    );
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      size={phone ? '100vw' : 'min(600px, 100vw)'}
      closable={false}
      destroyOnHidden
      rootClassName={styles.drawer}
      aria-labelledby="fac-entries-title"
      footer={(
        <div className={styles.drawerFoot} data-layout={phone ? 'phone' : 'wide'}>
          <button type="button" className={styles.button} onClick={runExport} disabled={exporter.isPending || !data}>
            <Download aria-hidden />
            {t('fac.export')}
          </button>
          <button type="button" className={styles.button} onClick={onClose}>{t('fac.close')}</button>
        </div>
      )}
    >
      <div className={styles.page} data-layout={phone ? 'phone' : 'wide'} style={{ gap: 0, height: '100%' }} data-testid="fac-entries-panel">
        <div className={styles.drawerHead}>
          <span className={styles.drawerIcon} aria-hidden><History /></span>
          <div className={styles.drawerTitle}>
            <h3 id="fac-entries-title">{title}</h3>
            <p>{subtitle}{data ? ` · ${tashkentClock()}` : ''}</p>
          </div>
          <button type="button" className={styles.drawerClose} aria-label={t('fac.close')} title={t('fac.close')} onClick={onClose}><X aria-hidden /></button>
        </div>
        <div className={styles.drawerBody}>{body}</div>
      </div>
    </Drawer>
  );
}

function EntryGroup({ view, data, accountType, preview, onAll }: {
  view: EntryView;
  data: EntriesPage;
  accountType: AccountType;
  preview: ReturnType<typeof useAccountEntriesQuery>;
  onAll: () => void;
}) {
  const { t } = useTranslation();
  const items = preview.data && !isMissing(preview.data) ? preview.data.items : null;
  return (
    <section className={styles.group} aria-label={t(`fac.view.${view}`)} data-testid={`fac-entries-group-${view}`}>
      <div className={styles.groupHead} data-tone={view === 'REVERSED' ? 'danger' : undefined}>
        <span>
          {t(`fac.view.${view}`)}{' '}
          <span>{t('fac.entries.groupMeta', { count: data.counts[view], amount: money(data.sums[view]) })}</span>
        </span>
        {data.counts[view] > PREVIEW ? (
          <button type="button" className={styles.link} onClick={onAll}>
            {t('fac.entries.allCount', { count: data.counts[view] })}
            <ChevronRight aria-hidden />
          </button>
        ) : null}
      </div>
      {items ? (
        <ul className={styles.entries} aria-label={t(`fac.view.${view}`)}>
          {items.map((entry) => <EntryItem key={entry.id} entry={entry} accountType={accountType} detailed />)}
        </ul>
      ) : preview.isError ? <LoadError variant="row" error={preview.error} onRetry={() => void preview.refetch()} /> : <SkeletonRows rows={2} label={t('fac.loading.entries')} />}
    </section>
  );
}

function EntryList({ tab, data, accountType, query, page, phone, onPage }: {
  tab: EntryView;
  data: EntriesPage;
  accountType: AccountType;
  query: ReturnType<typeof useAccountEntriesQuery>;
  page: number;
  phone: boolean;
  onPage: (page: number) => void;
}) {
  const { t } = useTranslation();
  const result = query.data && !isMissing(query.data) ? query.data : null;
  if (query.isError && !result) return <LoadError variant="row" error={query.error} onRetry={() => void query.refetch()} />;
  if (!result) return <SkeletonRows rows={5} label={t('fac.loading.entries')} />;
  return (
    <section className={styles.group} aria-label={t(`fac.view.${tab}`)} data-testid={`fac-entries-list-${tab}`}>
      <div className={styles.groupHead} data-tone={tab === 'REVERSED' ? 'danger' : undefined}>
        <span>{t(`fac.view.${tab}`)} <span>{t('fac.entries.groupMeta', { count: data.counts[tab], amount: money(data.sums[tab]) })}</span></span>
      </div>
      <ul className={styles.entries}>
        {result.items.map((entry) => <EntryItem key={entry.id} entry={entry} accountType={accountType} detailed />)}
      </ul>
      {result.total > PAGE ? (
        <Pager page={page} pageSize={PAGE} total={result.total} onPage={onPage} totalLabel={t('fac.entries.pagerTotal', { total: result.total })} compact={phone} />
      ) : null}
    </section>
  );
}

/** «Ushlab turilgan 16 × 140 000 + 3 × 60 000 = 2 420 000», «Mavjud …», «Qoldiq = yozuvlar yig‘indisi». */
function Formulas({ data }: { data: EntriesPage }) {
  const { t } = useTranslation();
  const hold = bucketFormula(data.breakdown, 'HOLD');
  const available = bucketFormula(data.breakdown, 'AVAILABLE');
  const total = (hold?.total ?? 0) + (available?.total ?? 0);
  const matches = (hold?.total ?? 0) === data.account.hold && (available?.total ?? 0) === data.account.available;
  return (
    <div className={styles.formulaRows} data-testid="fac-entries-formula">
      {hold ? <div><span>{t('fac.view.HOLD')}</span><span>{hold.text} = {money(hold.total)}</span></div> : null}
      {available ? <div><span>{t('fac.view.AVAILABLE')}</span><span>{available.text} = {money(available.total)}</span></div> : null}
      <div data-total>
        <span>{t('fac.formula.total')}</span>
        <span className={matches ? undefined : styles.negative}>
          {money(total)} {t('fac.som')}
          {matches ? null : ` · ${t('fac.formula.cache', { hold: money(data.account.hold), available: money(data.account.available) })}`}
        </span>
      </div>
    </div>
  );
}

