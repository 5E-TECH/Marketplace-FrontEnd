import { Drawer, message } from 'antd';
import { FileText, Info, X } from 'lucide-react';
import { useState } from 'react';
import type { ReturnRow } from '../../../features/wholesalerCabinet/lib/ordersView';
import type { StockReturnAct } from '../../../features/wholesalerCabinet/model/stockTypes';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import details from '../../WholesalerOrdersPage/components/OrderDetails.module.css';
import { defectAct, KIND_BADGE, pickupText, resultText, whenText } from '../model/returnsView';
import styles from '../WholesalerReturnsPage.module.css';

interface Props {
  row: ReturnRow | null;
  /** Brakni topshirish akti (OT-…, `stock/defects` → `returnAct`) — «Olib ketish» qatori. */
  returnAct: StockReturnAct | null;
  onClose: () => void;
}

/**
 * Qaytgan posilka yoki brak oynasi (optovik-qaytganlar «oynalar: brak akti, sabab va rasm, olib ketish vaqti» —
 * chizilmagan; optovik-buyurtmalar o'ng paneli 560 naqshida): mahsulot, soni, holat, vaqt, saralash natijasi, asos,
 * sabab, rasmlar (taklif §4), brak akti PDF va olib ketish holati. Mijoz ismi, telefoni va manzili yo'q.
 */
export function ReturnDrawer({ row, returnAct, onClose }: Props) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const act = row ? defectAct(row) : null;
  const openAct = () => {
    if (!act) return;
    setBusy(true);
    act.open()
      .catch((error: unknown) => void message.error(`${t('wr.dialog.pdfFailed')}: ${getApiErrorMessage(error)}`))
      .finally(() => setBusy(false));
  };
  const defect = row?.defect ?? null;
  const title = row
    ? row.kind === 'DEFECT'
      ? t('wr.dialog.defect', { product: row.productName })
      : t('wr.dialog.parcel', { orders: row.orders.join(', ') || t('wo.dash') })
    : '';
  const info = row
    ? row.kind === 'DEFECT' ? t('wr.dialog.pickupInfo')
      : row.kind === 'REFUNDED' ? t('wr.dialog.refundInfo')
        : row.kind === 'RESTOCKED' ? t('wr.dialog.restockedInfo')
          : t('wr.dialog.openInfo')
    : '';

  return (
    <Drawer open={row !== null} onClose={onClose} placement="right" size="min(560px, 100vw)" closable={false} rootClassName={details.root} destroyOnHidden aria-labelledby="wr-return-title">
      {row ? (
        <div className={details.panel} data-testid="return-panel">
          <div className={details.head}>
            <div className={details.headText}>
              <h3 id="wr-return-title">{title}</h3>
              <p>{row.kind === 'DEFECT' && row.orders.length ? t('wr.dialog.parcel', { orders: row.orders.join(', ') }) : `${row.productName} × ${formatMoney(row.quantity)}`}</p>
              <Badge tone={KIND_BADGE[row.kind].tone} icon={KIND_BADGE[row.kind].icon}>{t(`wr.kind.${row.kind}`)}</Badge>
            </div>
            <button type="button" className={details.close} aria-label={t('wr.dialog.close')} title={t('wr.dialog.close')} onClick={onClose}><X aria-hidden /></button>
          </div>
          <div className={details.body}>
            <dl className={styles.fields}>
              <div><dt>{t('wr.f.product')}</dt><dd>{row.productName || t('wo.dash')}</dd></div>
              <div><dt>{t('wr.f.qty')}</dt><dd>{t('wr.qty', { count: formatMoney(row.quantity) })}</dd></div>
              <div><dt>{t('wr.f.at')}</dt><dd>{whenText(row.at, t)}</dd></div>
              <div><dt>{t('wr.f.result')}</dt><dd data-tone={row.kind === 'DEFECT' ? 'danger' : row.kind === 'RESTOCKED' ? 'success' : undefined}>{resultText(row, t)}</dd></div>
              {defect ? (
                <>
                  <div>
                    <dt>{t('wr.f.basis')}</dt>
                    <dd>{defect.origin === 'RECEIVING' ? t('wr.f.receivingBasis', { number: defect.shipmentNumber ?? t('wo.dash') }) : row.orders.join(', ') || t('wo.dash')}</dd>
                  </div>
                  <div><dt>{t('wr.f.reason')}</dt><dd data-testid="return-reason">{defect.comment?.trim() || <span className={styles.muted}>{t('wr.f.reasonNone')}</span>}</dd></div>
                  <div>
                    <dt>{t('wr.f.photos')}</dt>
                    <dd data-testid="return-photos">
                      {defect.photos === undefined ? <span className={styles.muted}>{t('wr.f.photosUnsupported')}</span>
                        : defect.photos.length === 0 ? <span className={styles.muted}>{t('wr.f.photosNone')}</span>
                          : (
                            <span className={styles.photos}>
                              {defect.photos.map((src, index) => (
                                <a key={src} href={src} target="_blank" rel="noreferrer" className={styles.photo}>
                                  <img src={src} alt={t('wr.f.photo', { index: index + 1 })} loading="lazy" />
                                </a>
                              ))}
                            </span>
                          )}
                    </dd>
                  </div>
                  <div>
                    <dt>{t('wr.f.act')}</dt>
                    <dd>
                      {act ? (
                        <button type="button" className={styles.pdfButton} onClick={openAct} disabled={busy} data-testid="return-act-pdf">
                          <FileText aria-hidden />{t('wr.dialog.pdf')} · {act.label}
                        </button>
                      ) : t('wo.dash')}
                    </dd>
                  </div>
                  <div><dt>{t('wr.f.pickup')}</dt><dd data-testid="return-pickup">{pickupText(returnAct, t)}</dd></div>
                </>
              ) : null}
            </dl>
            <p className={details.info}><Info aria-hidden /><span>{info}</span></p>
          </div>
        </div>
      ) : null}
    </Drawer>
  );
}
