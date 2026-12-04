import { ChevronRight, FileText, PackagePlus } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { shipmentPath } from '../../../features/wholesalerCabinet/lib/cabinetPaths';
import { hasAct, useShipmentActDownload } from '../../../features/wholesalerCabinet/lib/shipmentView';
import type { CabinetShipment } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { arrivalNote, shipmentTitle } from '../../../features/inbound/lib/shipmentLabels';
import type { InboundShipment } from '../../../features/inbound/model/inboundTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { dayLabel } from '../../../features/wholesalerCabinet/lib/panelStats';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import styles from '../WholesalerHomePage.module.css';

interface ShipmentsCardProps {
  shipments: readonly CabinetShipment[] | null;
  failed: boolean;
  phone: boolean;
  compact: boolean;
  /** Tasdiqlangan mahsulot bor — bo'sh holatda «Postavka arizasi» faol. */
  canRequest: boolean;
}

/**
 * «Oxirgi postavkalar» (optovik-bosh): 5 ta oxirgi ariza; qabul akti — qabuldan keyin PDF. Planshetda «Brak» ustuni
 * yashiriladi, telefonda — karta ro'yxati. Panel so'rovi yiqilsa ham bu blok alohida yuklanadi.
 */
export function ShipmentsCard({ shipments, failed, phone, compact, canRequest }: ShipmentsCardProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const act = useShipmentActDownload();
  const title = (shipment: CabinetShipment) => shipmentTitle(t, shipment as unknown as InboundShipment);
  const note = (shipment: CabinetShipment) =>
    shipment.status === 'CANCELLED' ? t('wc.home.ship.cancelled') : arrivalNote(t, shipment as unknown as InboundShipment);
  const accepted = (shipment: CabinetShipment, value: number) => (hasAct(shipment) ? String(value) : t('wc.panel.dash'));
  const actCell = (shipment: CabinetShipment) =>
    hasAct(shipment) ? (
      <button
        type="button"
        className={cabinet.pdf}
        disabled={act.busy === shipment.id}
        onClick={(event) => {
          event.stopPropagation();
          act.download(shipment);
        }}
      >
        <FileText aria-hidden />
        {t('wc.home.ship.actPdf')}
      </button>
    ) : shipment.status === 'CANCELLED' ? (
      <span className={cabinet.cellSub}>{t('wc.panel.dash')}</span>
    ) : (
      <span className={cabinet.cellSub}>{t('wc.home.ship.actLater')}</span>
    );

  return (
    <section className={cabinet.card} aria-labelledby="wc-home-shipments">
      <div className={cabinet.cardHead}>
        <div className={cabinet.cardTitle}>
          <h2 id="wc-home-shipments">{t('wc.home.ship.title')}</h2>
          <span className={cabinet.cardSub}>{t('wc.home.ship.sub')}</span>
        </div>
        <Link to="/wholesaler/shipments" className={cabinet.link}>
          {t('wc.home.ship.link')}
          <ChevronRight aria-hidden />
        </Link>
      </div>

      {failed && !shipments ? (
        <div className={cabinet.errorBlock} role="alert">
          <p>{t('wc.home.ship.loadFailed')}</p>
        </div>
      ) : shipments && shipments.length === 0 ? (
        <div className={styles.emptyShip}>
          <strong>{t('wc.home.ship.empty')}</strong>
          <p>{t('wc.home.ship.emptyText')}</p>
          {canRequest ? (
            <Link to="/wholesaler/shipments/new" className={cabinet.smallPrimary}>
              <PackagePlus aria-hidden />
              {t('wc.home.products.request')}
            </Link>
          ) : (
            <>
              <button type="button" className={cabinet.smallPrimary} disabled>
                <PackagePlus aria-hidden />
                {t('wc.home.products.request')}
              </button>
              <span>{t('wc.home.ship.emptyHint')}</span>
            </>
          )}
        </div>
      ) : phone ? (
        <ul className={cabinet.phoneList}>
          {(shipments ?? []).map((shipment) => (
            <li key={shipment.id}>
              <Link to={shipmentPath(shipment.id)} className={`${cabinet.phoneItem} ${styles.shipItem}`}>
                <span className={cabinet.phoneTop}>
                  <span className={styles.shipNumber}>{shipment.number}</span>
                  <StatusBadge family="shipment" code={shipment.status} />
                </span>
                <span className={cabinet.phoneName}>{title(shipment)}</span>
                <span className={styles.shipLine}>
                  <span>{[dayLabel(shipment.expectedAt), note(shipment)].filter(Boolean).join(' · ')}</span>
                  <span>
                    {hasAct(shipment)
                      ? t('wc.home.ship.phoneAccepted', { declared: shipment.declared, accepted: shipment.accepted })
                      : t('wc.home.ship.phoneDeclared', { declared: shipment.declared })}
                  </span>
                </span>
                {/* Kartaning ichida tugma bo'lmaydi (havola ichida) — akt postavka kartasidan yuklanadi. */}
                <span className={cabinet.phoneMeta}>
                  {hasAct(shipment) ? t('wc.home.ship.actPdf') : shipment.status === 'CANCELLED' ? null : t('wc.home.ship.actPhoneLater')}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className={cabinet.tableWrap}>
          <table className={cabinet.table}>
            <caption className={cabinet.visuallyHidden}>{t('wc.home.ship.title')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('wc.home.ship.colNumber')}</th>
                <th scope="col">{t('wc.home.ship.colProduct')}</th>
                <th scope="col">{t('wc.home.ship.colExpected')}</th>
                <th scope="col" data-end>{t('wc.home.ship.colDeclared')}</th>
                <th scope="col" data-end>{t('wc.home.ship.colAccepted')}</th>
                {compact ? null : <th scope="col" data-end>{t('wc.home.ship.colDefect')}</th>}
                <th scope="col">{t('wc.home.ship.colStatus')}</th>
                <th scope="col" data-end>{t('wc.home.ship.colAct')}</th>
              </tr>
            </thead>
            <tbody>
              {shipments === null
                ? [0, 1, 2].map((index) => (
                    <tr key={index}>
                      {[...Array(compact ? 7 : 8).keys()].map((cell) => <td key={cell}><span className={styles.bone} data-size="small" /></td>)}
                    </tr>
                  ))
                : shipments.map((shipment) => {
                    const sub = note(shipment);
                    return (
                      <tr key={shipment.id} className={cabinet.clickRow} onClick={() => void navigate(shipmentPath(shipment.id))}>
                        <td>
                          <Link to={shipmentPath(shipment.id)} className={cabinet.code} onClick={(event) => event.stopPropagation()}>{shipment.number}</Link>
                        </td>
                        <td><span className={styles.shipProduct}>{title(shipment)}</span></td>
                        <td data-tall>
                          <span className={cabinet.cellStack}>
                            <span className={cabinet.tabular}>{dayLabel(shipment.expectedAt)}</span>
                            {sub ? <span className={cabinet.cellSub} data-tight>{sub}</span> : null}
                          </span>
                        </td>
                        <td data-end>{shipment.declared}</td>
                        <td data-end>{hasAct(shipment) ? <strong>{shipment.accepted}</strong> : t('wc.panel.dash')}</td>
                        {compact ? null : <td data-end>{accepted(shipment, shipment.defect)}</td>}
                        <td><StatusBadge family="shipment" code={shipment.status} /></td>
                        <td data-end>{actCell(shipment)}</td>
                      </tr>
                    );
                  })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
