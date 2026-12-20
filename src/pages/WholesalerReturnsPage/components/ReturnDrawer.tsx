import { Drawer, message } from 'antd';
import { FileText, Info, X } from 'lucide-react';
import { useState } from 'react';
import type { PickupState, ReturnRow } from '../../../features/wholesalerCabinet/lib/ordersView';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import details from '../../WholesalerOrdersPage/components/OrderDetails.module.css';
import { defectAct, pickupText, resultText, STATE_BADGE, whenText } from '../model/returnsView';
import styles from '../WholesalerReturnsPage.module.css';

interface Props {
  row: ReturnRow | null;
  /** Brak qayerda: OT-akt holati (`/wholesaler/returns` → `acts`) yoki olib ketishni kutmoqda. */
  pickup: PickupState | null;
  onClose: () => void;
}

/**
 * Qaytgan posilka yoki brak oynasi (optovik-qaytganlar «oynalar: brak akti, sabab va rasm, olib ketish vaqti» —
 * chizilmagan; optovik-buyurtmalar o'ng paneli 560 naqshida): tur, mahsulot, soni, viloyat, vaqt, saralash natijasi,
 * teskari yozilgan summa, brakda — asos, sabab, rasmlar (taklif §4), brak akti PDF va olib ketish holati.
 * Mijoz ismi, telefoni va manzili yo'q.
 */
export function ReturnDrawer({ row, pickup, onClose }: Props) {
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
  const isDefect = row?.state === 'DEFECT';
  const title = row
    ? row.source === 'DEFECT'
      ? t('wr.dialog.defect', { product: row.productName })
      : t('wr.dialog.parcel', { orders: row.orderNumber ?? t('wo.dash') })
    : '';
  const info = row
    ? row.source === 'DEFECT' || isDefect ? t('wr.dialog.pickupInfo')
      : row.state === 'RESTOCKED' ? t('wr.dialog.restockedInfo')
        : row.kind === 'CUSTOMER_RETURN' ? t('wr.dialog.refundInfo')
          : t('wr.dialog.openInfo')
    : '';
  const basis = () => {
    if (defect?.origin === 'RECEIVING') return t('wr.f.receivingBasis', { number: defect.shipmentNumber ?? t('wo.dash') });
    return row?.orderNumber ?? t('wo.dash');
  };

  return (
    <Drawer open={row !== null} onClose={onClose} placement="right" size="min(560px, 100vw)" closable={false} rootClassName={details.root} destroyOnHidden aria-labelledby="wr-return-title">
      {row ? (
        <div className={details.panel} data-testid="return-panel">
          <div className={details.head}>
            <div className={details.headText}>
              <h3 id="wr-return-title">{title}</h3>
              <p>{row.source === 'DEFECT' && row.orderNumber ? t('wr.dialog.parcel', { orders: row.orderNumber }) : `${row.productName} × ${formatMoney(row.quantity)}`}</p>
              <Badge tone={STATE_BADGE[row.state].tone} icon={STATE_BADGE[row.state].icon}>{t(`wr.state.${row.state}`)}</Badge>
            </div>
            <button type="button" className={details.close} aria-label={t('wr.dialog.close')} title={t('wr.dialog.close')} onClick={onClose}><X aria-hidden /></button>
          </div>
          <div className={details.body}>
            <dl className={styles.fields}>
              {row.kind ? <div><dt>{t('wr.f.kind')}</dt><dd data-testid="return-kind">{t(`wr.kind.${row.kind}`)}</dd></div> : null}
              <div><dt>{t('wr.f.product')}</dt><dd>{row.productName || t('wo.dash')}</dd></div>
              <div><dt>{t('wr.f.qty')}</dt><dd>{t('wr.qty', { count: formatMoney(row.quantity) })}</dd></div>
              {row.source === 'RETURN' ? <div><dt>{t('wr.f.region')}</dt><dd>{row.regionName ?? t('wo.dash')}</dd></div> : null}
              <div><dt>{t('wr.f.at')}</dt><dd>{whenText(row.at, t)}</dd></div>
              <div><dt>{t('wr.f.result')}</dt><dd data-tone={isDefect ? 'danger' : row.state === 'RESTOCKED' ? 'success' : undefined}>{resultText(row, t)}</dd></div>
              {row.amount !== null ? (
                <div><dt>{t('wr.f.amount')}</dt><dd data-tone="danger" data-testid="return-amount">{t('wr.reversed', { amount: formatMoney(Math.abs(row.amount)) })}</dd></div>
              ) : null}
              {isDefect ? (
                <>
                  <div><dt>{t('wr.f.basis')}</dt><dd>{basis()}</dd></div>
                  <div>
                    <dt>{t('wr.f.reason')}</dt>
                    <dd data-testid="return-reason">{defect ? defect.comment?.trim() || <span className={styles.muted}>{t('wr.f.reasonNone')}</span> : <span className={styles.muted}>{t('wo.dash')}</span>}</dd>
                  </div>
                  <div>
                    <dt>{t('wr.f.photos')}</dt>
                    <dd data-testid="return-photos">
                      {defect?.photos === undefined ? <span className={styles.muted}>{t('wr.f.photosUnsupported')}</span>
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
                  <div><dt>{t('wr.f.pickup')}</dt><dd data-testid="return-pickup">{pickup ? pickupText(pickup, t) : t('wo.dash')}</dd></div>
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
