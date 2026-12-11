import { useTranslation } from '../../../shared/i18n/useTranslation';
import { num, pct } from '../../../features/adminMetrics/lib/format';
import { isSingleDay, type Period } from '../../../features/adminMetrics/lib/period';
import type { MetricsRow } from '../../../features/adminMetrics/model/metricsTypes';
import { finishedOf, topSeller, type OfferRowView } from '../../../features/adminMetrics/model/rowsView';
import { MoreLink, RatioCell, SectionCard } from '../../../features/adminMetrics/ui/MetricsParts';
import shared from '../../../features/adminMetrics/ui/metrics.module.css';
import styles from '../AdminDashboardPage.module.css';

interface OffersBlockProps {
  rows: readonly OfferRowView[];
  totals: MetricsRow;
  period: Period;
  today: string;
  periodLabel: string;
  reportLink: string;
  cards: boolean;
}

/** «Offerlar — bugungi 11 sotuvdan 9 tasi Simsiz quloqchinlarda»: BE-46 `groupBy=OFFER` qatorlari va jami. */
export function OffersBlock({ rows, totals, period, today, periodLabel, reportLink, cards }: OffersBlockProps) {
  const { t } = useTranslation();
  const isToday = isSingleDay(period) && period.to === today;
  const top = topSeller(rows);
  const title = top?.row && totals.delivered
    ? t('dsh.offers.title', { when: t(isToday ? 'dsh.offers.whenToday' : 'dsh.offers.whenRange'), sales: num(totals.delivered), top: num(top.row.delivered), name: top.name })
    : t('dsh.offers.titlePlain');
  const noStats = rows.filter((item) => !item.row).map((item) => item.name);
  const epc = (row: MetricsRow) => (
    <span className={shared.ratio}>
      <span className={shared.ratioMain}>{row.epc === null ? '—' : t('dsh.unit.sum', { amount: num(row.epc) })}</span>
      <span className={shared.ratioSub}>{num(row.affiliateIncome)} / {num(row.clicks)}</span>
    </span>
  );

  return (
    <SectionCard
      id="offers-title"
      title={title}
      sub={t('dsh.offers.sub', { period: periodLabel })}
      action={cards ? undefined : <MoreLink to={reportLink}>{t('dsh.link.offers')}</MoreLink>}
      testId="offers-block"
      className={cards ? styles.flat : undefined}
    >
      {cards ? (
        <ul className={styles.offerCards}>
          {rows.map((item) => (
            <li key={item.id} className={styles.offerCard} data-testid="offer-row">
              <div className={styles.offerHead}>
                <span className={styles.offerName}>{item.name}</span>
                <span className={styles.offerEpc}>{item.row?.epc != null ? t('dsh.unit.sum', { amount: num(item.row.epc) }) : '—'}</span>
              </div>
              {item.row ? (
                <>
                  <span className={styles.offerHint}>{t('dsh.offers.card.epc')}</span>
                  <dl className={styles.offerFacts}>
                    <div><dt>{t('dsh.offers.card.delivered')}</dt><dd>{t('dsh.unit.count', { count: num(item.row.delivered) })}</dd></div>
                    <div><dt>{t('dsh.offers.card.income')}</dt><dd>{num(item.row.affiliateIncome)}</dd></div>
                    <div><dt>{t('dsh.offers.col.clicks')}</dt><dd>{num(item.row.clicks)}</dd></div>
                    <div><dt>{t('dsh.offers.col.approve')}</dt><dd><RatioCell rate={item.row.approveRate} part={item.row.confirmed} whole={item.row.validLeads} /></dd></div>
                  </dl>
                </>
              ) : <span className={styles.offerHint}>{t('rep.f.noStats')}</span>}
            </li>
          ))}
          {/* Jami — telefonda alohida kulrang karta (admin-panel.mobil). */}
          <li className={styles.offerTotal} data-testid="offer-total">
            <dl>
              <div>
                <dt>{t(isToday ? 'dsh.offers.card.totalToday' : 'dsh.offers.card.totalRange')}</dt>
                <dd>{t('dsh.offers.card.sales', { sales: num(totals.delivered), amount: t('dsh.unit.sum', { amount: num(totals.affiliateIncome) }) })}</dd>
              </div>
              <div>
                <dt>{t('dsh.offers.col.approve')}</dt>
                <dd>{t('dsh.offers.card.ratio', { rate: pct(totals.approveRate), part: num(totals.confirmed), whole: num(totals.validLeads) })}</dd>
              </div>
              <div>
                <dt>{t('dsh.offers.col.sale')}</dt>
                <dd>{t('dsh.offers.card.ratio', { rate: pct(totals.saleRate), part: num(totals.delivered), whole: num(finishedOf(totals)) })}</dd>
              </div>
            </dl>
          </li>
        </ul>
      ) : (
        <div className={shared.tableWrap}>
          <table className={shared.table}>
            <caption>{t('dsh.offers.titlePlain')}, {periodLabel}</caption>
            <thead>
              <tr>
                <th scope="col">{t('dsh.offers.col.offer')}</th>
                <th scope="col" data-num>{t('dsh.offers.col.clicks')}</th>
                <th scope="col" data-num>{t('dsh.offers.col.epc')}</th>
                <th scope="col" data-num>{t('dsh.offers.col.approve')}</th>
                <th scope="col" data-num>{t('dsh.offers.col.sale')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => (
                <tr key={item.id} data-testid="offer-row">
                  <td><span className={shared.nameMain}>{item.name}</span></td>
                  {item.row ? (
                    <>
                      <td data-num>{num(item.row.clicks)}</td>
                      <td data-num>{epc(item.row)}</td>
                      <td data-num><RatioCell rate={item.row.approveRate} part={item.row.confirmed} whole={item.row.validLeads} /></td>
                      <td data-num><RatioCell rate={item.row.saleRate} part={item.row.delivered} whole={finishedOf(item.row)} /></td>
                    </>
                  ) : (
                    <>
                      <td data-num className={shared.muted}>—</td>
                      <td data-num className={shared.muted}>—</td>
                      <td data-num className={shared.muted}>—</td>
                      <td data-num className={shared.muted}>—</td>
                    </>
                  )}
                </tr>
              ))}
              <tr data-total data-testid="offer-total">
                <td>{t(isToday ? 'dsh.offers.totalToday' : 'dsh.offers.totalRange')}</td>
                <td data-num>{num(totals.clicks)}</td>
                <td data-num>{epc(totals)}</td>
                <td data-num><RatioCell rate={totals.approveRate} part={totals.confirmed} whole={totals.validLeads} /></td>
                <td data-num><RatioCell rate={totals.saleRate} part={totals.delivered} whole={finishedOf(totals)} /></td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
      {cards ? (
        <div className={styles.offerMore}><MoreLink to={reportLink}>{t('dsh.link.offers')}</MoreLink></div>
      ) : (
        <p className={shared.foot}>
          {t('dsh.offers.foot')}
          {noStats.length ? ` ${t('dsh.offers.noStats', { names: noStats.join(', ') })}` : null}
        </p>
      )}
    </SectionCard>
  );
}
