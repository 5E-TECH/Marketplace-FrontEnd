import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { LeadFate } from '../../../features/affiliateLeads/lib/leadView';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { signedMoney } from '../../../features/affiliate/lib/statsPeriod';
import styles from '../AffiliateLeadsPage.module.css';

/** Summa qatorga bo'linmasin («995 000»): bo'linmas bo'shliq. Manfiy — «−» bilan (FE-06 dagidek). */
const nbsp = (value: string) => value.replace(/ /g, '\u00a0');

const SEGMENTS = [
  { key: 'delivered', color: 'var(--color-nav)' },
  { key: 'inTransit', color: 'var(--color-text-faint)' },
  { key: 'refused', color: 'var(--color-danger)' },
  { key: 'noOrder', color: 'var(--color-border-strong)' },
  { key: 'invalid', color: 'var(--color-border)', inset: true },
] as const;

interface FateCardProps {
  fate: LeadFate | null;
  range: string;
  asOf: string | null;
  /** Statistikadan keyin kelgan lidlar (ro'yxat real vaqtda). */
  newer: number;
  statsHref: string;
  failed: boolean;
}

/**
 * «Lidlaringiz taqdiri» (sotuvchi-lidlar): davrdagi lidlar qayerga ketdi — yetkazildi, yo'lda, rad, buyurtmasiz,
 * yaroqsiz va dublikat; o'ngda daromad. Raqamlar Statistika bilan bir xil (`/affiliate/stats`, soatda bir).
 */
export function FateCard({ fate, range, asOf, newer, statsHref, failed }: FateCardProps) {
  const { t } = useTranslation();
  const subtitle = [
    asOf ? t('sl.fate.asOf', { range, time: asOf }) : range,
    newer > 0 && asOf ? t('sl.fate.newer', { time: asOf, count: newer }) : t('sl.fate.live'),
  ].join(' ');
  return (
    <section className={styles.card} aria-labelledby="fate-h" data-testid="lead-fate">
      <div className={styles.fateHead}>
        <div>
          <h2 id="fate-h">{t('sl.fate.title')}</h2>
          <span>{subtitle}</span>
        </div>
        <Link to={statsHref} className={styles.link}>{t('sl.fate.stats')}<ChevronRight aria-hidden /></Link>
      </div>
      {failed && !fate ? <p className={styles.fateError}>{t('sl.fate.error')}</p> : null}
      {fate ? (
        <div className={styles.fateBody}>
          <div className={styles.fateMain}>
            <div
              className={styles.bar}
              role="img"
              aria-label={t('sl.fate.bar', {
                count: fate.leads,
                delivered: fate.delivered,
                inTransit: fate.inTransit,
                refused: fate.refused,
                noOrder: fate.noOrder,
                invalid: fate.invalid,
              })}
            >
              {SEGMENTS.map((segment) => (fate[segment.key] > 0 ? (
                <span key={segment.key} style={{ flex: `${fate[segment.key]} 1 0px`, background: segment.color, boxShadow: 'inset' in segment ? 'inset 0 0 0 1px var(--color-border-strong)' : undefined }} />
              ) : null))}
            </div>
            <ul className={styles.legend}>
              {SEGMENTS.map((segment) => (
                <li key={segment.key} data-fate={segment.key}>
                  <span className={styles.swatch} style={{ background: segment.color, boxShadow: 'inset' in segment ? 'inset 0 0 0 1px var(--color-border-strong)' : undefined }} />
                  <span>
                    <span className={styles.legendTop}>
                      <strong>{fate[segment.key]}</strong>
                      <span>{t(`sl.fate.${segment.key}`)}</span>
                    </span>
                    <span className={styles.legendSub}>
                      {segment.key === 'delivered' ? t('sl.fate.deliveredSub', { amount: nbsp(signedMoney(fate.income)) }) : t(`sl.fate.${segment.key}Sub`)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className={styles.money}>
            <span className={styles.moneyFlow}>{t('sl.fate.flow', { leads: fate.leads, orders: fate.orders, delivered: fate.delivered })}</span>
            <span className={styles.moneyValue} data-testid="lead-fate-income">{nbsp(signedMoney(fate.income))}<span>{t('sl.som')}</span></span>
            <span className={styles.moneySub}>{t('sl.fate.split', { available: nbsp(signedMoney(fate.available)), hold: nbsp(signedMoney(fate.hold)) })}</span>
          </div>
        </div>
      ) : null}
    </section>
  );
}
