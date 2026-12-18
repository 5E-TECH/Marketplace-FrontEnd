import { LoaderCircle } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useBalanceMovementsQuery } from '../../../features/sellerFinance/api/sellerFinanceQueries';
import type { WithdrawalPage } from '../../../features/sellerFinance/model/sellerFinanceTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDate } from '../../../shared/lib/tashkentTime';
import styles from '../AffiliateBalancePage.module.css';
import { MOVEMENTS_PAGE_SIZE, movementQuery, NO_FILTERS, useMovementFilters, useMovementsQuery } from '../lib/movementFilters';
import { MovementFiltersBar, MovementsTab } from './MovementsTab';
import { WithdrawalsTab } from './WithdrawalsTab';

export type HistoryTab = 'movements' | 'withdrawals';

/**
 * «Tarix» (sotuvchi-balans, sotuvchi-yechish-tarixi): ikki tab — «Balans harakatlari» va «Pul yechish so‘rovlari»,
 * yonida soni. Tab URL da (`?tab=`), «Hamma so‘rovlar» va toastdagi «So‘rovni ko‘rish» shu yerga olib keladi.
 */
export function HistoryCard({ tab, onTab, withdrawals, highlightWithdrawal, withdrawalsPage, onWithdrawalsPage, phone, now, taxPercent, twoApprovalAbove, minAmount, available, delivered, confirmed, onWithdraw }: {
  tab: HistoryTab;
  onTab: (tab: HistoryTab) => void;
  withdrawals: { data: WithdrawalPage | undefined; isError: boolean; error: unknown; refetch: () => unknown };
  /** Bildirishnomadan ochilgan so'rov (`?withdrawal=`) — ro'yxatda ajratiladi. */
  highlightWithdrawal: string | null;
  withdrawalsPage: number;
  onWithdrawalsPage: (page: number) => void;
  phone: boolean;
  now: number;
  taxPercent: number;
  twoApprovalAbove: number;
  minAmount: number;
  available: number | null;
  delivered: number;
  confirmed: number;
  onWithdraw: () => void;
}) {
  const { t } = useTranslation();
  // Tab soni — filtrsiz birinchi sahifa (MovementsTab bilan bir kalit: qo'shimcha so'rov yo'q).
  const movementsCount = useBalanceMovementsQuery(movementQuery(NO_FILTERS, 1, MOVEMENTS_PAGE_SIZE, tashkentDate()));
  const filterState = useMovementFilters();
  const movements = useMovementsQuery(filterState, phone);
  const loading = tab === 'movements' ? movementsCount.isPending : !withdrawals.data && !withdrawals.isError;
  const count = (value: number | undefined | null) => (value === undefined || value === null ? '—' : String(value));

  const tabs: { key: HistoryTab; label: string; count: string }[] = [
    { key: 'movements', label: t('sfin.tab.movements'), count: movementsCount.data === null ? '—' : count(movementsCount.data?.total) },
    { key: 'withdrawals', label: t('sfin.tab.withdrawals'), count: count(withdrawals.data?.total) },
  ];

  // Telefonda tablar suriladi (R3): tanlangan tab ko'rinib tursin — faqat gorizontal, sahifa siljimaydi.
  const tabsRef = useRef<HTMLDivElement>(null);
  // Sonlar kelgach tab kengligi o'zgaradi — qayta suriladi.
  const countsKey = tabs.map((item) => item.count).join('/');
  useEffect(() => {
    const list = tabsRef.current;
    const active = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!list || !active || list.scrollWidth <= list.clientWidth) return;
    // Dizayndagidek: tanlangan tab o'ng chetga to'liq sig'adi (chapdan chiqib ketsa — chap chetga).
    const box = list.getBoundingClientRect();
    const item = active.getBoundingClientRect();
    if (item.right > box.right) list.scrollLeft += item.right - box.right;
    else if (item.left < box.left) list.scrollLeft -= box.left - item.left;
  }, [tab, phone, countsKey]);

  return (
    <section id="tarix" className={`${styles.card} ${styles.history}`} aria-labelledby="sfin-history" tabIndex={-1} data-testid="history">
      <div className={styles.cardHead}>
        <h2 id="sfin-history" className={styles.h2}>{t('sfin.history.title')}</h2>
        {loading ? (
          <span className={styles.lead}><LoaderCircle className={styles.spin} aria-hidden />{t('sfin.loading')}</span>
        ) : (
          <span className={styles.lead}>{tab === 'movements' ? t('sfin.history.leadMovements') : t('sfin.history.leadWithdrawals')}</span>
        )}
      </div>
      <div className={styles.historyBar}>
        <div ref={tabsRef} className={styles.tabs} role="tablist" aria-label={t('sfin.history.tabs')}>
          {tabs.map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              id={`sfin-tab-${item.key}`}
              aria-selected={tab === item.key}
              aria-controls="sfin-tabpanel"
              className={styles.pill}
              onClick={() => onTab(item.key)}
            >
              {item.label}
              <span className={styles.pillCount}>{item.count}</span>
            </button>
          ))}
        </div>
        {tab === 'movements' && movementsCount.data !== null ? <MovementFiltersBar state={filterState} phone={phone} total={movements.data?.total ?? 0} /> : null}
      </div>
      <div id="sfin-tabpanel" role="tabpanel" aria-labelledby={`sfin-tab-${tab}`} className={styles.tabPanel}>
        {tab === 'movements' ? (
          <MovementsTab
            state={filterState}
            phone={phone}
            available={available}
            delivered={delivered}
            confirmed={confirmed}
            onOpenWithdrawal={() => onTab('withdrawals')}
          />
        ) : (
          <WithdrawalsTab
            query={withdrawals}
            highlightId={highlightWithdrawal}
            page={withdrawalsPage}
            onPage={onWithdrawalsPage}
            phone={phone}
            now={now}
            taxPercent={taxPercent}
            twoApprovalAbove={twoApprovalAbove}
            minAmount={minAmount}
            onWithdraw={onWithdraw}
          />
        )}
      </div>
    </section>
  );
}
