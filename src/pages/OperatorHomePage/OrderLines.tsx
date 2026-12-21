import { CircleMinus, CircleX, Lock, Minus, PackageCheck, PackagePlus, PackageX, Plus, RefreshCw, Scale, TriangleAlert, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { clock, sum } from '../../features/operator/lib/leadFormat';
import { BASE_WEIGHT_GRAMS, parcelKg, type OrderLine, type UpsellView } from '../../features/operator/lib/orderLines';
import { kgLabel } from '../../features/operator/lib/orderRules';
import type { LeadPrice, LeadUpsell } from '../../features/operator/model/operatorTypes';
import { rich } from '../../shared/i18n/richText';
import type { TranslationKey } from '../../shared/i18n/translations';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { formatMoney } from '../../shared/ui/MoneyText/formatMoney';
import styles from './OrderForm.module.css';
import own from './OrderLines.module.css';

const MAX_QUANTITY = 1000;

interface LineCardProps {
  line: OrderLine;
  inputId: string;
  /** Birinchi qatorda — `order-available` (FE-09 testlari); qolganlarida qator raqami bilan. */
  availableTestId: string;
  busy: boolean;
  /** Son o'zgartirib bo'lmaydi (taklif endpointi yo'q) — sabab qator ostida. */
  locked?: boolean;
  onQuantity: (value: number) => void;
  /** Faqat qo'shimcha tovar (BE-45) — olib tashlash. */
  onRemove?: () => void;
}

/**
 * Formadagi tovar qatori (operator-upsell.holatlar 2): nom va narx, miqdor, omborda mavjud, og'irlik. Qo'shimcha
 * tovarda — yashil «qo'shimcha taklif · qo'shildi» va olib tashlash. Birinchi qator soni — forma qoralamasi (summa
 * `quote` bilan), qolganlari — serverda (javob — yangi karta va posilka narxi).
 */
export function LineCard({ line, inputId, availableTestId, busy, locked = false, onQuantity, onRemove }: LineCardProps) {
  const { t } = useTranslation();
  const { available } = line;
  const stockError = available !== null && available > 0 && line.quantity > available;
  const limit = available !== null && available > 0 ? Math.min(available, MAX_QUANTITY) : MAX_QUANTITY;
  const frozen = busy || locked || available === 0;
  const setQuantity = (value: number) => onQuantity(Math.min(Math.max(1, value), MAX_QUANTITY));
  const errorId = `${inputId}-error`;

  return (
    <div className={styles.item} data-testid="order-line" data-upsell={line.upsell || undefined}>
      <div className={styles.itemHead}>
        <span className={own.lineTitle}>
          <span className={styles.itemName}>{line.name}</span>
          {line.upsell ? <span className={own.addedTag}>{t('opm.added')}</span> : null}
        </span>
        <span className={own.lineEnd}>
          <span className={styles.itemPrice}>{line.quantity > 1 ? t('opo.unitTimes', { price: sum(line.unitPrice, t), qty: line.quantity }) : sum(line.unitPrice, t)}</span>
          {onRemove ? (
            <button type="button" className={own.remove} aria-label={t('opm.remove', { name: line.name })} title={t('opm.remove', { name: line.name })} disabled={busy} onClick={onRemove}>
              <X aria-hidden />
            </button>
          ) : null}
        </span>
      </div>
      <div className={styles.itemGrid}>
        <div>
          <label className={styles.label} htmlFor={inputId}>{t('opw.quantity')}</label>
          <div className={styles.stepper}>
            <button type="button" aria-label={`${t('opw.decrease')}: ${line.name}`} disabled={frozen || line.quantity <= 1} onClick={() => setQuantity(line.quantity - 1)}><Minus aria-hidden /></button>
            <input
              id={inputId}
              type="text"
              inputMode="numeric"
              value={line.quantity}
              disabled={frozen}
              // Birinchidan boshqa qator soni har o'zgarishda serverga ketadi — faqat tugmalar bilan.
              readOnly={!line.first}
              aria-invalid={stockError || undefined}
              aria-describedby={stockError ? errorId : locked ? `${inputId}-locked` : undefined}
              onChange={(event) => {
                const value = Number(event.target.value.replace(/\D/g, ''));
                if (value >= 1) setQuantity(value);
              }}
            />
            <button type="button" aria-label={`${t('opw.increase')}: ${line.name}`} disabled={frozen || line.quantity >= limit} onClick={() => setQuantity(line.quantity + 1)}><Plus aria-hidden /></button>
          </div>
        </div>
        <span className={styles.fact} data-tone={stockError || available === 0 ? 'danger' : undefined}>
          <span>{t('opo.available')}</span>
          <span data-testid={availableTestId}>{available ?? '—'}</span>
        </span>
        <span className={styles.fact}>
          <span>{t('opo.weight')}</span>
          <span>{line.weightGrams === null ? '—' : kgLabel(line.weightGrams * line.quantity)}</span>
        </span>
      </div>
      {stockError ? (
        <p className={styles.error} id={errorId} role="alert"><CircleX aria-hidden /><span>{t('opo.stockError', { count: available })}</span></p>
      ) : null}
      {locked ? <p className={styles.note} id={`${inputId}-locked`}>{t('opm.lineLocked')}</p> : null}
    </div>
  );
}

/**
 * Posilka og'irligi izohi (BUY-4, BUY-5): 3 kg gacha — yetkazish o'zgarmaydi; og'irroq — Elchi tarifi bo'yicha; soni
 * oshib yetkazish qayta hisoblansa — shu turdagi eski va yangi summa (yangi holat: TC2). Summalar — serverdan.
 */
export function ParcelWeightNote({ lines, price, initial }: { lines: readonly OrderLine[]; price: LeadPrice | null; initial: LeadPrice | null }) {
  const { t } = useTranslation();
  const weight = parcelKg(lines, price?.weightGrams, t);
  if (!weight) return null;
  const kg = <strong>{weight.text}</strong>;
  const base = kgLabel(BASE_WEIGHT_GRAMS);
  if (weight.grams <= BASE_WEIGHT_GRAMS || !price) {
    return <Note icon={<Scale aria-hidden />}>{rich(t('opm.parcelLight'), { kg, base })}</Note>;
  }
  const fee = <strong>{price.deliveryFee === 0 ? t('opo.free') : sum(price.deliveryFee, t)}</strong>;
  const from = initial?.whereDeliver === price.whereDeliver ? initial.deliveryFee : null;
  const heavier = initial?.weightGrams == null || weight.grams > initial.weightGrams;
  if (from !== null && from !== price.deliveryFee && heavier) {
    return <Note tone="warning" icon={<TriangleAlert aria-hidden />} testId="weight-changed">{rich(t('opm.parcelChanged'), { kg, base, from: formatMoney(from), fee })}</Note>;
  }
  const where = t(`opw.whereDeliver.${price.whereDeliver}` as TranslationKey);
  return <Note tone="info" icon={<Scale aria-hidden />}>{rich(t('opm.parcelHeavy'), { kg, base, fee, where })}</Note>;
}

function Note({ tone, icon, testId, children }: { tone?: 'info' | 'warning'; icon: ReactNode; testId?: string; children: ReactNode }) {
  return (
    <div className={styles.box} data-tone={tone} data-testid={testId ?? 'weight-note'}>
      {icon}
      <span>{children}</span>
    </div>
  );
}

/** «Qo'shimcha taklif» sarlavhasi; 12-qoida yoqilgan bo'lsa o'ngda «faqat 09:00–18:00». */
export function UpsellGroup({ window, children }: { window: LeadUpsell['window'] | undefined; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className={own.group} data-testid="upsell-group">
      <div className={own.groupHead}>
        <span className={own.groupTitle}>{t('opm.upsellTitle')}</span>
        {window ? <span className={own.groupNote}>{t('opm.window', { from: window.from, to: window.to })}</span> : null}
      </div>
      {children}
    </div>
  );
}

export type UpsellBlockState = UpsellView | { kind: 'loading' } | { kind: 'failed' };

/**
 * Formadagi blok (operator-upsell 1-kadr, .holatlar 3–6): taklif — «Taklif qilish»; juftlik yo'q; 12-qoida oynasidan
 * tashqari; qoldiq tugagan yoki sotuvda emas; «Mijoz olmadi» — «Qayta taklif». Qo'shilgan qator blok o'rnida (2-kadr).
 */
export function UpsellBlock({ state, now, busy, onOffer, onRetry }: { state: UpsellBlockState; now: number; busy: boolean; onOffer: () => void; onRetry: () => void }) {
  const { t } = useTranslation();
  const block = (kind: string, children: ReactNode) => <div className={own.block} data-kind={kind} data-testid="upsell-block">{children}</div>;
  switch (state.kind) {
    case 'added':
      return null;
    case 'loading':
      return block('loading', <span className={own.blockText} role="status">{t('opm.loading')}</span>);
    case 'failed':
      return block('failed', (
        <>
          <span className={own.blockText}><CircleX aria-hidden />{t('opm.failed')}</span>
          <button type="button" className={own.link} onClick={onRetry}><RefreshCw aria-hidden />{t('opm.retry')}</button>
        </>
      ));
    case 'none':
      return block('none', <span className={own.blockText}><CircleMinus aria-hidden />{t('opm.none')}</span>);
    case 'closed': {
      // Oyna hali ochilmagan (yoki tungi oyna — `from` > `to`) — «… dan»; tugagan — «… gacha» (holatlar 4).
      const hhmm = clock(now);
      const before = state.from > state.to || hhmm < state.from;
      return block('closed', <span className={own.blockText}><Lock aria-hidden />{before ? t('opm.closedBefore', { now: hhmm, from: state.from }) : t('opm.closed', { now: hhmm, to: state.to })}</span>);
    }
    case 'unavailable':
      return block('unavailable', (
        <span className={own.blockText}>
          <PackageX aria-hidden />
          <span className={own.blockName}><span>{state.pair.name}</span><span data-tone="danger">{t(`opm.reason.${state.reason}` as TranslationKey)}</span></span>
        </span>
      ));
    case 'inLead':
      return block('inLead', (
        <span className={own.blockText}>
          <PackageCheck aria-hidden />
          <span className={own.blockName}><span>{state.pair.name}</span><span>{t('opm.inLead')}</span></span>
        </span>
      ));
    case 'declined':
      return block('declined', (
        <>
          <span className={own.blockName}><span>{state.pair.name}</span><span>{t('opm.declined')}</span></span>
          <button type="button" className={own.link} aria-haspopup="dialog" disabled={busy} onClick={onOffer}>{t('opm.reoffer')}</button>
        </>
      ));
    case 'offer':
      return block('offer', (
        <>
          <span className={own.blockText}>
            <PackagePlus aria-hidden />
            <span className={own.blockName}><span>{state.pair.name}</span><span>{state.pair.price === null ? '—' : sum(state.pair.price, t)}</span></span>
          </span>
          <button type="button" className={own.outline} aria-haspopup="dialog" aria-label={t('opm.offerLabel', { name: state.pair.name })} disabled={busy} onClick={onOffer}>{t('opm.offer')}</button>
        </>
      ));
  }
}
