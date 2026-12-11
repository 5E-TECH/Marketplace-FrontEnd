import { ChevronRight, Search, Undo2 } from 'lucide-react';
import { useId, useState } from 'react';
import { useOrdersQuery } from '../../features/orders/api/ordersQueries';
import { orderNumber } from '../../features/orders/lib/orderView';
import type { OrderListItem } from '../../features/orders/model/orderTypes';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { dayTime } from '../../shared/lib/dayTime';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import { useNow } from '../../shared/lib/useNow';
import { Dialog, DialogCancel } from '../../shared/ui/Dialog/Dialog';
import { LoadError } from '../../shared/ui/LoadError/LoadError';
import { formatMoney } from '../../shared/ui/MoneyText/formatMoney';
import ordersStyles from '../AdminOrdersPage/AdminOrdersPage.module.css';
import styles from './AdminReturnsPage.module.css';

/**
 * «So'rovni qayd etish» (admin-qaytarishlar): faqat «Yetkazildi» buyurtma tanlanadi (BE-18 `status=DELIVERED`), keyin
 * buyurtma kartasidagi «Qaytarish so'rovini qayd etish» oynasi ochiladi — sabab majburiy, muddatni backend tekshiradi.
 */
export function RecordReturnDialog({ onClose, onPick }: { onClose: () => void; onPick: (order: OrderListItem) => void }) {
  const { t } = useTranslation();
  const searchId = useId();
  const now = useNow();
  const [search, setSearch] = useState('');
  const term = useDebouncedValue(search.trim(), 300);
  const delivered = useOrdersQuery('ADMIN', { status: 'DELIVERED', ...(term ? { search: term } : {}), sort: '-statusAt', page: 1, limit: 8 });
  const items = delivered.data?.items ?? [];
  return (
    <Dialog
      open
      title={t('arq.pick.title')}
      description={t('arq.pick.sub')}
      icon={<Undo2 />}
      width={520}
      onClose={onClose}
      testId="returns-record-dialog"
      footer={<DialogCancel onClick={onClose}>{t('owh.dlg.cancel')}</DialogCancel>}
    >
      <div className={styles.pickBody}>
        <span className={ordersStyles.search}>
          <Search aria-hidden />
          <label htmlFor={searchId} className={ordersStyles.visuallyHidden}>{t('arq.pick.search')}</label>
          <input id={searchId} type="search" value={search} autoFocus placeholder={t('arq.pick.search')} onChange={(event) => setSearch(event.target.value)} />
        </span>
        {delivered.isError && !delivered.data ? <LoadError variant="row" error={delivered.error} onRetry={() => void delivered.refetch()} title={t('al.loadError')} /> : delivered.isPending ? (
          <p className={ordersStyles.loading} role="status"><span aria-hidden />{t('al.loading')}</p>
        ) : items.length ? (
          <ul className={styles.pickList} aria-label={t('arq.pick.list')}>
            {items.map((order) => (
              <li key={order.id}>
                <button type="button" onClick={() => onPick(order)} data-testid="returns-record-pick">
                  <span>
                    <strong>{orderNumber(order)} · {order.buyerName}</strong>
                    <span>{[order.productName, t('ord.sum', { amount: formatMoney(order.totalAmount) }), order.statusAt ? t('arq.pick.delivered', { when: dayTime(order.statusAt, t, now, true) }) : null].filter(Boolean).join(' · ')}</span>
                  </span>
                  <ChevronRight aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        ) : <p className={styles.pickEmpty}>{t(term ? 'arq.pick.none' : 'arq.pick.noneAll')}</p>}
        <p className={styles.pickNote}>{t('arq.pick.note')}</p>
      </div>
    </Dialog>
  );
}
