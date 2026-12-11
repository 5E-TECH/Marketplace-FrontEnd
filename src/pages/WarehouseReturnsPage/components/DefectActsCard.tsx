import { ChevronRight, Download } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { HandoverState } from '../../../features/returns/model/returnTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import shared from '../../WarehousePickingPage/WarehousePickingPage.module.css';
import styles from '../WarehouseReturnsPage.module.css';

export interface ActRow {
  number: string;
  orderId: string;
  productName: string;
  quantity: number;
  createdAt: string;
  wholesalerActId: string | null;
  state: HandoverState;
}

/** «Brak aktlari» — optovikka hali topshirilmagan brak; PDF — BE-17 `defect-act.pdf`. */
export function DefectActsCard({ acts, onPrint }: { acts: readonly ActRow[]; onPrint: (act: ActRow) => void }) {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const handover = (act: ActRow) => act.wholesalerActId && act.state !== 'NEXT'
    ? { title: act.wholesalerActId, sub: t(act.state === 'HANDED' ? 'rtn.acts.handed' : 'rtn.acts.awaiting') }
    : { title: t('rtn.acts.next'), sub: t('rtn.acts.nextSub') };
  const pdf = (act: ActRow) => (
    <button type="button" className={styles.actLink} aria-label={t('rtn.acts.pdfAria', { number: act.number })} onClick={() => onPrint(act)}>{t('rtn.acts.pdf')}<Download aria-hidden /></button>
  );
  return (
    <section className={shared.card} aria-labelledby="returns-acts" data-testid="returns-acts">
      <div className={shared.cardHead}>
        <div className={shared.cardTitle}>
          <h2 id="returns-acts">{t('rtn.acts.title')}</h2>
          <span>{t('rtn.acts.sub')} <span className={styles.placeholder}>{t('rtn.acts.placeTbd')}</span>.</span>
        </div>
      </div>
      {phone ? (
        <ul className={styles.actRows} aria-label={t('rtn.acts.title')}>
          {acts.map((act) => (
            <li key={act.number}>
              <div className={styles.rowTop}><strong>{act.number}</strong>{pdf(act)}</div>
              <span className={styles.rowMeta}><strong className={styles.rowName}>{act.productName}</strong> · {t('rtn.sort.pieces', { count: act.quantity })} · {leadNumber(act.orderId)}</span>
              <div className={styles.rowFoot}><span>{tashkentDateTime(act.createdAt)}</span><span>{`${handover(act).title} · ${handover(act).sub}`}</span></div>
            </li>
          ))}
        </ul>
      ) : (
        <div className={shared.scroll}>
          <table className={shared.table} aria-label={t('rtn.acts.title')}>
            <thead>
              <tr>
                <th>{t('rtn.acts.col.act')}</th>
                <th>{t('rtn.acts.col.product')}</th>
                <th>{t('rtn.acts.col.created')}</th>
                <th>{t('rtn.acts.col.wholesaler')}</th>
                <th style={{ textAlign: 'right' }}>{t('rtn.acts.col.pdf')}</th>
              </tr>
            </thead>
            <tbody>
              {acts.map((act) => (
                <tr key={act.number}>
                  <td><span className={shared.cell}>{act.number}</span></td>
                  <td><span className={shared.stack}><span>{act.productName}</span><span>{`${t('rtn.sort.pieces', { count: act.quantity })} · ${leadNumber(act.orderId)}`}</span></span></td>
                  <td>{tashkentDateTime(act.createdAt)}</td>
                  <td><span className={shared.stack}><span>{handover(act).title}</span><span>{handover(act).sub}</span></span></td>
                  <td style={{ textAlign: 'right' }}>{pdf(act)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className={styles.actsFoot}>
        <Link to="/warehouse/wholesaler-handover" className={shared.linkButton} data-touch="">{t('rtn.acts.toWholesaler')}<ChevronRight aria-hidden /></Link>
      </div>
    </section>
  );
}
