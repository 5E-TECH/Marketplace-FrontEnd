import { App } from 'antd';
import { Search, ShieldBan, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useBlacklistQuery, useFeeHoldsQuery, useFraudIncidentsQuery, useReleaseBlacklistMutation } from '../../features/adminFraud/api/fraudQueries';
import { blacklistPhoneQuery, maskedPhone } from '../../features/adminFraud/lib/blacklistLogic';
import type { BlacklistEntry } from '../../features/adminFraud/model/blacklistTypes';
import { FraudErrorBlock, FraudSpinner } from '../../features/adminFraud/ui/FraudStates';
import ui from '../../features/adminFraud/ui/fraudUi.module.css';
import { SectionTabs } from '../../features/adminFraud/ui/SectionTabs';
import { ListAuditCard } from '../../features/moderationRules/ui/ListAuditCard';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { usePageBack } from '../../shared/ui/PageHeader/pageTitle';
import { Pager } from '../../shared/ui/Pager/Pager';
import { ReleaseBlacklistDialog } from './components/BlacklistDialogs';
import { BlacklistCards, BlacklistTable } from './components/BlacklistList';
import { blacklistErrorText } from './model/blacklistText';
import styles from './AdminBlacklistPage.module.css';

/** Backend chegarasi (`limit` ≤ 100). */
const LIMIT = 100;

/** Qidiruv: 300 ms dan keyin; server faqat to'liq raqam bo'yicha izlaydi — chala raqamda izoh, so'rov yo'q. */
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
      <input type="search" inputMode="tel" value={draft} placeholder={t('bl.search')} aria-label={t('bl.search')} onChange={(event) => setDraft(event.target.value)} />
    </label>
  );
}

/**
 * «Qora ro‘yxat» (FE-45; №175 chizilmagan — firibgarlik markazi taxtalari naqshida): oxirgi chiqarishdan keyin 2 marta
 * va undan ko'p rad etgan raqamlar (BE-64, avtomatik). Chiqarish — sabab bilan, auditga yoziladi; shu raqamdan keyingi lid
 * belgisiz keladi. Telefon raqami doim niqobda (kriteriy 3).
 */
export default function AdminBlacklistPage() {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  usePageBack('none');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [releasing, setReleasing] = useState<BlacklistEntry | null>(null);
  const [error, setError] = useState<string | null>(null);

  const phoneQuery = blacklistPhoneQuery(search);
  const partial = Boolean(search) && !phoneQuery;
  const query = useBlacklistQuery({ page: phoneQuery ? 1 : page, limit: LIMIT, ...(phoneQuery ? { phone: phoneQuery } : {}) });
  const all = useBlacklistQuery({ page: 1, limit: 1 });
  const openIncidents = useFraudIncidentsQuery({ state: 'OPEN', page: 1, limit: 1 });
  const holds = useFeeHoldsQuery({ status: 'HELD', page: 1, limit: 1 });
  const release = useReleaseBlacklistMutation();

  const data = query.data;
  const items = data?.items ?? [];
  const placement = phone ? 'top' as const : 'bottomRight' as const;
  const changeSearch = (value: string) => {
    setSearch(value);
    setPage(1);
  };
  const openRelease = (entry: BlacklistEntry) => {
    setError(null);
    setReleasing(entry);
  };
  const submitRelease = (entry: BlacklistEntry, reason: string) => release.mutate({ leadId: entry.leadId, reason }, {
    onSuccess: () => {
      setReleasing(null);
      notification.success({ title: t('bl.toast.removed', { value: maskedPhone(entry.phoneMasked) }), description: t('bl.toast.removedText'), placement, duration: 5 });
    },
    onError: (err) => setError(blacklistErrorText(err, t)),
  });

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
    body = phoneQuery ? (
      <div className={ui.empty} data-testid="blacklist-empty">
        <span className={ui.emptyIcon} aria-hidden><Search /></span>
        <h3>{t('bl.empty.filtered')}</h3>
        <p>{t('bl.empty.filteredText')}</p>
        <button type="button" className={ui.btn} onClick={() => changeSearch('')}><X aria-hidden />{t('bl.empty.reset')}</button>
      </div>
    ) : (
      <div className={ui.empty} data-testid="blacklist-empty">
        <span className={ui.emptyIcon} aria-hidden><ShieldBan /></span>
        <h3>{t('bl.empty.title')}</h3>
        <p>{t('bl.empty.text')}</p>
      </div>
    );
  } else if (phone) {
    body = <BlacklistCards items={items} onRelease={openRelease} />;
  } else {
    body = <BlacklistTable items={items} onRelease={openRelease} />;
  }

  return (
    <div className={styles.page} data-layout={phone ? 'phone' : undefined}>
      <SectionTabs current="blacklist" incidents={openIncidents.data ? openIncidents.data.total : null} fees={holds.data ? holds.data.counts?.held ?? holds.data.total : null} blacklist={all.data ? all.data.total : null} />
      <section className={ui.card} aria-labelledby="blacklist-h" data-testid="blacklist-list">
        <div className={styles.listHead}>
          <h2 id="blacklist-h">{t('bl.list.title')}</h2>
          <span>{t('bl.list.sub')}</span>
        </div>
        <div className={styles.filters}>
          <SearchBox value={search} onChange={changeSearch} />
          {partial ? <p className={styles.searchHint} role="status" data-testid="blacklist-search-hint">{t('bl.searchHint')}</p> : null}
        </div>
        {body}
        {data && data.total > LIMIT && !phoneQuery ? (
          <Pager page={page} pageSize={LIMIT} total={data.total} onPage={setPage} totalLabel={t('bl.pagerTotal', { total: data.total })} />
        ) : null}
        {items.length ? <p className={styles.foot}>{t('bl.foot')}</p> : null}
      </section>
      <section className={ui.card} aria-labelledby="blacklist-how-h">
        <div className={ui.cardHead}><div className={ui.cardTitle}><h2 id="blacklist-how-h">{t('bl.how.title')}</h2></div></div>
        <ul className={styles.how}>
          <li><strong>{t('bl.how.autoTitle')}</strong><span>{t('bl.how.autoText')}</span></li>
          <li><strong>{t('bl.how.removeTitle')}</strong><span>{t('bl.how.removeText')}</span></li>
        </ul>
      </section>
      <ListAuditCard source="blacklist" phone={phone} title={t('bn.audit.titleBlacklist')} />
      {releasing ? <ReleaseBlacklistDialog entry={releasing} saving={release.isPending} error={error} onConfirm={(reason) => submitRelease(releasing, reason)} onClose={() => setReleasing(null)} /> : null}
    </div>
  );
}
