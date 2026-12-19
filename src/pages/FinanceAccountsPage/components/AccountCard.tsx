import { ChevronRight, CircleCheck, CircleX, Inbox, TriangleAlert } from 'lucide-react';
import { useEffect } from 'react';
import { useAccountEntriesQuery } from '../../../features/financeAccounts/api/accountsQueries';
import { accountFormula, entryKind, money } from '../../../features/financeAccounts/lib/ledgerView';
import type { AccountRow } from '../../../features/financeAccounts/model/accountTypes';
import { Amount, EntryItem, NotServed, SkeletonRows } from '../../../features/financeAccounts/ui/parts';
import { isMissing, accountStyles as styles, useAccountName, useAccountSubtitle } from '../../../features/financeAccounts/ui/helpers';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { initials } from '../../../shared/lib/initials';
import { shortPersonName } from '../../../shared/lib/personName';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';

const RECENT = 8;

/**
 * Tanlangan hisob (moliya-hisoblar №221 o'ng panel): mavjud (manfiy — qizil va ogohlantirish), ushlab turilgan, oxirgi
 * 8 yozuv (buyurtma raqami bilan — TC2), «Barcha yozuvlar» — panel, pastda qoldiq = yozuvlar yig'indisi formulasi
 * (TC6, MOL-1). Yozuvi yo'q hisob — «Hali yozuv yo‘q» va tasdiqlangan, hali yetkazilmagan buyurtmalar soni.
 */
interface AccountCardProps {
  accountId: string;
  row: AccountRow | null;
  onAllEntries: (account: AccountRow) => void;
  /** Telefon sahifasi sarlavhasi uchun: hisob ma'lumoti kelganda. */
  onLoaded?: (account: AccountRow) => void;
}

export function AccountCard({ accountId, row, onAllEntries, onLoaded }: AccountCardProps) {
  const { t } = useTranslation();
  const entries = useAccountEntriesQuery(accountId, 'ALL', RECENT);
  const data = entries.data && !isMissing(entries.data) ? entries.data : null;
  const account = data?.account ?? row;
  useEffect(() => {
    if (account && onLoaded) onLoaded(account);
  }, [account, onLoaded]);
  if (!account) {
    return (
      <section className={styles.card} aria-label={t('fac.account.label')} data-testid="fac-account-card">
        {entries.isError ? <LoadError variant="row" error={entries.error} onRetry={() => void entries.refetch()} />
          : isMissing(entries.data) ? <NotServed text={t('fac.notServed.entries')} />
            : <SkeletonRows rows={5} label={t('fac.loading.entries')} />}
      </section>
    );
  }
  return <AccountCardBody account={account} entries={entries} onAllEntries={() => onAllEntries(account)} />;
}

function AccountCardBody({ account, entries, onAllEntries }: { account: AccountRow; entries: ReturnType<typeof useAccountEntriesQuery>; onAllEntries: () => void }) {
  const { t } = useTranslation();
  const nameOf = useAccountName();
  const subtitleOf = useAccountSubtitle();
  const name = nameOf(account.type, account.ownerName, shortPersonName);
  const data = entries.data && !isMissing(entries.data) ? entries.data : null;
  const live = data?.account ?? account;
  const formula = data ? accountFormula(data.breakdown) : null;
  const matches = formula ? formula.hold === live.hold && formula.available === live.available : true;
  const returned = data?.items.find((entry) => entryKind(entry) === 'returned' && entry.orderNumber);

  let list;
  if (account.entries === 0) list = null;
  else if (entries.isError && !entries.data) list = <LoadError variant="row" error={entries.error} onRetry={() => void entries.refetch()} />;
  else if (isMissing(entries.data)) list = <NotServed text={t('fac.notServed.entries')} />;
  else if (!data) list = <SkeletonRows rows={4} label={t('fac.loading.entries')} />;
  else {
    list = (
      <ul className={styles.entries} aria-label={t('fac.account.entriesOf', { name })} data-testid="fac-account-entries">
        {data.items.map((entry) => <EntryItem key={entry.id} entry={entry} accountType={account.type} />)}
      </ul>
    );
  }

  return (
    <section className={`${styles.card} ${styles.account}`} aria-labelledby="fac-account-h" data-testid="fac-account-card" data-account={account.id}>
      <div className={styles.accountHead}>
        <span className={styles.avatar} aria-hidden>{initials(account.ownerName ?? t(`fac.type.${account.type}`))}</span>
        <div style={{ minWidth: 0 }}>
          <h2 id="fac-account-h">{name}</h2>
          <p>{subtitleOf(account)}</p>
        </div>
      </div>
      <div className={styles.accountGrid}>
        <div className={styles.areaBal}>
          <div className={styles.balances}>
            <div>
              <span className={styles.statLabel}>{t('fac.view.AVAILABLE')}</span>
              <Amount value={live.available} size="large" testId="fac-account-available" />
            </div>
            <div>
              <span className={styles.statLabel}>{t('fac.view.HOLD')}</span>
              <Amount value={live.hold} size="medium" testId="fac-account-hold" />
            </div>
          </div>
          {live.available < 0 ? (
            <div className={styles.alert} role="note" data-testid="fac-account-negative">
              <TriangleAlert aria-hidden />
              <div className={styles.alertBody}>
                <p>{t('fac.account.negativeTitle')}</p>
                <p>
                  {returned ? t('fac.account.negativeReturn', { order: returned.orderNumber ?? '' }) : null}{' '}
                  {t('fac.account.negativeText', { amount: money(-live.available) })}
                </p>
              </div>
            </div>
          ) : null}
          {account.entries === 0 ? (
            <div className={styles.alert} data-tone="neutral" role="note" data-testid="fac-account-empty">
              <Inbox aria-hidden />
              <div className={styles.alertBody}>
                <p>{t('fac.account.emptyTitle')}</p>
                <p>
                  {t(account.type === 'AFFILIATE' ? 'fac.account.emptyText' : 'fac.account.emptyTextOther')}
                  {account.openOrders ? ` ${t('fac.account.emptyOrders', { name, count: account.openOrders })}` : ''}
                </p>
              </div>
            </div>
          ) : null}
        </div>
        {account.entries > 0 ? (
          <div className={styles.areaEnt}>
            <div className={styles.listHead}>
              <p>{t('fac.account.entries')} <span>{t('fac.account.newestFirst')}</span></p>
              <button type="button" className={styles.link} aria-haspopup="dialog" onClick={onAllEntries} data-testid="fac-all-entries">
                {t('fac.account.allEntries')}
                <ChevronRight aria-hidden />
              </button>
            </div>
            {list}
          </div>
        ) : null}
        {formula && data ? (
          <div className={styles.areaFor}>
            <div className={styles.formula} data-tone={matches ? undefined : 'danger'} data-testid="fac-account-formula">
              {matches ? <CircleCheck aria-hidden /> : <CircleX aria-hidden />}
              <div style={{ minWidth: 0 }}>
                <p>{t('fac.formula.title', { amount: money(formula.total) })}</p>
                <p>{t('fac.formula.terms', { terms: formula.text, available: money(formula.available), hold: money(formula.hold) })}</p>
                {matches ? null : <p className={styles.negative}>{t('fac.formula.cache', { hold: money(live.hold), available: money(live.available) })}</p>}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
