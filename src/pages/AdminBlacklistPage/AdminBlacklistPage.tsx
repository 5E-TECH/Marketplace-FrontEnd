import { App } from 'antd';
import { Plus, Search, ShieldBan, TriangleAlert, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useAddBlacklistMutation, useBlacklistQuery, useFeeHoldsQuery, useFraudIncidentsQuery, useRemoveBlacklistMutation } from '../../features/adminFraud/api/fraudQueries';
import { blacklistBody, blacklistCounts, displayValue, type BlacklistDraft } from '../../features/adminFraud/lib/blacklistLogic';
import { BLACKLIST_TYPES, type BlacklistEntry, type BlacklistSource, type BlacklistStatus, type BlacklistType } from '../../features/adminFraud/model/blacklistTypes';
import { FraudErrorBlock, FraudSpinner } from '../../features/adminFraud/ui/FraudStates';
import ui from '../../features/adminFraud/ui/fraudUi.module.css';
import { SectionTabs } from '../../features/adminFraud/ui/SectionTabs';
import { useMinuteNow } from '../../features/adminFraud/ui/useMinuteNow';
import { ListAuditCard } from '../../features/moderationRules/ui/ListAuditCard';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { PageActionBar } from '../../shared/ui/PageActionBar/PageActionBar';
import { usePageBack } from '../../shared/ui/PageHeader/pageTitle';
import { PillSelect } from '../../shared/ui/PillSelect/PillSelect';
import { AddBlacklistDialog, RemoveBlacklistDialog } from './components/BlacklistDialogs';
import { blacklistErrorText } from './model/blacklistText';
import { BlacklistCards, BlacklistTable } from './components/BlacklistList';
import styles from './AdminBlacklistPage.module.css';

const LIMIT = 100;
type TypeTab = 'ALL' | BlacklistType;

/** Qidiruv: 300 ms dan keyin. */
function SearchBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    if (draft.trim() === value) return undefined;
    const timer = window.setTimeout(() => onChange(draft.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [draft, value, onChange]);
  return (
    <label className={styles.search}>
      <Search aria-hidden />
      <input type="search" value={draft} placeholder={t('bl.search')} aria-label={t('bl.search')} onChange={(event) => setDraft(event.target.value)} />
    </label>
  );
}

/**
 * «Qora ro‘yxat» (FE-45; №175 chizilmagan — firibgarlik markazi taxtalari naqshida): 2 marta rad etgan raqamlar
 * (avtomatik), qo'lda qo'shilgan raqam, IP va qurilmalar; qo'shish va chiqarish — sabab bilan, auditga yoziladi.
 * Telefon raqami doim niqobda (savol 25). Taklif endpointi yo'q (404) bo'lsa — choralar tarixidan, faqat o'qish.
 */
export default function AdminBlacklistPage() {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const now = useMinuteNow();
  usePageBack('none');
  const [type, setType] = useState<TypeTab>('ALL');
  const [source, setSource] = useState<'' | BlacklistSource>('');
  const [status, setStatus] = useState<'' | BlacklistStatus>('');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<BlacklistEntry | null>(null);
  const [error, setError] = useState<string | null>(null);

  const query = useBlacklistQuery({ type: type === 'ALL' ? undefined : type, source: source || undefined, status: status || undefined, search: search || undefined, page: 1, limit: LIMIT });
  const all = useBlacklistQuery({ page: 1, limit: 1 });
  const openIncidents = useFraudIncidentsQuery({ state: 'OPEN', page: 1, limit: 1 });
  const holds = useFeeHoldsQuery({ status: 'HELD', page: 1, limit: 1 });
  const add = useAddBlacklistMutation();
  const remove = useRemoveBlacklistMutation();

  const data = query.data;
  const items = useMemo(() => data?.items ?? [], [data]);
  const counts = all.data?.counts ?? data?.counts ?? (data ? blacklistCounts(items, now) : null);
  const fromActions = Boolean(data?.fromActions ?? all.data?.fromActions);
  const filtered = Boolean(source || status || search);
  const placement = phone ? 'top' as const : 'bottomRight' as const;

  const openAdd = () => {
    setError(null);
    setAdding(true);
  };
  const submitAdd = (draft: BlacklistDraft) => add.mutate(blacklistBody(draft), {
    onSuccess: (entry) => {
      setAdding(false);
      notification.success({ title: t('bl.toast.added', { value: displayValue(entry) }), description: t('bl.toast.addedText'), placement, duration: 5 });
    },
    onError: (err) => setError(blacklistErrorText(err, t)),
  });
  const submitRemove = (entry: BlacklistEntry, reason: string) => remove.mutate({ id: entry.id, reason }, {
    onSuccess: () => {
      setRemoving(null);
      notification.success({ title: t('bl.toast.removed', { value: displayValue(entry) }), description: entry.type === 'PHONE' ? t('bl.toast.removedText') : undefined, placement, duration: 5 });
    },
    onError: (err) => setError(blacklistErrorText(err, t)),
  });

  const addButton = (
    <button type="button" className={`${ui.btn} ${ui.primary} ${phone ? styles.barButton : ''}`} onClick={openAdd} disabled={fromActions} title={fromActions ? t('bl.locked') : undefined} aria-haspopup="dialog" data-testid="blacklist-add">
      <Plus aria-hidden />
      {t('bl.add')}
    </button>
  );

  const typeTabs = (
    <div role="tablist" aria-label={t('bl.types')} className={styles.typeTabs}>
      {(['ALL', ...BLACKLIST_TYPES] as const).map((key) => (
        <button key={key} type="button" role="tab" aria-selected={type === key} className={styles.typeTab} onClick={() => setType(key)} data-testid={`blacklist-type-${key}`}>
          {t(`bl.tab.${key}`)}
          {counts ? <span className={styles.count}>{key === 'ALL' ? counts.all : counts[key]}</span> : null}
        </button>
      ))}
    </div>
  );

  let body;
  if (query.isError && !data) {
    body = <FraudErrorBlock title={t('bl.error.title')} text={t('bl.error.text')} error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} testId="blacklist-error" />;
  } else if (!data) {
    body = (
      <div className={styles.skeleton} aria-busy>
        {[70, 84, 58].map((width) => <span key={width} className={ui.bar} style={{ width: `${width}%` }} />)}
        <FraudSpinner>{t('bl.loading')}</FraudSpinner>
      </div>
    );
  } else if (!items.length) {
    body = filtered || type !== 'ALL' ? (
      <div className={ui.empty} data-testid="blacklist-empty">
        <span className={ui.emptyIcon} aria-hidden><Search /></span>
        <h3>{t('bl.empty.filtered')}</h3>
        <p>{t('bl.empty.filteredText')}</p>
        <button type="button" className={ui.btn} onClick={() => { setType('ALL'); setSource(''); setStatus(''); setSearch(''); }}><X aria-hidden />{t('bl.empty.reset')}</button>
      </div>
    ) : (
      <div className={ui.empty} data-testid="blacklist-empty">
        <span className={ui.emptyIcon} aria-hidden><ShieldBan /></span>
        <h3>{t('bl.empty.title')}</h3>
        <p>{t('bl.empty.text')}</p>
        {fromActions ? null : <button type="button" className={ui.btn} onClick={openAdd}><Plus aria-hidden />{t('bl.add')}</button>}
      </div>
    );
  } else if (phone) {
    body = <BlacklistCards items={items} now={now} locked={fromActions} onRemove={(entry) => { setError(null); setRemoving(entry); }} />;
  } else {
    body = <BlacklistTable items={items} now={now} locked={fromActions} onRemove={(entry) => { setError(null); setRemoving(entry); }} />;
  }

  return (
    <div className={styles.page} data-layout={phone ? 'phone' : undefined}>
      <SectionTabs current="blacklist" incidents={openIncidents.data ? openIncidents.data.total : null} fees={holds.data ? holds.data.counts?.held ?? holds.data.total : null} blacklist={counts ? counts.all : null} />
      <div className={styles.toolbar}>
        {typeTabs}
        {phone ? null : addButton}
      </div>
      {fromActions ? (
        <div className={ui.warnNote} role="status" data-testid="blacklist-from-actions">
          <TriangleAlert aria-hidden />
          <div>
            <p>{t('bl.fromActions.title')}</p>
            <p>{t('bl.fromActions.text')}</p>
          </div>
        </div>
      ) : null}
      <section className={ui.card} aria-labelledby="blacklist-h" data-testid="blacklist-list">
        <div className={styles.listHead}>
          <h2 id="blacklist-h">{t('bl.list.title')}</h2>
          <span>{t('bl.list.sub')}</span>
        </div>
        <div className={styles.filters} role="search" aria-label={t('bl.search')}>
          <SearchBox value={search} onChange={setSearch} />
          <PillSelect label={t('bl.filter.source')} value={source} onChange={(value) => setSource(value as '' | BlacklistSource)} options={[{ value: '', label: t('bl.filter.all') }, { value: 'AUTO', label: t('bl.source.AUTO') }, { value: 'MANUAL', label: t('bl.source.MANUAL') }]} className={styles.pill} />
          <PillSelect label={t('bl.filter.status')} value={status} onChange={(value) => setStatus(value as '' | BlacklistStatus)} options={[{ value: '', label: t('bl.filter.all') }, { value: 'ACTIVE', label: t('bl.status.ACTIVE') }, { value: 'EXPIRED', label: t('bl.status.EXPIRED') }]} className={styles.pill} />
        </div>
        {body}
        {items.length ? <p className={styles.foot}>{t('bl.foot')}</p> : null}
      </section>
      <section className={ui.card} aria-labelledby="blacklist-how-h">
        <div className={ui.cardHead}><div className={ui.cardTitle}><h2 id="blacklist-how-h">{t('bl.how.title')}</h2></div></div>
        <ul className={styles.how}>
          <li><strong>{t('bl.how.autoTitle')}</strong><span>{t('bl.how.autoText')}</span></li>
          <li><strong>{t('bl.how.manualTitle')}</strong><span>{t('bl.how.manualText')}</span></li>
          <li><strong>{t('bl.how.removeTitle')}</strong><span>{t('bl.how.removeText')}</span></li>
        </ul>
      </section>
      <ListAuditCard entityType="Blacklist" phone={phone} title={t('bn.audit.titleBlacklist')} />
      {phone ? <PageActionBar>{addButton}</PageActionBar> : null}
      {adding ? <AddBlacklistDialog phone={phone} saving={add.isPending} error={error} onSubmit={submitAdd} onClose={() => setAdding(false)} /> : null}
      {removing ? <RemoveBlacklistDialog entry={removing} saving={remove.isPending} error={error} onConfirm={(reason) => submitRemove(removing, reason)} onClose={() => setRemoving(null)} /> : null}
    </div>
  );
}
