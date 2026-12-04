import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import styles from '../WholesalerShipmentFormPage.module.css';

const STEPS = [1, 2, 3, 4] as const;

/** «Ariza yo'li · to'rt qadam»: E'lon qilindi → Yo'lda → Qabul qilindi yoki Farq bor → Brak sizga qaytadi. */
export function PathCard() {
  const { t } = useTranslation();
  return (
    <section className={styles.card} aria-labelledby="ship-new-path">
      <div className={styles.head}>
        <h2 id="ship-new-path">{t('wc.shipNew.path.title')}</h2>
        <span>{t('wc.shipNew.path.sub')}</span>
      </div>
      <ol className={styles.steps}>
        {STEPS.map((step) => (
          <li key={step}>
            {step < STEPS.length ? <span className={styles.stepLine} aria-hidden /> : null}
            <span className={styles.stepNumber} aria-hidden>{step}</span>
            <span className={styles.stepText}>
              <span>{t(`wc.shipNew.path.${step}`)}</span>
              <span>{t(`wc.shipNew.path.${step}Text`)}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export interface ApprovedItem {
  id: string;
  name: string;
  barcode: string | null;
  available: number;
}

/** «Tasdiqlangan mahsulotlar · 4 ta · 14:37 holatiga»: postavka beriladigan mahsulotlar va sotuvdagi qoldig'i. */
export function ApprovedCard({ items, reviewNames, time }: { items: readonly ApprovedItem[]; reviewNames: readonly string[]; time: string }) {
  const { t } = useTranslation();
  return (
    <section className={styles.card} aria-labelledby="ship-new-approved" data-testid="ship-new-approved">
      <div className={styles.head}>
        <h2 id="ship-new-approved">{t('wc.shipNew.approved.title')}</h2>
        <span>{t('wc.shipNew.approved.sub', { count: items.length, time })}</span>
      </div>
      {items.length ? (
        <ul className={styles.approved}>
          {items.map((item) => (
            <li key={item.id}>
              <span>
                <span className={styles.approvedName}>{item.name}</span>
                {item.barcode ? <span className={styles.approvedSub}>{item.barcode}</span> : null}
              </span>
              <span>
                <span className={styles.approvedQty}>{t('wc.shipNew.approved.units', { count: item.available })}</span>
                <span className={styles.approvedSub}>{t('wc.shipNew.approved.onSale')}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : <p className={styles.cardNote}>{t('wc.shipNew.approved.none')}</p>}
      {reviewNames.length ? <p className={styles.cardNote}>{t('wc.shipNew.approved.review', { names: reviewNames.join(', ') })}</p> : null}
      <div>
        <Link className={cabinet.link} to="/wholesaler/products">{t('wc.shipNew.approved.link')}<ChevronRight aria-hidden /></Link>
      </div>
    </section>
  );
}
