import { CircleCheck } from 'lucide-react';
import { clock, dayLabel, sum } from '../../features/operator/lib/leadFormat';
import { isMultiItem, orderLines } from '../../features/operator/lib/orderLines';
import { shipDay } from '../../features/operator/lib/orderRules';
import type { TranslationKey } from '../../shared/i18n/translations';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { formatMoney } from '../../shared/ui/MoneyText/formatMoney';
import { StatusBadge } from '../../shared/ui/StatusBadge/StatusBadge';
import type { OrderDone } from './ActiveLead';
import styles from './OrderForm.module.css';
import { leadNumber } from '../../shared/lib/leadNumber';

/**
 * «Buyurtma yaratildi» (operator-buyurtma-formasi 20-kadr): «Natija va buyurtma» paneli o'rnida — buyurtma, tovar,
 * summa, manzil, ombor, jo'natish kuni va mijozga SMS. Qiymatlar tasdiq paytidagi server javobidan.
 * FE-29 (yangi holat, 20-kadr uslubida): ko'p tovarli buyurtma — «Tovar» va «Ombor»da har qator alohida, bitta summa.
 * FE-108: bog'langan arizalar «Takror» bilan yopilgan bo'lsa — «Takror» qatori.
 */
export function OrderDoneCard({ done }: { done: OrderDone }) {
  const { t } = useTranslation();
  const { card, price, quantity, result, at } = done;
  const address = card.address;
  const ship = shipDay(at);
  const left = result.stockAvailable ?? (done.available != null ? done.available - quantity : null);
  const fee = price ? (price.deliveryFee === 0 ? t('opo.free') : formatMoney(price.deliveryFee)) : null;
  const lines = isMultiItem(card) ? orderLines(card, quantity) : null;
  const goods = (name: string, qty: number, upsell: boolean) => {
    const line = t('opo.doneGoodsValue', { name, qty });
    return upsell ? t('opm.doneUpsell', { line }) : line;
  };

  return (
    <div className={styles.done} data-testid="order-done">
      <div className={styles.doneHead}>
        <span className={styles.doneIcon} aria-hidden><CircleCheck /></span>
        <div>
          <h2 className={styles.title}>{t('opo.doneTitle')}</h2>
          <p className={styles.note}>{t('opo.doneSub', { time: clock(at) })}</p>
        </div>
      </div>
      <dl className={styles.doneList}>
        <dt>{t('opo.doneOrder')}</dt>
        <dd><span className={styles.doneOrder}><strong>{leadNumber(card.id)}</strong><StatusBadge family="lead" code={result.status} /></span></dd>
        {/* FE-108 (BE-141 taklifi): server «Takror» bilan yopgan bog'langan arizalar — haq yozilmaydi. */}
        {result.closedAsDuplicate?.length ? (
          <>
            <dt>{t('obl.doneDuplicates')}</dt>
            <dd data-testid="order-done-duplicates">{t('obl.doneDuplicatesValue', { leads: result.closedAsDuplicate.map((id) => leadNumber(id)).join(', ') })}</dd>
          </>
        ) : null}
        <dt>{t('opo.doneGoods')}</dt>
        {lines ? (
          <dd data-testid="order-done-goods">{lines.map((line) => <span key={line.key} className={styles.doneLine}>{goods(line.name, line.quantity, line.upsell)}</span>)}</dd>
        ) : (
          <dd>{t('opo.doneGoodsValue', { name: card.product.name, qty: quantity })}</dd>
        )}
        {price ? (
          <>
            <dt>{t('opo.doneSum')}</dt>
            <dd><span className={styles.num}>{`${formatMoney(price.subtotal)} + ${fee} = ${sum(price.totalAmount, t)}`}</span></dd>
          </>
        ) : null}
        {address ? (
          <>
            <dt>{t('opo.doneAddress')}</dt>
            <dd>{`${address.regionName}, ${address.districtName}, ${address.addressLine} · ${t(`opw.whereDeliver.${address.whereDeliver}` as TranslationKey)}`}</dd>
          </>
        ) : null}
        <dt>{t('opo.doneStock')}</dt>
        {lines ? (
          <dd>
            {lines.map((line) => (
              <span key={line.key} className={styles.doneLine}>
                {line.first && left !== null ? t('opo.doneStockValue', { name: line.name, count: left }) : t('opo.doneStockReserved', { name: line.name })}
              </span>
            ))}
          </dd>
        ) : (
          <dd>{left !== null ? t('opo.doneStockValue', { name: card.product.name, count: left }) : t('opo.doneStockReserved', { name: card.product.name })}</dd>
        )}
        <dt>{t('opo.doneShip')}</dt>
        <dd>{t(ship.today ? 'opo.today' : 'opo.tomorrow', { date: dayLabel(`${ship.date}T12:00:00+05:00`) })}</dd>
        <dt>{t('opo.doneCustomer')}</dt>
        <dd>{t('opo.doneSms')}</dd>
      </dl>
      <p className={styles.note}>{t('opo.doneCancel')}</p>
    </div>
  );
}
