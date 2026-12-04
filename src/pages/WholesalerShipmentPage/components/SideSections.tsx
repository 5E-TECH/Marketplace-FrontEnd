import { ChevronRight, CircleCheck, Clock4, PenLine } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { DefectReturnStatus, ShipmentCardView } from '../../../features/wholesalerCabinet/api/shipmentCardApi';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Badge, type BadgeTone } from '../../../shared/ui/Badge/Badge';
import { isoDay, weekdayOf } from '../model/shipmentCard';
import styles from '../WholesalerShipmentPage.module.css';
import { SectionHead } from './ActSection';

const RETURN_BADGE: Record<DefectReturnStatus, { tone: BadgeTone; icon: typeof Clock4 }> = {
  AWAITING_SIGNATURE: { tone: 'warning', icon: Clock4 },
  SIGNED: { tone: 'info', icon: PenLine },
  HANDED_OVER: { tone: 'success', icon: CircleCheck },
};

/**
 * «Brak sizga qaytariladi» (taklif): brak soni, topshirish akti (OT-…), joy va muddat — TZ da yo'q (EQ-07, 31-qaror).
 * Akt ma'lumoti kelmasa — faqat brak soni va qoida.
 */
export function DefectReturnSection({ shipment }: { shipment: ShipmentCardView }) {
  const { t } = useTranslation();
  const back = shipment.defectReturn;
  const others = back?.otherItems ?? [];
  const otherCount = others.reduce((sum, item) => sum + item.quantity, 0);
  const badge = back ? RETURN_BADGE[back.status] : null;
  return (
    <section className={cabinet.card} data-testid="shipment-defect-return">
      <SectionHead
        title={t('wc.shipCard.defect.title')}
        badge={back && badge ? <Badge tone={badge.tone} icon={badge.icon}>{t(`wc.shipCard.defect.status.${back.status}`)}</Badge> : null}
      />
      <dl className={styles.facts}>
        <div><dt>{t('wc.shipCard.defect.qty')}</dt><dd>{t('wc.shipCard.defect.qtyValue', { count: shipment.defect, number: shipment.number })}</dd></div>
        <div>
          <dt>{t('wc.shipCard.defect.act')}</dt>
          <dd>{back ? (back.actAt ? t('wc.shipCard.defect.actValue', { number: back.actNumber, time: tashkentDateTime(back.actAt) }) : back.actNumber) : <span className={cabinet.muted}>{t('wc.shipCard.defect.actPending')}</span>}</dd>
        </div>
        <div><dt>{t('wc.shipCard.defect.place')}</dt><dd><span className={cabinet.muted}>{t('wc.shipCard.defect.placeTbd')}</span></dd></div>
        <div><dt>{t('wc.shipCard.defect.deadline')}</dt><dd><span className={cabinet.muted}>{t('wc.shipCard.defect.deadlineTbd')}</span></dd></div>
      </dl>
      <p className={styles.sunken}>
        {back && otherCount > 0
          ? `${t('wc.shipCard.defect.others', { number: back.actNumber, count: otherCount, names: others.map((item) => item.productName).join(', '), total: back.totalQuantity || shipment.defect + otherCount })} `
          : null}
        {t('wc.shipCard.defect.pickup')}
      </p>
      <p className={styles.note}>{t('wc.shipCard.defect.noMoney')}</p>
      <div>
        <Link className={cabinet.link} to="/wholesaler/returns">{t('wc.shipCard.defect.link')}<ChevronRight aria-hidden /></Link>
      </div>
    </section>
  );
}

/** «Ariza»: kelish sanasi (qabulgacha — hafta kuni bilan), kim kiritgan, yuborilgan vaqt, izoh, ombor manzili (EQ-07). */
export function RequestSection({ shipment, awaiting }: { shipment: ShipmentCardView; awaiting: boolean }) {
  const { t } = useTranslation();
  const date = isoDay(shipment.expectedAt);
  const author = shipment.declaredBy;
  const name = author.name ? shortPersonName(author.name) : '—';
  const by = author.role === 'WHOLESALER' ? t('wc.shipCard.req.byYou')
    : t(author.role === 'WAREHOUSE' ? 'wc.shipCard.req.byWarehouse' : 'wc.shipCard.req.byAdmin', { name });
  const weekday = `wc.shipCard.weekday.${weekdayOf(shipment.expectedAt)}` as `wc.shipCard.weekday.${0 | 1 | 2 | 3 | 4 | 5 | 6}`;
  return (
    <section className={cabinet.card} data-testid="shipment-request">
      <SectionHead title={t('wc.shipCard.req.title')} sub={t('wc.shipCard.req.sub')} />
      <dl className={styles.facts}>
        <div><dt>{t('wc.shipCard.req.expected')}</dt><dd>{awaiting ? t('wc.shipCard.req.expectedDay', { date, weekday: t(weekday) }) : date}</dd></div>
        <div><dt>{t('wc.shipCard.req.by')}</dt><dd>{by}</dd></div>
        <div><dt>{t('wc.shipCard.req.sent')}</dt><dd>{tashkentDateTime(shipment.createdAt)}</dd></div>
        <div><dt>{t('wc.shipCard.req.note')}</dt><dd>{shipment.note ?? '—'}</dd></div>
        <div><dt>{t('wc.shipCard.req.where')}</dt><dd><span className={cabinet.muted}>{t('wc.shipCard.req.whereTbd')}</span></dd></div>
      </dl>
    </section>
  );
}
