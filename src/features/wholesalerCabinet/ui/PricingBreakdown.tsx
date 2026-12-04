import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import { deliveryModeOf } from '../lib/deliveryMode';
import type { CabinetPricing } from '../model/cabinetTypes';
import styles from './pricing.module.css';

const SPLIT = [
  { key: 'wholesaler', label: 'wc.offer.split.wholesaler', sub: 'wc.offer.split.wholesalerSub', color: 'var(--color-nav)' },
  { key: 'affiliate', label: 'wc.offer.split.affiliate', sub: 'wc.offer.split.affiliateSub', color: 'var(--color-text-secondary)' },
  { key: 'callCenter', label: 'wc.offer.split.callCenter', sub: null, color: 'var(--color-border-strong)' },
  { key: 'platformService', label: 'wc.offer.split.platform', sub: null, color: 'var(--color-field-border)' },
  { key: 'hiddenDelivery', label: 'wc.offer.split.hidden', sub: 'wc.offer.split.hiddenSub', color: 'var(--color-border)' },
] as const;

/**
 * «Tizim hisobi» (NRX-2, BE-30 TC6): admin narx kalkulyatori (FE-13) ko'rsatadigan qatorlarning o'zi — so'mda, tahrirsiz.
 * Birinchi qator: taklifda va tasdiqlanmagan kartada «Mijoz ko'radi» (tavsiya), tasdiqlangan kartada «Tasdiqlangan narx».
 */
/** `compactOnPhone` — mahsulot kartasi telefonda (optovik-mahsulot-karta.mobil) taqsimot izohlarini ko'rsatmaydi. */
export function PricingBreakdown({ pricing, approved, compactOnPhone }: { pricing: CabinetPricing; approved?: boolean; compactOnPhone?: boolean }) {
  const { t } = useTranslation();
  const { calculation, evaluation } = pricing;
  const mode = deliveryModeOf(calculation);
  const visible = mode === 'FREE' ? 0 : calculation.delivery.visibleCenter;
  const customer = approved && pricing.approvedPrice !== null ? pricing.approvedPrice : calculation.recommended;
  const sum = (amount: number) => t('wc.panel.sum', { amount: formatMoney(amount) });
  const rows: { label: string; value: string; sub?: string }[] = [
    {
      label: t(approved ? 'wc.card.price.approved' : 'wc.offer.calc.customer'),
      value: visible ? t('wc.offer.calc.customerValue', { price: formatMoney(customer), delivery: formatMoney(visible) }) : t('wc.offer.calc.customerFree', { price: formatMoney(customer) }),
      sub: visible
        ? t('wc.offer.calc.customerSub', { mode: t(`products.mode.${mode}` as TranslationKey), total: formatMoney(customer + visible) })
        : t('wc.offer.calc.customerSubFree', { total: formatMoney(customer) }),
    },
    { label: t('wc.offer.calc.recommended'), value: sum(calculation.recommendedBase), sub: t('wc.offer.calc.recommendedSub') },
    { label: t('wc.offer.calc.breakeven'), value: sum(calculation.breakevenBase) },
    { label: t('wc.offer.calc.floor'), value: sum(calculation.hardFloorBase) },
    ...(evaluation ? [{
      label: t('wc.offer.calc.platform'),
      value: sum(evaluation.platformResult70),
      sub: t('wc.offer.calc.platformSub', { share: (Math.round(calculation.platformSharePercent * 10) / 10).toFixed(1) }),
    }] : []),
  ];
  return (
    <>
      <dl className={styles.calcList} data-testid="pricing-breakdown">
        {rows.map((row) => (
          <div key={row.label}>
            <dt>{row.label}</dt>
            <dd>{row.value}{row.sub ? <span>{row.sub}</span> : null}</dd>
          </div>
        ))}
      </dl>
      {evaluation ? (
        <div className={styles.split}>
          <p className={styles.splitTitle}>{t('wc.offer.split.title', { amount: formatMoney(evaluation.price) })}</p>
          <div className={styles.splitBar} aria-hidden>
            {SPLIT.map((part) => (
              <span key={part.key} data-part={part.key} style={{ flexGrow: Math.max(0, evaluation.split[part.key]), background: part.color }} />
            ))}
          </div>
          <ul className={styles.splitList} data-compact={compactOnPhone ? true : undefined}>
            {SPLIT.map((part) => (
              <li key={part.key}>
                <span className={styles.swatch} data-part={part.key} style={{ background: part.color }} aria-hidden />
                <span className={styles.splitLabel}>
                  {t(part.label)}
                  {part.sub ? <span>{t(part.sub)}</span> : null}
                </span>
                <span className={styles.splitValue} data-strong={part.key === 'wholesaler' || undefined}>{sum(evaluation.split[part.key])}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
}
