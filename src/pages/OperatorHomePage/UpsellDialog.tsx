import { useQueryClient } from '@tanstack/react-query';
import { CircleX, MessageSquareText, Minus, PackagePlus, Plus, RefreshCw, Scale, TriangleAlert } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';
import { isMissingEndpoint, operatorKeys, useAddLeadItemMutation, useDeclineUpsellMutation, useLeadItemQuoteQuery } from '../../features/operator/api/operatorQueries';
import { clock, sum } from '../../features/operator/lib/leadFormat';
import { BASE_WEIGHT_GRAMS, linesKey, parcelKg, type OrderLine } from '../../features/operator/lib/orderLines';
import { kgLabel } from '../../features/operator/lib/orderRules';
import type { LeadCard, LeadPrice, LeadUpsell, LeadUpsellOffer, WhereDeliver } from '../../features/operator/model/operatorTypes';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { rich } from '../../shared/i18n/richText';
import type { TranslationKey } from '../../shared/i18n/translations';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { Dialog, DialogCancel, DialogPrimary } from '../../shared/ui/Dialog/Dialog';
import { formatMoney } from '../../shared/ui/MoneyText/formatMoney';
import form from './OrderForm.module.css';
import styles from './UpsellDialog.module.css';

const MAX_QUANTITY = 1000;

interface UpsellDialogProps {
  card: LeadCard;
  pair: LeadUpsellOffer;
  window: LeadUpsell['window'] | undefined;
  /** Formadagi joriy qatorlar (birinchisi — qoralama soni bilan). */
  lines: readonly OrderLine[];
  draftQuantity: number;
  whereDeliver: WhereDeliver;
  /** Hozir panelda ko'rsatilgan summa — og'irlik oshsa «30 000 → 34 000». */
  current: LeadPrice | null;
  now: number;
  onClose: () => void;
}

/**
 * «Qo'shimcha taklif» oynasi (OPR-4, BE-45; operator-upsell, .holatlar 7–10): skript qatori, juftlik kartasi (miqdor,
 * qoldiq, og'irlik), «Buyurtma qayta hisoblanadi» — posilka summasi serverdan (taklif fe-29 §1; yo'q bo'lsa jami
 * qo'shilgach pastdagi panelda). «Buyurtmaga qo'shish» — narxni server oladi; «Mijoz olmadi» — lid tarixiga yoziladi.
 */
export function UpsellDialog({ card, pair, window, lines, draftQuantity, whereDeliver, current, now, onClose }: UpsellDialogProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [quantity, setQuantity] = useState(1);
  const add = useAddLeadItemMutation(card.id);
  const decline = useDeclineUpsellMutation(card.id);
  const reason = pair.unavailableReason && pair.unavailableReason !== 'IN_LEAD' ? pair.unavailableReason : pair.stock === 0 ? 'OUT_OF_STOCK' : null;
  const preview = useLeadItemQuoteQuery(card.id, { productId: pair.productId, quantity, leadQuantity: draftQuantity, whereDeliver }, linesKey(card), reason === null);
  const missing = preview.isError && isMissingEndpoint(preview.error);
  const failed = (preview.isError && !missing) || (preview.isSuccess && !preview.isPlaceholderData && preview.data === null);
  const pending = !missing && !failed && (preview.isPending || preview.isFetching || preview.isPlaceholderData);
  const price = missing || failed ? null : preview.data ?? null;
  const saving = add.isPending || decline.isPending;
  const actionError = add.error ?? decline.error;
  const stock = pair.stock;
  const limit = stock !== null && stock > 0 ? Math.min(stock, MAX_QUANTITY) : MAX_QUANTITY;
  const overStock = stock !== null && stock > 0 && quantity > stock;
  const where = t(`opw.whereDeliver.${whereDeliver}` as TranslationKey);
  const newLine: OrderLine = { key: 'new', itemId: null, productId: pair.productId, name: pair.name, unitPrice: pair.price ?? 0, quantity, first: false, upsell: true, weightGrams: pair.weightGrams, available: stock };
  const weight = parcelKg([...lines, newLine], price?.weightGrams, t);
  const heavy = weight !== null && weight.grams > BASE_WEIGHT_GRAMS;
  const from = current?.whereDeliver === whereDeliver ? current.deliveryFee : null;

  const onAdd = () => {
    if (saving || reason || overStock) return;
    add.mutate({ productId: pair.productId, quantity }, {
      onSuccess: onClose,
      // Qoldiq yoki oyna o'zgargan bo'lishi mumkin — juftlik qayta so'raladi (qoldiq tugasa 7-kadr).
      onError: () => void queryClient.invalidateQueries({ queryKey: operatorKeys.upsell(card.id) }),
    });
  };
  const onDecline = () => {
    if (saving) return;
    decline.mutate(undefined, { onSuccess: onClose });
  };
  const primary = () => {
    if (reason) onClose();
    else if (failed) void preview.refetch();
    else if (!pending) onAdd();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      primary();
    }
  };

  const description = window
    ? t('opm.dialogSubWindow', { main: card.product.name, from: window.from, to: window.to, now: clock(now) })
    : t('opm.dialogSub', { main: card.product.name });
  const unit = (line: Pick<OrderLine, 'unitPrice' | 'quantity'>) => (line.quantity > 1 ? t('opo.unitTimes', { price: sum(line.unitPrice, t), qty: line.quantity }) : sum(line.unitPrice, t));
  const amount = (value: number | undefined) => (value === undefined ? (pending ? '…' : '—') : value === 0 ? t('opo.free') : sum(value, t));

  let footer;
  if (reason) {
    footer = <DialogCancel onClick={onClose}>{t('opm.close')}</DialogCancel>;
  } else {
    footer = (
      <>
        <DialogCancel onClick={onDecline} disabled={saving}>{t('opm.decline')}</DialogCancel>
        {failed ? (
          <DialogPrimary onClick={() => void preview.refetch()} icon={<RefreshCw size={18} aria-hidden />} shortcut={false}>{t('opm.retry')}</DialogPrimary>
        ) : (
          <DialogPrimary onClick={onAdd} disabled={overStock} saving={saving || pending} savingLabel={saving ? t('opm.adding') : t('opm.quoting')}>{t('opm.add')}</DialogPrimary>
        )}
      </>
    );
  }

  return (
    <Dialog open title={t('opm.upsellTitle')} description={description} icon={<PackagePlus aria-hidden />} width={560} locked={saving} onClose={onClose} footer={footer} testId="upsell-dialog">
      <div className={styles.body} onKeyDown={onKeyDown}>
        {reason ? null : (
          <div className={styles.script}>
            <MessageSquareText aria-hidden />
            <p>{rich(t('opm.script'), { name: pair.name, price: <strong>{pair.price === null ? '—' : sum(pair.price, t)}</strong> })}</p>
          </div>
        )}

        {failed ? (
          <div className={styles.alert} role="alert" data-testid="upsell-price-failed">
            <CircleX aria-hidden />
            <div><p className={styles.alertTitle}>{t('opm.priceFailedTitle')}</p><p>{t('opm.priceFailedText')}</p></div>
          </div>
        ) : null}
        {/* Juftlik endi taklif qilinmaydi (qoldiq tugadi) — sababi pastda, qo'shish xatosi takrorlanmaydi. */}
        {actionError && !reason ? (
          <div className={styles.alert} role="alert" data-testid="upsell-error">
            <CircleX aria-hidden />
            <div><p className={styles.alertTitle}>{t('opm.addFailedTitle')}</p><p>{getApiErrorMessage(actionError)}</p></div>
          </div>
        ) : null}

        <div className={styles.product} data-blocked={reason ? '' : undefined}>
          <span className={styles.photo}>{pair.image ? <img src={pair.image} alt="" /> : t('opm.photo')}</span>
          <div className={styles.productMain}>
            <div className={styles.productHead}>
              <span className={styles.productName}>
                <span>{pair.name}</span>
                <span>{pair.category ? t('opm.kindWith', { category: pair.category }) : t('opm.kind')}</span>
              </span>
              <span className={styles.productPrice}>{pair.price === null ? '—' : sum(pair.price, t)}</span>
            </div>
            <div className={form.itemGrid}>
              <div>
                <label className={form.label} htmlFor="upsell-qty">{t('opw.quantity')}</label>
                <div className={`${form.stepper} ${styles.qty}`}>
                  <button type="button" aria-label={`${t('opw.decrease')}: ${pair.name}`} disabled={Boolean(reason) || saving || quantity <= 1} onClick={() => setQuantity((value) => Math.max(1, value - 1))}><Minus aria-hidden /></button>
                  <input
                    id="upsell-qty"
                    type="text"
                    inputMode="numeric"
                    value={quantity}
                    disabled={Boolean(reason) || saving}
                    aria-invalid={overStock || undefined}
                    onChange={(event) => {
                      const value = Number(event.target.value.replace(/\D/g, ''));
                      if (value >= 1) setQuantity(Math.min(value, MAX_QUANTITY));
                    }}
                  />
                  <button type="button" aria-label={`${t('opw.increase')}: ${pair.name}`} disabled={Boolean(reason) || saving || quantity >= limit} onClick={() => setQuantity((value) => Math.min(limit, value + 1))}><Plus aria-hidden /></button>
                </div>
              </div>
              <span className={form.fact} data-tone={stock === 0 || overStock ? 'danger' : undefined}>
                <span>{t('opo.available')}</span>
                <span data-testid="upsell-stock">{stock ?? '—'}</span>
              </span>
              <span className={form.fact}>
                <span>{t('opo.weight')}</span>
                <span>{pair.weightGrams === null ? '—' : kgLabel(pair.weightGrams * quantity)}</span>
              </span>
            </div>
            {overStock ? <p className={form.error} role="alert"><CircleX aria-hidden /><span>{t('opo.stockError', { count: stock })}</span></p> : null}
          </div>
        </div>

        {reason ? (
          <div className={styles.alert} role="alert" data-testid="upsell-unavailable">
            <CircleX aria-hidden />
            <div>
              <p className={styles.alertTitle}>{t(reason === 'OUT_OF_STOCK' ? 'opm.outTitle' : `opm.reason.${reason}` as TranslationKey)}</p>
              {reason === 'OUT_OF_STOCK' ? <p>{t('opm.outText')}</p> : null}
            </div>
          </div>
        ) : (
          <div className={styles.recalc}>
            <span className={styles.recalcTitle}>{t('opm.recalc')}</span>
            <dl className={styles.rows} aria-busy={pending || undefined} data-testid="upsell-recalc">
              {lines.map((line) => (
                <div key={line.key} className={styles.row}><dt>{`${line.name} × ${line.quantity}`}</dt><dd>{unit(line)}</dd></div>
              ))}
              <div className={styles.row}><dt>{`${pair.name} × ${quantity}`}</dt><dd>{pair.price === null ? '—' : unit({ unitPrice: pair.price, quantity })}</dd></div>
              <div className={styles.row}>
                <dt>{t(heavy ? 'opm.deliveryWeight' : 'opm.deliveryParcel', { where })}</dt>
                <dd data-testid="upsell-delivery">{amount(price?.deliveryFee)}</dd>
              </div>
              <div className={styles.total}><dt>{t('opm.total')}</dt><dd data-testid="upsell-total">{amount(price?.totalAmount)}</dd></div>
            </dl>
            {missing ? (
              <div className={form.box} data-tone="info" data-testid="upsell-preview-missing"><Scale aria-hidden /><span>{t('opm.previewMissing')}</span></div>
            ) : weight ? (
              heavy && price && from !== null && from !== price.deliveryFee ? (
                <div className={form.box} data-tone="warning" data-testid="upsell-weight"><TriangleAlert aria-hidden /><span>{rich(t('opm.dialogHeavy'), { kg: <strong>{weight.text}</strong>, base: kgLabel(BASE_WEIGHT_GRAMS), from: formatMoney(from), fee: <strong>{sum(price.deliveryFee, t)}</strong> })}</span></div>
              ) : heavy && price ? (
                <div className={form.box} data-tone="info" data-testid="upsell-weight"><Scale aria-hidden /><span>{rich(t('opm.dialogHeavySame'), { kg: <strong>{weight.text}</strong>, base: kgLabel(BASE_WEIGHT_GRAMS), fee: <strong>{price.deliveryFee === 0 ? t('opo.free') : sum(price.deliveryFee, t)}</strong> })}</span></div>
              ) : (
                <div className={form.box} data-testid="upsell-weight"><Scale aria-hidden /><span>{rich(t('opm.dialogLight'), { kg: <strong>{weight.text}</strong>, base: kgLabel(BASE_WEIGHT_GRAMS) })}</span></div>
              )
            ) : null}
          </div>
        )}
      </div>
    </Dialog>
  );
}
