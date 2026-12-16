import type { TranslationKey } from '../../../shared/i18n/translations';
import type { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatMinutes } from '../../../shared/lib/duration';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { DASH, hoursParts, num, pct, signed } from '../lib/format';
import { INDICATOR_ORDER, indicatorStatus, indicatorValue, type IndicatorId, type IndicatorStatus } from '../lib/indicators';
import { isSingleDay, periodLength, type Period } from '../lib/period';
import type { FinanceRow, MetricsRow } from './metricsTypes';

export interface IndicatorRow {
  id: IndicatorId;
  name: string;
  def: string;
  value: string;
  basis: string;
  target: string;
  status: IndicatorStatus;
}

type T = ReturnType<typeof useTranslation>['t'];

/** 12 ko'rsatkich qatorlari: qiymat — serverdan, asosi — o'sha qatordagi sonlar, holat — maqsad bilan solishtirish. */
export function indicatorRows(t: T, totals: MetricsRow, finance: FinanceRow | null, period: Period, today: string, updatedAt: number): IndicatorRow[] {
  const days = periodLength(period.from, period.to);
  const isToday = isSingleDay(period) && period.to === today;
  const finished = totals.delivered + totals.refused;
  const money = (value: number | null) => (value === null ? DASH : t('dsh.unit.sum', { amount: num(value) }));
  const ratio = (part: number | null, whole: number | null) => `${num(part)} / ${num(whole)}`;

  const valueOf = (id: IndicatorId, value: number | null): string => {
    if (value === null) return DASH;
    switch (id) {
      case 'firstCall':
        return formatMinutes(t, Math.round(value));
      case 'averageCheck':
      case 'epc':
      case 'contribution':
        return money(value);
      case 'reconciliationDiff':
        return t('dsh.unit.sum', { amount: signed(value) });
      case 'withdrawalTime': {
        const parts = hoursParts(value);
        return parts.minutes ? t('dsh.unit.hoursMinutes', parts) : t('dsh.unit.hours', { hours: parts.hours });
      }
      case 'dailySales':
        return num(value);
      default:
        return pct(value);
    }
  };

  const basisOf = (id: IndicatorId): string => {
    switch (id) {
      case 'dailySales':
        return isToday
          ? t('dsh.ind.dailySales.basisToday', { time: updatedAt ? tashkentClock(updatedAt) : DASH })
          : t('dsh.ind.dailySales.basisRange', { count: num(totals.delivered), days });
      case 'firstCall':
        return isToday ? t('dsh.ind.firstCall.basisToday') : t('dsh.ind.firstCall.basisRange', { days });
      case 'validRate':
        return t('dsh.ind.validRate.basis', { leads: num(totals.leads), invalid: num(totals.invalid), duplicates: num(totals.duplicates), valid: num(totals.validLeads) });
      case 'approveRate':
        return ratio(totals.confirmed, totals.validLeads);
      case 'saleRate':
        return t(isToday ? 'dsh.ind.saleRate.basisToday' : 'dsh.ind.saleRate.basisRange', { delivered: num(totals.delivered), finished: num(finished) });
      case 'lostRate':
        return ratio(totals.noContact, totals.validLeads);
      case 'upsellRate':
        return t('dsh.ind.upsellRate.basis');
      case 'averageCheck':
        return typeof totals.goodsTotal === 'number'
          ? t('dsh.ind.averageCheck.basis', { total: num(totals.goodsTotal), count: num(totals.delivered) })
          : t('dsh.ind.averageCheck.basisCount', { count: num(totals.delivered) });
      case 'epc':
        return t('dsh.ind.epc.basis', { income: num(totals.affiliateIncome), clicks: num(totals.clicks) });
      case 'contribution':
        if (!finance) return t('dsh.ind.financeMissing');
        return totals.delivered
          ? t('dsh.ind.contribution.basis', { share: num(finance.platformShare), count: num(totals.delivered) })
          : t('dsh.ind.contribution.basisNone');
      case 'reconciliationDiff':
        return finance ? t('dsh.ind.reconciliationDiff.basis') : t('dsh.ind.financeMissing');
      case 'withdrawalTime':
        if (!finance) return t('dsh.ind.financeMissing');
        return typeof finance.withdrawalsPaid === 'number'
          ? t('dsh.ind.withdrawalTime.basis', { count: finance.withdrawalsPaid })
          : t('dsh.ind.withdrawalTime.basisPeriod');
    }
  };

  return INDICATOR_ORDER.map((id) => {
    const value = indicatorValue(id, totals, finance, period.from, period.to);
    const targetKey = id === 'dailySales' && days > 1 ? 'dsh.target.dailySalesPerDay' : `dsh.target.${id}`;
    return {
      id,
      name: t(`dsh.ind.${id}` as TranslationKey),
      def: t(`dsh.ind.${id}.def` as TranslationKey),
      value: valueOf(id, value),
      basis: basisOf(id),
      target: t(targetKey as TranslationKey),
      status: indicatorStatus(id, value),
    };
  });
}
