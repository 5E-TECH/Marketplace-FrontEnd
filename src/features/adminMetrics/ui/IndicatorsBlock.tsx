import { useTranslation } from '../../../shared/i18n/useTranslation';
import { countOnTarget } from '../lib/indicators';
import { isSingleDay, rangeText, type Period } from '../lib/period';
import type { IndicatorRow } from '../model/indicatorRows';
import { SectionCard, StatusChip } from './MetricsParts';
import styles from './metrics.module.css';
import own from './IndicatorsBlock.module.css';

interface IndicatorsBlockProps {
  rows: readonly IndicatorRow[];
  period: Period;
  periodLabel: string;
  /** Telefon: jadval o'rniga kartalar (admin-panel.mobil). */
  cards: boolean;
}

/** «12 ko‘rsatkichdan 5 tasi maqsadda» (TZ 9): ko'rsatkich, qiymat, asos, 12-oy maqsadi, holat. */
export function IndicatorsBlock({ rows, period, periodLabel, cards }: IndicatorsBlockProps) {
  const { t } = useTranslation();
  const onTarget = countOnTarget(rows.map((row) => row.status));
  return (
    <SectionCard id="ind-title" title={t('dsh.ind.title', { count: onTarget })} sub={t('dsh.ind.sub')} testId="indicators" className={cards ? own.flat : undefined}>
      {cards ? (
        <ul className={own.cards}>
          {rows.map((row) => (
            <li key={row.id} className={own.item} data-testid={`ind-${row.id}`}>
              <div className={own.itemHead}>
                <span className={own.itemName}>{row.name}</span>
                <span className={own.itemValue}>{row.value}</span>
              </div>
              <div className={own.itemMeta}>
                <StatusChip status={row.status} />
                <span className={own.itemTarget}>{t('dsh.target.short')} <strong>{row.target}</strong></span>
              </div>
              <span className={own.itemBasis}>{row.def}. {row.basis}</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <caption>{t('dsh.ind.caption', { period: isSingleDay(period) ? periodLabel : rangeText(period.from, period.to) })}</caption>
            <thead>
              <tr>
                <th scope="col">{t('dsh.ind.col.name')}</th>
                <th scope="col" data-num>{t('dsh.ind.col.value')}</th>
                <th scope="col" className={own.basisCol}>{t('dsh.ind.col.basis')}</th>
                <th scope="col">{t('dsh.ind.col.target')}</th>
                <th scope="col">{t('dsh.ind.col.status')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} data-testid={`ind-${row.id}`}>
                  <td data-wrap>
                    <span className={styles.nameCell}>
                      <span className={styles.nameMain}>{row.name}</span>
                      <span className={styles.nameSub}>{row.def}</span>
                    </span>
                  </td>
                  <td data-num><span className={own.value}>{row.value}</span></td>
                  <td className={`${own.basisCell} ${own.basisCol}`}><span className={own.basis}>{row.basis}</span></td>
                  <td className={own.basisCell}>{row.target}</td>
                  <td><StatusChip status={row.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SectionCard>
  );
}
