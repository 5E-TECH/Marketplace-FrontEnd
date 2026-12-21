import { CircleCheck } from 'lucide-react';
import type { WholesalerLine } from '../../../features/returns/model/returnTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { tashkentDay } from '../../../shared/lib/tashkentTime';
import shared from '../../WarehousePickingPage/WarehousePickingPage.module.css';
import styles from '../WarehouseWholesalerPage.module.css';

const REASON_TITLE = { INBOUND: 'owh.reason.inbound', RETURN: 'owh.reason.return', LOT_RETURN: 'owh.reason.lotReturn' } as const;
const REASON_BASIS = { INBOUND: 'owh.reason.inboundAct', RETURN: 'owh.reason.returnAct', LOT_RETURN: 'owh.reason.lotReturnAct' } as const;

/**
 * Sabab sarlavhasi va asos qatori: «Brak akti BA-000041 · 13.01.2027 · L-1012 · «izoh»». Qaytarib olish (`RR-…`) izohini
 * backend o'zi yig'adi (so'rov, «brak emas», olib ketish kuni, optovik izohi) — shu matn asos qatori bo'ladi.
 */
function useLineReason() {
  const { t } = useTranslation();
  return {
    title: (line: WholesalerLine) => t(REASON_TITLE[line.source]),
    basis: (line: WholesalerLine, withNote = true) => {
      if (line.source === 'LOT_RETURN') {
        if (withNote && line.note) return line.note;
        return [t(REASON_BASIS.LOT_RETURN, { id: line.basis }), line.pickupDate ? t('owh.reason.pickup', { date: tashkentDay(`${line.pickupDate}T12:00:00+05:00`) }) : null].filter(Boolean).join(' · ');
      }
      return [
        t(REASON_BASIS[line.source], { id: line.basis }),
        line.basisAt ? tashkentDay(line.basisAt) : null,
        line.orderId ? leadNumber(line.orderId) : null,
        withNote && line.note ? `«${line.note}»` : null,
      ].filter(Boolean).join(' · ');
    },
  };
}

/**
 * Akt qatorlari: kompyuterda — jadval (planshetda «Mahsulot · partiya» bitta ustun), telefonda — kartalar.
 * `progress` berilsa — «Skan» ustuni (vakil keldi rejimi).
 */
export function ActLines({ lines, caption, progress, phone, compact = false }: { lines: readonly WholesalerLine[]; caption: string; progress?: readonly number[]; phone: boolean; compact?: boolean }) {
  const { t } = useTranslation();
  const reason = useLineReason();
  const scanCell = (index: number, line: WholesalerLine) => {
    const done = progress?.[index] ?? 0;
    const full = done >= line.quantity;
    return <span className={styles.scan} data-full={full || undefined}>{full ? <CircleCheck aria-hidden /> : null}{t('owh.scan.progress', { scanned: done, total: line.quantity })}</span>;
  };
  if (phone) {
    return (
      <ul className={styles.lineCards} aria-label={caption}>
        {lines.map((line, index) => (
          <li key={`${line.id}-${index}`}>
            <div className={styles.lineTop}>
              <span>{line.productName}</span>
              <span>{progress ? scanCell(index, line) : t('owh.pieces', { count: line.quantity })}</span>
            </div>
            <span className={styles.lineMeta}>{[line.lot, line.barcode].filter(Boolean).join(' · ')}</span>
            <span className={styles.lineReason}>{reason.title(line)}</span>
            <span className={styles.lineMeta}>{reason.basis(line)}</span>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div className={shared.scroll}>
      <table className={`${shared.table} ${styles.table}`} data-compact={compact || undefined}>
        <caption className={shared.visuallyHidden}>{caption}</caption>
        <thead>
          <tr>
            <th scope="col"><span className={styles.wideOnly}>{t('owh.col.product')}</span><span className={styles.narrowOnly}>{t('owh.col.productLot')}</span></th>
            <th scope="col" data-wide>{t('owh.col.lot')}</th>
            <th scope="col">{t(compact ? 'owh.col.reasonShort' : 'owh.col.reason')}</th>
            <th scope="col" className={shared.num}>{t('owh.col.quantity')}</th>
            {progress ? <th scope="col" className={shared.num}>{t('owh.col.scan')}</th> : null}
          </tr>
        </thead>
        <tbody>
          {lines.map((line, index) => (
            <tr key={`${line.id}-${index}`}>
              <td>
                <span className={shared.stack}>
                  <span>{line.productName}</span>
                  <span><span className={styles.narrowOnly}>{line.lot ? `${line.lot} · ` : ''}</span>{line.barcode ?? '—'}</span>
                </span>
              </td>
              <td data-wide>{line.lot ?? '—'}</td>
              <td className={styles.reasonCell}>
                <span className={shared.stack}>
                  <span>{reason.title(line)}</span>
                  <span>{reason.basis(line, !compact)}</span>
                </span>
              </td>
              <td className={shared.num}>{t('owh.pieces', { count: line.quantity })}</td>
              {progress ? <td className={shared.num}>{scanCell(index, line)}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
