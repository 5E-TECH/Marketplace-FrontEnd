import { CloudOff, Package, PackageCheck, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useStaleLotsQuery } from '../../../features/wholesalerCabinet/api/analyticsQueries';
import { canRequestReturn, openRequestOf, staleProducts, staleSummary } from '../../../features/wholesalerCabinet/lib/analyticsView';
import { httpStatus } from '../../../features/wholesalerCabinet/lib/httpStatus';
import type { StaleLot } from '../../../features/wholesalerCabinet/model/analyticsTypes';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { LotReturnRequestDialog } from '../../../features/wholesalerCabinet/ui/LotReturnRequestDialog';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDay } from '../../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { PillSelect } from '../../../shared/ui/PillSelect/PillSelect';
import slow from '../slowStock.module.css';
import styles from '../WholesalerStockPage.module.css';
import { Tag } from './StockParts';

const MISSING = new Set([404, 405, 501]);
/** Sana (`YYYY-MM-DD`) — Toshkent kuni sifatida. */
const dateDay = (day: string) => tashkentDay(`${day}T12:00:00+05:00`);

/**
 * «Sekin sotilayotgan» (optovik-sekin №253, OMB-8; taxtasi chizilmagan — «Qoldiq» partiyalar bloki uslubida): 90
 * kundan beri sotilmagan partiyalar (`GET /wholesaler/stock/stale-lots`, server sanaydi va saralaydi), mahsulot filtri
 * va «Qaytarib olish» — mavjud so'rov oynasi (`POST /wholesaler/stock/lots/{id}/return-request`). So'rovi ochiq
 * partiyada tugma o'rniga holat; ro'yxat yuborilgach o'zi yangilanadi.
 */
export function SlowStock() {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const [params, setParams] = useSearchParams();
  const query = useStaleLotsQuery();
  const [requestLot, setRequestLot] = useState<StaleLot | null>(null);
  const data = query.data;
  const items = data?.items ?? [];
  const days = data?.staleDays ?? 90;
  const products = staleProducts(items);
  const wanted = params.get('product') ?? '';
  // Ro'yxatda yo'q mahsulot manzilda qolsa — filtr qo'yilmaydi (bo'sh jadval chiqmasin).
  const productId = products.some((item) => item.value === wanted) ? wanted : '';
  const rows = productId ? items.filter((item) => item.productId === productId) : items;
  const summary = staleSummary(rows);

  const setProduct = (value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set('product', value);
    else next.delete('product');
    setParams(next, { replace: true });
  };

  const head = (
    <div className={slow.head}>
      <div className={slow.title}>
        <h2 id="slow-title">{t('ws.title', { days })}</h2>
        <p>{t('ws.sub')}</p>
      </div>
      {products.length ? (
        <div className={slow.filters}>
          <PillSelect
            label={t('ws.filter.product')}
            icon={Package}
            value={productId}
            onChange={setProduct}
            options={[{ value: '', label: t('ws.filter.all') }, ...products]}
            onClear={() => setProduct('')}
            clearLabel={t('ws.filter.clear')}
          />
        </div>
      ) : null}
    </div>
  );

  const body = (() => {
    if (query.isPending) {
      return <p className={styles.loading} data-testid="slow-loading"><span className={styles.spinner} aria-hidden />{t('ws.loading')}</p>;
    }
    if (query.isError && MISSING.has(httpStatus(query.error) ?? 0)) {
      return (
        <div className={slow.state} data-testid="slow-missing">
          <span className={slow.stateIcon} aria-hidden><CloudOff /></span>
          <h3>{t('ws.missing.title')}</h3>
          <p>{t('ws.missing.text')}</p>
        </div>
      );
    }
    if (!data) {
      return (
        <div data-testid="slow-error">
          <LoadError error={query.error} onRetry={() => void query.refetch()} heading={t('ws.error.title')} body={t('ws.error.text')} />
        </div>
      );
    }
    if (!items.length) {
      return (
        <div className={slow.state} data-testid="slow-empty">
          <span className={slow.stateIcon} data-tone="success" aria-hidden><PackageCheck /></span>
          <h3>{t('ws.empty.title')}</h3>
          <p>{t('ws.empty.text')}</p>
        </div>
      );
    }
    return (
      <>
        <p className={slow.summary} data-testid="slow-summary">
          <strong>{t('ws.summary', { lots: summary.lots, units: summary.units })}</strong>
          {summary.requested ? ` · ${t('ws.summaryRequested', { count: summary.requested })}` : null}
        </p>
        {phone ? <PhoneList rows={rows} onRequest={setRequestLot} /> : <LotTable rows={rows} onRequest={setRequestLot} />}
      </>
    );
  })();

  return (
    <section className={cabinet.card} aria-labelledby="slow-title" aria-busy={query.isPending || undefined} data-testid="slow-stock">
      {head}
      {body}
      {data && items.length ? <p className={styles.legend}>{t('ws.foot')}</p> : null}
      <LotReturnRequestDialog lot={requestLot} onClose={() => setRequestLot(null)} />
    </section>
  );
}

interface ListProps {
  rows: readonly StaleLot[];
  onRequest: (lot: StaleLot) => void;
}

/** Holat ustuni: ochiq so'rov — belgi va miqdor; aks holda «Qaytarib olish». */
function RequestCell({ lot, onRequest }: { lot: StaleLot; onRequest: (lot: StaleLot) => void }) {
  const { t } = useTranslation();
  const request = openRequestOf(lot);
  if (request) {
    return (
      <span className={styles.actionCell} data-testid="slow-request-status">
        {request.status === 'SCHEDULED' && request.pickupDate
          ? <Tag tone="info">{t('ws.status.SCHEDULED', { date: dateDay(request.pickupDate) })}</Tag>
          : <Tag tone="warning">{t('ws.status.REQUESTED')}</Tag>}
        <span className={cabinet.muted}>{t('ws.pcs', { count: request.quantity })}</span>
      </span>
    );
  }
  if (!canRequestReturn(lot)) return null;
  return (
    <button
      type="button"
      className={`${cabinet.smallButton} ${slow.request}`}
      onClick={() => onRequest(lot)}
      aria-label={t('ws.requestFor', { number: lot.number })}
      data-testid="slow-request"
    >
      <Undo2 aria-hidden />{t('ws.request')}
    </button>
  );
}

function LotTable({ rows, onRequest }: ListProps) {
  const { t } = useTranslation();
  return (
    <div className={cabinet.tableWrap}>
      <table className={`${cabinet.table} ${styles.grid}`} data-wide>
        <caption className={cabinet.visuallyHidden}>{t('ws.caption')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('ws.col.product')}</th>
            <th scope="col">{t('ws.col.lot')}</th>
            <th scope="col">{t('ws.col.received')}</th>
            <th scope="col">{t('ws.col.lastSale')}</th>
            <th scope="col" data-end>{t('ws.col.days')}</th>
            <th scope="col" data-end>{t('ws.col.onHand')}</th>
            <th scope="col">{t('ws.col.action')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((lot) => (
            <tr key={lot.id} data-testid={`slow-row-${lot.id}`}>
              <td>
                <span className={styles.stack} data-strong>
                  <span>{lot.productName}</span>
                  <span>{lot.sku}</span>
                </span>
              </td>
              <td>
                <span className={styles.stack}>
                  <span>{lot.number}</span>
                  {lot.expiryDate ? <span>{t('ws.expiry', { date: dateDay(lot.expiryDate) })}</span> : lot.batch ? <span>{lot.batch}</span> : null}
                </span>
              </td>
              <td>{tashkentDay(lot.receivedAt)}</td>
              <td data-muted={lot.lastSaleAt ? undefined : true}>{lot.lastSaleAt ? tashkentDay(lot.lastSaleAt) : t('ws.never')}</td>
              <td data-end>
                <span className={styles.stack}>
                  <span className={slow.days} data-testid="slow-days">{t('ws.days', { count: lot.daysWithoutSale })}</span>
                  {lot.notifiedAt ? <span>{t('ws.notified', { date: tashkentDay(lot.notifiedAt) })}</span> : null}
                </span>
              </td>
              <td data-end><strong className={styles.strong} data-testid="slow-on-hand">{lot.onHand}</strong></td>
              <td><RequestCell lot={lot} onRequest={onRequest} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PhoneList({ rows, onRequest }: ListProps) {
  const { t } = useTranslation();
  return (
    <ul className={cabinet.phoneList}>
      {rows.map((lot) => (
        <li key={lot.id} className={cabinet.phoneItem} data-testid={`slow-row-${lot.id}`}>
          <span className={cabinet.phoneTop}>
            <span className={cabinet.phoneName}>{lot.productName}</span>
            <span className={slow.days} data-testid="slow-days">{t('ws.days', { count: lot.daysWithoutSale })}</span>
          </span>
          <span className={cabinet.phoneMeta}>
            {[lot.number, lot.sku, lot.expiryDate ? t('ws.expiry', { date: dateDay(lot.expiryDate) }) : null].filter(Boolean).join(' · ')}
          </span>
          <dl className={cabinet.phoneGrid}>
            <div><dt>{t('ws.col.received')}</dt><dd>{tashkentDay(lot.receivedAt)}</dd></div>
            <div><dt>{t('ws.col.lastSale')}</dt><dd>{lot.lastSaleAt ? tashkentDay(lot.lastSaleAt) : t('ws.never')}</dd></div>
            <div><dt>{t('ws.col.onHand')}</dt><dd data-testid="slow-on-hand">{t('ws.pcs', { count: lot.onHand })}</dd></div>
            {lot.notifiedAt ? <div><dt>{t('ws.col.notified')}</dt><dd>{tashkentDay(lot.notifiedAt)}</dd></div> : null}
          </dl>
          <span className={slow.itemAction}><RequestCell lot={lot} onRequest={onRequest} /></span>
        </li>
      ))}
    </ul>
  );
}
