import { amountDiff, goodsAmount } from '../../../features/financeReceipts/lib/receiptRules';
import type { FiscalReceipt } from '../../../features/financeReceipts/model/receiptTypes';
import type { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDay } from '../../../shared/lib/tashkentTime';
import { formatMoneyNbsp } from '../../../shared/ui/MoneyText/formatMoney';

export type Translate = ReturnType<typeof useTranslation>['t'];

const MINUS = '\u2212';
export const money = (value: number) => (value < 0 ? `${MINUS}${formatMoneyNbsp(Math.abs(value))}` : formatMoneyNbsp(value));

/** «CH-0188» yoki chek yo'q bo'lsa «Chek yo‘q». */
export const receiptName = (item: FiscalReceipt, t: Translate) => item.number ?? t('fck.number.none');

/** Chek ostidagi qator: «14:08 · Elchi kuryeri». */
export function receiptSub(item: FiscalReceipt, t: Translate, withDay = false): string {
  const time = item.issuedAt ?? item.deliveredAt;
  const when = withDay ? `${tashkentDay(time)}, ${tashkentClock(Date.parse(time))}` : tashkentClock(Date.parse(time));
  return item.issuer ? `${when} · ${t(`fck.issuer.${item.issuer}`)}` : when;
}

/** «Simsiz quloqchinlar · markazgacha» (+1 tovar). */
export function orderSub(item: FiscalReceipt, t: Translate): string {
  const first = item.items[0]?.name ?? '';
  const more = item.items.length > 1 ? ` ${t('fck.order.more', { count: item.items.length - 1 })}` : '';
  return item.deliveryType ? `${first}${more} · ${t(`fck.delivery.${item.deliveryType}`)}` : `${first}${more}`;
}

/** Summa ostidagi qator: «262 000 + 30 000» (tovar + yetkazish) yoki «chekda». */
export function amountSub(item: FiscalReceipt, t: Translate): string {
  if (item.status === 'AMOUNT_MISMATCH') return t('fck.amount.onReceipt');
  return `${money(goodsAmount(item))} + ${money(item.deliveryAmount)}`;
}

/** Ro'yxatda ko'rinadigan summa: chekdagi (bo'lsa), aks holda buyurtma summasi. */
export const shownAmount = (item: FiscalReceipt) => item.receiptAmount ?? item.orderAmount;

/** Ma'lumot yetishmasa — qaysi tovar va nima (backend `fiscalProblem` kodi bo'yicha). */
export function problemText(item: FiscalReceipt, t: Translate): string {
  if (!item.problem) return '';
  const product = item.items.find((line) => line.productId === item.problem?.productId)?.name ?? '';
  return t(`fck.problem.${item.problem.code}`, { product });
}

/** Holat ostidagi izoh. */
export function statusNote(item: FiscalReceipt, t: Translate): string {
  switch (item.status) {
    case 'PENDING':
      return t('fck.note.PENDING');
    case 'ERROR':
      return item.errorMessage ?? t('fck.note.ERROR');
    case 'AMOUNT_MISMATCH':
      return t('fck.note.AMOUNT_MISMATCH', { order: money(item.orderAmount), diff: money(amountDiff(item) ?? 0) });
    case 'NO_RECEIPT':
      return problemText(item, t);
    default:
      return '';
  }
}

/** Chop etish uchun chek matni (Chop etish — oddiy matn, printPlainText). */
export function receiptPlainText(item: FiscalReceipt, t: Translate): string {
  const width = 40;
  const row = (left: string, right: string) => {
    const gap = Math.max(1, width - left.length - right.length);
    return `${left}${' '.repeat(gap)}${right}`;
  };
  const plain = (value: number) => money(value).replace(/\u00a0/g, ' ').replace(MINUS, '-');
  const lines = [
    t('fck.print.title', { number: receiptName(item, t) }),
    item.issuedAt ? `${tashkentDay(item.issuedAt)}, ${tashkentClock(Date.parse(item.issuedAt))}` : '',
    '-'.repeat(width),
    ...item.items.map((line) => row(`${line.name}${line.quantity > 1 ? ` x${line.quantity}` : ''}`, plain(line.price * line.quantity))),
    row(t('fck.view.delivery', { type: item.deliveryType ? t(`fck.delivery.${item.deliveryType}`) : '' }), plain(item.deliveryAmount)),
    '-'.repeat(width),
    row(t('fck.view.total'), plain(item.receiptAmount ?? item.orderAmount)),
    row(t('fck.view.payment'), item.paymentMethod ? t(`fck.payment.${item.paymentMethod}`) : '—'),
    row(t('fck.view.wholesaler'), item.wholesalerName ?? '—'),
    row(t('fck.view.wholesalerTin'), item.wholesalerTin ?? '—'),
    row(t('fck.view.fiscalSign'), item.fiscalSign ?? '—'),
    row(t('fck.view.order'), item.orderNumber),
  ];
  return lines.filter((line) => line !== '').join('\n');
}
