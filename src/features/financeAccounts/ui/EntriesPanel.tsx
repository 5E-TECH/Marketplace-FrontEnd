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
import { useAccountEntriesQuery, useEntriesExportMutation, useEntryCountsQuery } from '../api/accountsQueries';
import { money } from '../lib/ledgerView';
import type { AccountRef, AccountVerification, EntriesPage, EntryState } from '../model/accountTypes';
import { EntryItem, SkeletonRows } from './parts';
import { accountStyles as styles } from './helpers';

const VIEWS: readonly EntryState[] = ['HOLD', 'REVERSED', 'AVAILABLE'];
const PREVIEW = 3;
const PAGE = 20;

interface EntriesPanelProps {
  open: boolean;
  account: AccountRef;
  /** Sarlavha («Kamola Nazarova — yozuvlar»), izoh — hisob turi va balanslar. */
  title: string;
  subtitle: string;
  onClose: () => void;
}

/** Holat yig'indisi — jonli tekshiruvdan (`verification`, butun hisob bo'yicha). */
const sumOf = (verification: AccountVerification, state: EntryState) =>
  state === 'HOLD' ? verification.holdSum : state === 'AVAILABLE' ? verification.availableSum : verification.reversedSum;

/**
 * Yozuvlar paneli (moliya-hisoblar.holatlar №2, moliya-elchi-hisobi.holatlar №1): o'ngdan 600 px, telefonda to'liq
 * sahifa (R8). Tablar — «Hammasi», «Ushlab turilgan», «Mavjud», «Teskari» (backend `state` filtri); «Hammasi» da har
 * holatning 3 ta yangi yozuvi va «Hammasi · N» havolasi, pastda jonli MOL-1: Σ ushlab turilgan va Σ mavjud yozuvlar
 * keshdagi balansga teng, teskari juftliklar yig'indisi 0, qoldiq = hamma yozuvlar yig'indisi.
 */
export function EntriesPanel({ open, account, title, subtitle, onClose }: EntriesPanelProps) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const [tab, setTab] = useState<EntryState | 'ALL'>('ALL');
  const [page, setPage] = useState(1);
  const ref = open ? account : null;
  const overview = useAccountEntriesQuery(ref, { page: 1, limit: 1 });
  const counts = useEntryCountsQuery(ref);
  const hold = useAccountEntriesQuery(open && tab === 'ALL' ? account : null, { state: 'HOLD', page: 1, limit: PREVIEW });
  const reversed = useAccountEntriesQuery(open && tab === 'ALL' ? account : null, { state: 'REVERSED', page: 1, limit: PREVIEW });
  const available = useAccountEntriesQuery(open && tab === 'ALL' ? account : null, { state: 'AVAILABLE', page: 1, limit: PREVIEW });
  const list = useAccountEntriesQuery(open && tab !== 'ALL' ? account : null, { state: tab === 'ALL' ? undefined : tab, page, limit: PAGE });
  const exporter = useEntriesExportMutation();
  const previews: Record<EntryState, typeof hold> = { HOLD: hold, REVERSED: reversed, AVAILABLE: available };
  const data = overview.data ?? null;
  const stateCounts = counts.data ?? null;

  const choose = (next: EntryState | 'ALL') => {
    setTab(next);
    setPage(1);
  };
  const runExport = () => {
    exporter.mutate({ ref: account, day: tashkentDate() }, {
      onSuccess: (file) => notification.success({ title: t('fac.toast.exported'), description: file.fileName, placement: phone ? 'top' : 'bottomRight', duration: 5 }),
      onError: (error) => notification.error({
        title: t('fac.toast.exportFailed'), description: isRouteMissing(error) ? t('fac.notServed.export') : getApiErrorMessage(error), placement: phone ? 'top' : 'bottomRight',
      }),
    });
  };

  let body;
  if (overview.isError && !overview.data) {
    body = <LoadError variant="row" error={overview.error} onRetry={() => void overview.refetch()} />;
  } else if (!data) {
    body = <SkeletonRows rows={5} label={t('fac.loading.entries')} />;
  } else if (data.verification.entries === 0) {
    body = <p className={styles.note}>{t('fac.account.emptyTitle')}</p>;
  } else {
    const countOf = (state: EntryState | 'ALL') => (state === 'ALL' ? data.verification.entries : stateCounts?.[state] ?? null);
    body = (
      <>
        <div className={styles.tabs} role="tablist" aria-label={t('fac.entries.tabs')}>
          {(['ALL', 'HOLD', 'AVAILABLE', 'REVERSED'] as const).map((value) => (
            <button key={value} type="button" role="tab" aria-selected={tab === value} className={styles.pill} onClick={() => choose(value)}>
              {t(value === 'ALL' ? 'fac.entries.all' : value === 'REVERSED' ? 'fac.entries.reversedTab' : `fac.view.${value}`)}
              {countOf(value) !== null ? <span className={styles.count}>{countOf(value)}</span> : null}
            </button>
          ))}
        </div>
        {tab === 'ALL'
          ? VIEWS.filter((view) => (stateCounts ? stateCounts[view] > 0 : true)).map((view) => (
            <EntryGroup key={view} view={view} data={data} count={stateCounts?.[view] ?? null} accountType={account.type} preview={previews[view]} onAll={() => choose(view)} />
          ))
          : (
            <EntryList tab={tab} data={data} accountType={account.type} query={list} page={page} phone={phone} onPage={setPage} />
          )}
        <Formulas data={data} counts={stateCounts} />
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

function EntryGroup({ view, data, count, accountType, preview, onAll }: {
  view: EntryState;
  data: EntriesPage;
  count: number | null;
  accountType: AccountRef['type'];
  preview: ReturnType<typeof useAccountEntriesQuery>;
  onAll: () => void;
}) {
  const { t } = useTranslation();
  const items = preview.data?.items ?? null;
  const total = count ?? preview.data?.total ?? null;
  return (
    <section className={styles.group} aria-label={t(`fac.view.${view}`)} data-testid={`fac-entries-group-${view}`}>
      <div className={styles.groupHead} data-tone={view === 'REVERSED' ? 'danger' : undefined}>
        <span>
          {t(`fac.view.${view}`)}{' '}
          {total !== null ? <span>{t('fac.entries.groupMeta', { count: total, amount: money(sumOf(data.verification, view)) })}</span> : null}
        </span>
        {total !== null && total > PREVIEW ? (
          <button type="button" className={styles.link} onClick={onAll}>
            {t('fac.entries.allCount', { count: total })}
            <ChevronRight aria-hidden />
          </button>
        ) : null}
      </div>
      {items ? (
        items.length ? (
          <ul className={styles.entries} aria-label={t(`fac.view.${view}`)}>
            {items.map((entry) => <EntryItem key={entry.id} entry={entry} accountType={accountType} detailed />)}
          </ul>
        ) : <p className={styles.note}>{t('fac.entries.none')}</p>
      ) : preview.isError ? <LoadError variant="row" error={preview.error} onRetry={() => void preview.refetch()} /> : <SkeletonRows rows={2} label={t('fac.loading.entries')} />}
    </section>
  );
}

function EntryList({ tab, data, accountType, query, page, phone, onPage }: {
  tab: EntryState;
  data: EntriesPage;
  accountType: AccountRef['type'];
  query: ReturnType<typeof useAccountEntriesQuery>;
  page: number;
  phone: boolean;
  onPage: (page: number) => void;
}) {
  const { t } = useTranslation();
  const result = query.data ?? null;
  if (query.isError && !result) return <LoadError variant="row" error={query.error} onRetry={() => void query.refetch()} />;
  if (!result) return <SkeletonRows rows={5} label={t('fac.loading.entries')} />;
  return (
    <section className={styles.group} aria-label={t(`fac.view.${tab}`)} data-testid={`fac-entries-list-${tab}`}>
      <div className={styles.groupHead} data-tone={tab === 'REVERSED' ? 'danger' : undefined}>
        <span>{t(`fac.view.${tab}`)} <span>{t('fac.entries.groupMeta', { count: result.total, amount: money(sumOf(data.verification, tab)) })}</span></span>
      </div>
      {result.items.length ? (
        <ul className={styles.entries}>
          {result.items.map((entry) => <EntryItem key={entry.id} entry={entry} accountType={accountType} detailed />)}
        </ul>
      ) : <p className={styles.note}>{t('fac.entries.none')}</p>}
      {result.total > PAGE ? (
        <Pager page={page} pageSize={PAGE} total={result.total} onPage={onPage} totalLabel={t('fac.entries.pagerTotal', { total: result.total })} compact={phone} />
      ) : null}
    </section>
  );
}

/**
 * Jonli MOL-1 (backend `verification`, butun hisob): «Ushlab turilgan: N yozuv = Σ», «Mavjud …», «Teskari juftliklar
 * = 0», «Qoldiq = yozuvlar yig'indisi». Kesh farq qilsa — qizil va keshdagi qiymatlar.
 */
function Formulas({ data, counts }: { data: EntriesPage; counts: Record<EntryState, number> | null }) {
  const { t } = useTranslation();
  const { verification, account } = data;
  const row = (state: EntryState) => (
    <div key={state}>
      <span>{t(state === 'REVERSED' ? 'fac.formula.reversedPairs' : `fac.view.${state}`)}</span>
      <span>{counts ? `${t('fac.formula.entries', { count: counts[state] })} = ` : ''}{money(sumOf(verification, state))}</span>
    </div>
  );
  return (
    <div className={styles.formulaRows} data-testid="fac-entries-formula" data-ok={verification.ok}>
      {row('HOLD')}
      {row('AVAILABLE')}
      {row('REVERSED')}
      <div data-total>
        <span>{t('fac.formula.total')}</span>
        <span className={verification.ok ? undefined : styles.negative}>
          {money(verification.entriesSum)} {t('fac.som')}
          {verification.ok ? null : ` · ${t('fac.formula.cache', { hold: money(account.hold), available: money(account.available) })}`}
        </span>
      </div>
    </div>
  );
}
