import { RefreshCw } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLotsQuery, useWarehouseStockView } from '../../features/inbound/api/inboundQueries';
import { useCountsQuery } from '../../features/inventoryCount/api/inventoryCountQueries';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { tashkentClock, tashkentDate } from '../../shared/lib/tashkentTime';
import { ExpiryTab } from './components/ExpiryTab';
import { InventoryTab } from './components/InventoryTab';
import { StockListTab } from './components/StockListTab';
import styles from './WarehouseStockPage.module.css';

type Tab = 'list' | 'expiry' | 'inventory';
const TABS: readonly Tab[] = ['list', 'expiry', 'inventory'];

/**
 * «Qoldiq» (omborchi; FE-16): «Ro'yxat» — SKU bo'yicha qoldiq (ombor-qoldiq), «Muddat» — partiyalar va 60 kun
 * qoidasi (ombor-muddat, OMB-3). Muddati 60 kundan kam partiya omborda, lekin «mavjud»ga kirmaydi (TC4).
 * «Inventarizatsiya» (FE-75, ombor-inventarizatsiya; karkas: «tab «Inventarizatsiya» (Qoldiq)») — sanash vazifalari, OMB-7.
 */
export default function WarehouseStockPage() {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const [params, setParams] = useSearchParams();
  const tab: Tab = TABS.find((key) => key === params.get('tab')) ?? 'list';
  const stock = useWarehouseStockView();
  const lots = useLotsQuery();
  // Inventarizatsiya: birinchi sahifa — yorliq soni (rejalashtirilgan va sanalmoqda) va KPI uchun.
  const counts = useCountsQuery({ page: 1, limit: 20 });
  const active = tab === 'list' ? stock : tab === 'expiry' ? lots : counts;
  const countData = counts.data?.available ? counts.data.data.counts : null;
  const tabsRef = useRef<HTMLDivElement>(null);
  // Telefonda yorliqlar yonga suriladi: tanlangani («Inventarizatsiya» — oxirgisi) chetda qirqilib qolmasin.
  useLayoutEffect(() => {
    const list = tabsRef.current;
    const selected = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!list || !selected) return;
    const box = list.getBoundingClientRect();
    const item = selected.getBoundingClientRect();
    if (item.right > box.right) list.scrollLeft += item.right - box.right;
    else if (item.left < box.left) list.scrollLeft -= box.left - item.left;
  }, [tab]);
  const today = tashkentDate();
  // Diqqat talab qiladigan partiyalar: sotuvdan chiqarilgan va muddati o'tgan.
  const attention = (lots.data ?? []).filter((lot) => lot.blocked || lot.expiryDate < today).length;

  return (
    <div className={styles.page} data-testid="stock-page" data-tab={tab}>
      <div className={styles.head}>
        <div ref={tabsRef} className={styles.tabs} role="tablist" aria-label={t('inb.stock.tabsAria')}>
          {([['list', 'inb.stock.tabList', stock.data?.length ?? 0], ['expiry', 'inb.stock.tabExpiry', attention], ['inventory', 'ivc.tab', countData ? countData.PLANNED + countData.COUNTING : '—']] as const).map(([key, label, count]) => (
            <button key={key} type="button" role="tab" className={styles.tab} aria-selected={tab === key} onClick={() => setParams(key === 'list' ? {} : { tab: key }, { replace: true })}>
              {t(label)}<span className={styles.count}>{count}</span>
            </button>
          ))}
        </div>
        {phone ? null : (
          <div className={styles.updated}>
            <span>{t('inb.stock.updated')} <strong>{active.dataUpdatedAt ? tashkentClock(active.dataUpdatedAt) : '—'}</strong></span>
            <button type="button" className={styles.refresh} onClick={() => void Promise.all([stock.refetch(), lots.refetch(), counts.refetch()])}>
              <RefreshCw aria-hidden />{t('inb.stock.refresh')}
            </button>
          </div>
        )}
      </div>
      {tab === 'list' ? <StockListTab query={stock} lots={lots.data ?? []} phone={phone} />
        : tab === 'expiry' ? <ExpiryTab query={lots} stock={stock.data ?? []} phone={phone} />
          : <InventoryTab summary={counts} phone={phone} />}
    </div>
  );
}
