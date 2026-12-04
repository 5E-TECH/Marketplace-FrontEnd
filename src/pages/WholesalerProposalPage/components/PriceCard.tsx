import { Info, LoaderCircle, RotateCw } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import type { CabinetPricing } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import { PricingBreakdown } from '../../../features/wholesalerCabinet/ui/PricingBreakdown';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { MoneyInput } from '../../../shared/ui/MoneyInput/MoneyInput';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import styles from '../WholesalerProposalPage.module.css';
import { OfferField, OfferSection } from './OfferParts';

/** Tizim hisobi holati: narx yo'q, og'irlik yo'q, hisoblanmoqda, backendda yo'q (404), xato yoki tayyor. */
export type CalcState =
  | { kind: 'noPrice' }
  | { kind: 'noWeight' }
  | { kind: 'loading' }
  | { kind: 'later' }
  | { kind: 'failed'; retry: () => void }
  | { kind: 'ready'; pricing: CabinetPricing };

/**
 * «Narx» (optovik-taklif o'ng ustun): bazaviy narx (52 px), «Tizim hisobi» — admin ko'radigan hisob (taklif §5
 * `pricing-preview`), taqsimot chizig'i va qatorlari, pastda tugmalar (telefonda — pastki panelda).
 */
export function PriceCard({ inputId, basePrice, error, calc, emptyShort, disabled, onBasePrice, children }: {
  inputId: string;
  basePrice: number | null;
  error?: string;
  calc: CalcState;
  emptyShort?: boolean;
  disabled?: boolean;
  onBasePrice: (value: number | null) => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const headingId = useId();
  const message = calc.kind === 'noPrice' ? t(emptyShort ? 'wc.offer.calc.emptyShort' : 'wc.offer.calc.empty')
    : calc.kind === 'noWeight' ? t('wc.offer.calc.needWeight')
      : calc.kind === 'later' ? t('wc.offer.calc.later') : null;
  return (
    <OfferSection id={headingId} sectionId="offer-price" title={t('wc.offer.price')} description={t('wc.offer.price.sub')}>
      <div className={styles.stack16}>
        <OfferField id={inputId} label={t('wc.offer.basePrice')} required error={error} hint={t('wc.offer.price.hint')}>
          <MoneyInput
            id={inputId}
            size="large"
            className={styles.priceInput}
            value={basePrice}
            disabled={disabled}
            status={error ? 'error' : undefined}
            aria-invalid={error ? true : undefined}
            aria-describedby={`${inputId}-h`}
            onChange={onBasePrice}
          />
        </OfferField>
        {message ? (
          <div className={styles.calcEmpty}><p>{message}</p></div>
        ) : (
          <div className={styles.stack12} aria-busy={calc.kind === 'loading' || undefined}>
            <div className={styles.calcHead}>
              <p>{t('wc.offer.calc.title')}</p>
              <p>{t('wc.offer.calc.sub')}</p>
            </div>
            {calc.kind === 'loading' ? (
              <p className={styles.calcLoading}><LoaderCircle aria-hidden className={styles.spin} />{t('wc.offer.calc.loading')}</p>
            ) : calc.kind === 'failed' ? (
              <div className={styles.calcFailed}>
                <span>{t('wc.offer.calc.failed')}</span>
                <button type="button" className={styles.smallButton} onClick={calc.retry}><RotateCw aria-hidden />{t('wc.offer.retry')}</button>
              </div>
            ) : calc.kind === 'ready' ? (
              <>
                <PricingBreakdown pricing={calc.pricing} />
                {basePrice ? <p className={styles.info}><Info aria-hidden /><span>{t('wc.offer.calc.note', { amount: formatMoney(basePrice) })}</span></p> : null}
              </>
            ) : null}
          </div>
        )}
        {children ? <><div className={styles.divider} />{children}</> : null}
      </div>
    </OfferSection>
  );
}
