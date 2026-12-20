import { ChevronRight, CircleCheck, CircleX, Inbox, TriangleAlert } from 'lucide-react';
import { useEffect } from 'react';
import { useAccountEntriesQuery, useLastWithdrawals } from '../../../features/financeAccounts/api/accountsQueries';
import { entryKind, money } from '../../../features/financeAccounts/lib/ledgerView';
import type { AccountRef, EntriesPage, FinanceAccount } from '../../../features/financeAccounts/model/accountTypes';
import { Amount, EntryItem, SkeletonRows } from '../../../features/financeAccounts/ui/parts';
import { accountStyles as styles, useAccountName, useAccountSubtitle } from '../../../features/financeAccounts/ui/helpers';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { initials } from '../../../shared/lib/initials';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';

const RECENT = 8;

/**
 * Tanlangan hisob (moliya-hisoblar №221 o'ng panel): mavjud (manfiy — qizil va ogohlantirish), ushlab turilgan, oxirgi
 * 8 yozuv (buyurtma raqami bilan — TC2), «Barcha yozuvlar» — panel, pastda jonli MOL-1: qoldiq = yozuvlar yig'indisi
 * (TC6, backend `verification`). Yozuvi yo'q hisob (backend: `accountId: null`) — «Hali yozuv yo‘q».
 */
interface AccountCardProps {
  account: AccountRef;
  onAllEntries: (account: FinanceAccount) => void;
  /** Telefon sahifasi sarlavhasi uchun: hisob ma'lumoti kelganda. */
  onLoaded?: (account: FinanceAccount) => void;
}

export function AccountCard({ account, onAllEntries, onLoaded }: AccountCardProps) {
  const { t } = useTranslation();
  const entries = useAccountEntriesQuery(account, { page: 1, limit: RECENT });
  const data = entries.data ?? null;
  useEffect(() => {
    if (data && onLoaded) onLoaded(data.account);
  }, [data, onLoaded]);
  if (!data) {
    return (
      <section className={styles.card} aria-label={t('fac.account.label')} data-testid="fac-account-card">
        {entries.isError ? <LoadError variant="row" error={entries.error} onRetry={() => void entries.refetch()} /> : <SkeletonRows rows={5} label={t('fac.loading.entries')} />}
      </section>
    );
  }
  return <AccountCardBody refOf={account} data={data} onAllEntries={() => onAllEntries(data.account)} />;
}

function AccountCardBody({ refOf, data, onAllEntries }: { refOf: AccountRef; data: EntriesPage; onAllEntries: () => void }) {
  const { t } = useTranslation();
  const nameOf = useAccountName();
  const subtitleOf = useAccountSubtitle();
  const seller = refOf.type === 'AFFILIATE' && refOf.ownerId ? refOf.ownerId : null;
  const last = useLastWithdrawals(seller ? [seller] : []).get(seller ?? '') ?? null;
  const name = nameOf(refOf, true);
  const live = data.account;
  const { verification } = data;
  const empty = verification.entries === 0;
  const returned = data.items.find((entry) => entryKind(entry) === 'returned' && entry.orderNumber);

  return (
    <section className={`${styles.card} ${styles.account}`} aria-labelledby="fac-account-h" data-testid="fac-account-card" data-account={`${refOf.type}:${refOf.ownerId ?? '-'}`}>
      <div className={styles.accountHead}>
        <span className={styles.avatar} aria-hidden>{initials(nameOf(refOf))}</span>
        <div style={{ minWidth: 0 }}>
          <h2 id="fac-account-h">{name}</h2>
          <p>{subtitleOf(refOf, last)}</p>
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
          {live.feeHeld > 0 ? <p className={styles.note} data-testid="fac-account-fee-held">{t('fac.account.feeHeld', { amount: money(live.feeHeld) })}</p> : null}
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
          {empty ? (
            <div className={styles.alert} data-tone="neutral" role="note" data-testid="fac-account-empty">
              <Inbox aria-hidden />
              <div className={styles.alertBody}>
                <p>{t('fac.account.emptyTitle')}</p>
                <p>{t(refOf.type === 'AFFILIATE' ? 'fac.account.emptyText' : 'fac.account.emptyTextOther')}</p>
              </div>
            </div>
          ) : null}
        </div>
        {empty ? null : (
          <div className={styles.areaEnt}>
            <div className={styles.listHead}>
              <p>{t('fac.account.entries')} <span>{t('fac.account.newestFirst')}</span></p>
              <button type="button" className={styles.link} aria-haspopup="dialog" onClick={onAllEntries} data-testid="fac-all-entries">
                {t('fac.account.allEntries')}
                <ChevronRight aria-hidden />
              </button>
            </div>
            <ul className={styles.entries} aria-label={t('fac.account.entriesOf', { name })} data-testid="fac-account-entries">
              {data.items.map((entry) => <EntryItem key={entry.id} entry={entry} accountType={refOf.type} />)}
            </ul>
          </div>
        )}
        {empty ? null : (
          <div className={styles.areaFor}>
            <div className={styles.formula} data-tone={verification.ok ? undefined : 'danger'} data-testid="fac-account-formula">
              {verification.ok ? <CircleCheck aria-hidden /> : <CircleX aria-hidden />}
              <div style={{ minWidth: 0 }}>
                <p>{t('fac.formula.title', { amount: money(verification.entriesSum) })}</p>
                <p>{t('fac.formula.live', { count: verification.entries, available: money(verification.availableSum), hold: money(verification.holdSum), reversed: money(verification.reversedSum) })}</p>
                {verification.ok ? null : <p className={styles.negative}>{t('fac.formula.cache', { hold: money(live.hold), available: money(live.available) })}</p>}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
