import { Camera, CircleCheck, CircleX, Clock, ImageIcon, PackageSearch } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import type { ReturnGrade } from '../../../features/returns/lib/returnRules';
import type { ReturnParcel } from '../../../features/returns/model/returnTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { tashkentClock, tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import shared from '../../WarehousePickingPage/WarehousePickingPage.module.css';
import styles from '../WarehouseReturnsPage.module.css';
import { PHOTO_MAX } from './GradeDialogs';
import { useReasonText } from './useReasonText';

interface SortCardProps {
  parcel: ReturnParcel;
  scannedAt: string | null;
  scannedBy: string;
  grade: ReturnGrade | null;
  note: string;
  photoCount: number;
  onGrade: (grade: ReturnGrade) => void;
  onNote: (note: string) => void;
  onPhotos: () => void;
  saveButton: ReactNode;
}

const clock = (iso: string) => tashkentClock(Date.parse(iso));

/**
 * Joriy posilka (ombor-qaytganlar, 1024): chapda — posilka faktlari, o'ngda — baho («Sotuvga yaroqli» / «Brak»), brak
 * izohi va rasm (faqat brakda). Saqlamasdan keyingi posilka skanerlansa — bu posilka «Saralanmagan» bo'lib qoladi.
 */
export function SortCard({ parcel, scannedAt, scannedBy, grade, note, photoCount, onGrade, onNote, onPhotos, saveButton }: SortCardProps) {
  const { t } = useTranslation();
  const reason = useReasonText();
  const noteId = useId();
  const headId = useId();
  const [line] = parcel.items;
  const quantity = parcel.items.reduce((sum, item) => sum + item.quantity, 0);
  const productName = parcel.items.map((item) => item.productName).join(', ');
  const wholesaler = line?.wholesalerName ?? null;
  const customer = parcel.reason === 'CUSTOMER_RETURN';
  const meta = [t('rtn.sort.pieces', { count: quantity }), wholesaler, line?.barcode].filter(Boolean).join(' · ');
  const stock = line?.onHand !== null && line?.onHand !== undefined ? t('rtn.sort.stockChange', { from: line.onHand, to: line.onHand + quantity }) : t('rtn.sort.stockBack');

  const tile = (value: ReturnGrade, icon: ReactNode, title: string, lines: string[]) => (
    <label className={styles.tile} data-kind={value === 'SELLABLE' ? 'sellable' : 'defective'} data-checked={grade === value ? '' : undefined}>
      {icon}
      <span className={styles.tileText}>
        <span>{title}</span>
        {lines.map((text) => <span key={text}>{text}</span>)}
      </span>
      <input type="radio" className={styles.radio} name={`grade-${parcel.orderId}`} checked={grade === value} onChange={() => onGrade(value)} aria-label={title} />
    </label>
  );

  return (
    <section className={`${shared.card} ${styles.sortCard}`} aria-labelledby={headId} data-testid="returns-sort-card">
      <div className={styles.sortBody}>
        <div className={styles.sortInfo}>
          <div className={styles.sortHead}>
            <div className={styles.photo} role="img" aria-label={t('rtn.sort.photo')}>
              <ImageIcon aria-hidden />
              <span>{t('rtn.sort.photo')}</span>
            </div>
            <div className={styles.sortTitle}>
              <div className={shared.chips}>
                <span className={shared.cell}>{leadNumber(parcel.orderId)}</span>
                <Badge tone="warning" icon={Clock}>{t('rtn.grade.unsorted')}</Badge>
                {customer ? <Badge tone="info" icon={PackageSearch}>{t('rtn.sort.customerChip')}</Badge> : null}
              </div>
              <h2 id={headId}>{productName}</h2>
              <p>{meta}</p>
            </div>
          </div>
          <dl className={styles.sortFacts}>
            <div><dt>{t('rtn.sort.reason')}</dt><dd>{reason(parcel, ' — ')}</dd></div>
            {customer && parcel.deliveredAt ? <div><dt>{t('rtn.sort.delivered')}</dt><dd>{tashkentDay(parcel.deliveredAt)}</dd></div> : null}
            {customer && parcel.reasonAt ? <div><dt>{t('rtn.sort.request')}</dt><dd>{t('rtn.sort.requestValue', { at: tashkentDateTime(parcel.reasonAt) })}</dd></div> : null}
            <div>
              <dt>{t('rtn.sort.status')}</dt>
              <dd><StatusBadge family="order" code={customer ? 'RETURN_REQUESTED' : 'RETURNING'} /><p>{t('rtn.sort.statusAfter')}</p></dd>
            </div>
            {parcel.arrivedAt ? (
              <div><dt>{t('rtn.sort.returned')}</dt><dd>{[tashkentDateTime(parcel.arrivedAt), parcel.receiptId].filter(Boolean).join(' · ')}</dd></div>
            ) : null}
            {line?.lot ? <div><dt>{t('rtn.sort.lot')}</dt><dd>{[line.lot, line.lotNote].filter(Boolean).join(' · ')}</dd></div> : null}
            {scannedAt ? <div><dt>{t('rtn.sort.scanned')}</dt><dd>{[clock(scannedAt), scannedBy].filter(Boolean).join(' · ')}</dd></div> : null}
          </dl>
          <p className={styles.sortNote}>{t('rtn.sort.leaveHint')}</p>
        </div>
        <div className={styles.sortForm}>
          <fieldset className={styles.grades}>
            <legend>{t('rtn.sort.grade')}</legend>
            {tile('SELLABLE', <CircleCheck aria-hidden />, t('rtn.grade.sellable'), [stock, line?.cell ? t('rtn.sort.cell', { cell: line.cell }) : ''].filter(Boolean))}
            {tile('DEFECTIVE', <CircleX aria-hidden />, t('rtn.grade.defective'), [t('rtn.sort.noStock'), wholesaler ? t('rtn.sort.actFor', { wholesaler }) : t('rtn.sort.act')])}
          </fieldset>
          {customer ? (
            <div className={styles.check} role="note">
              <PackageSearch aria-hidden />
              <p><strong>{t('rtn.sort.checkTitle')}</strong>{t('rtn.sort.checkText')} <span className={styles.placeholder}>{t('rtn.sort.checkTbd')}</span></p>
            </div>
          ) : null}
          {grade === 'DEFECTIVE' ? (
            <>
              <div>
                <div className={styles.noteHead}>
                  <label htmlFor={noteId}>{t('rtn.sort.note')}</label>
                  <span>{t('rtn.sort.noteHint')}</span>
                </div>
                <textarea id={noteId} className={styles.textarea} value={note} maxLength={1000} placeholder={t('rtn.sort.notePlaceholder')} onChange={(event) => onNote(event.target.value)} />
              </div>
              <div className={styles.photoRow}>
                <button type="button" className={shared.secondary} onClick={onPhotos}><Camera aria-hidden />{t('rtn.sort.photoTake')}</button>
                <span>{t('rtn.sort.photoCount', { count: photoCount, max: PHOTO_MAX })}</span>
              </div>
            </>
          ) : null}
          {saveButton}
        </div>
      </div>
    </section>
  );
}
