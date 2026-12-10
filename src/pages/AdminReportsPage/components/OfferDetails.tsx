import { Download, Info } from 'lucide-react';
import { App } from 'antd';
import { useState } from 'react';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { rich } from '../../../shared/i18n/richText';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { downloadVariantCsv } from '../../../features/adminMetrics/api/metricsApi';
import { useOfferRefusalsQuery, useOfferRegionsQuery, useVariantReportQuery } from '../../../features/adminMetrics/api/metricsQueries';
import { barWidth, DASH, num, pct, share } from '../../../features/adminMetrics/lib/format';
import type { Period } from '../../../features/adminMetrics/lib/period';
import { isMissing, type VariantReportRow } from '../../../features/adminMetrics/model/metricsTypes';
import { LoadingLine, PendingNote, RatioCell, SectionCard } from '../../../features/adminMetrics/ui/MetricsParts';
import shared from '../../../features/adminMetrics/ui/metrics.module.css';
import reports from '../../../features/adminMetrics/ui/reports.module.css';
import styles from '../AdminReportsPage.module.css';

const REASON_KEYS = new Set(['TOO_EXPENSIVE', 'NOT_NEEDED', 'BOUGHT_ELSEWHERE', 'OTHER']);

interface OfferDetailsProps {
  productId: string;
  name: string;
  period: Period;
  /** «7 kun» yoki «bugun» — sarlavha osti. */
  periodShort: string;
}

/** Rad sabablari (taklif §4): natijalar chizig'i, operator «Rad etildi» sabablari, posilka — mijoz olmadi. */
export function RefusalsCard({ productId, name, period, periodShort }: OfferDetailsProps) {
  const { t } = useTranslation();
  const query = useOfferRefusalsQuery({ from: period.from, to: period.to, productId });
  const data = query.data && !isMissing(query.data) ? query.data : null;
  const reasonLabel = (reason: string) => (REASON_KEYS.has(reason) ? t(`opw.reject.${reason}` as TranslationKey) : reason || t('rep.f.ref.other'));
  const outcomes = data ? ([
    { key: 'confirmed', tone: 'success', count: data.outcomes.confirmed },
    { key: 'refused', tone: 'danger', count: data.outcomes.refused },
    { key: 'noContact', tone: 'muted', count: data.outcomes.noContact },
    { key: 'inProgress', tone: 'light', count: data.outcomes.inProgress },
  ] as const) : [];
  const reasonsTotal = data?.reasons.reduce((max, item) => Math.max(max, item.count), 0) ?? 0;
  return (
    <SectionCard
      id="offer-refusals"
      testId="offer-refusals"
      title={t('rep.f.ref.title', { name })}
      sub={<>{data ? `${t('rep.f.ref.sub', { valid: num(data.validLeads), finished: num(data.finished), period: periodShort })} ` : null}<span className={shared.taklif}>{t('rep.f.ref.taklif')}</span></>}
    >
      {query.isPending ? <LoadingLine /> : query.isError ? (
        <p className={shared.muted}>{t('rep.f.ref.error')}</p>
      ) : !data ? (
        <PendingNote testId="refusals-missing">{t('rep.f.ref.missing')}</PendingNote>
      ) : (
        <>
          <div className={styles.segBar} role="img" aria-label={outcomes.map((item) => t(`rep.f.ref.${item.key}` as TranslationKey, { count: item.count })).join(', ')}>
            {outcomes.filter((item) => item.count > 0).map((item) => <span key={item.key} data-tone={item.tone} style={{ flexGrow: item.count }} />)}
          </div>
          <div className={styles.legendRow}>
            {outcomes.map((item) => (
              <span key={item.key} className={styles.legendItem}><span className={styles.legendDot} data-tone={item.tone} aria-hidden />{t(`rep.f.ref.${item.key}` as TranslationKey, { count: num(item.count) })}</span>
            ))}
          </div>
          <p className={styles.subhead}>{t('rep.f.ref.operator', { count: num(data.outcomes.refused) })}</p>
          <ul className={styles.reasons}>
            {data.reasons.map((item) => (
              <li key={item.reason}>
                <span className={styles.reasonName}>{reasonLabel(item.reason)}</span>
                <span className={styles.track} role="img" aria-label={`${reasonLabel(item.reason)}: ${item.count}`}>
                  <span data-tone="danger" style={{ width: `${barWidth(item.count, reasonsTotal)}%` }} />
                </span>
                <span className={styles.reasonCount}>{num(item.count)}</span>
                <span className={styles.reasonShare}>{pct(share(item.count, data.outcomes.refused))}</span>
              </li>
            ))}
          </ul>
          <div className={styles.parcel}>
            <div className={styles.parcelRow}>
              <span className={styles.reasonName}>{t('rep.f.ref.parcel')}</span>
              <span className={styles.reasonCount}>{num(data.notTaken)} <span className={styles.parcelOf}>{`/ ${num(data.finished)} · ${pct(share(data.notTaken, data.finished))}`}</span></span>
            </div>
            <p className={shared.foot}>{t('rep.f.ref.parcelNote')}</p>
          </div>
        </>
      )}
    </SectionCard>
  );
}

/** Viloyatlar kesimi (taklif §5): mijoz manzili bo'yicha lid, tasdiq, yetkazildi, sotilish. */
export function RegionsCard({ productId, name, period, periodShort }: OfferDetailsProps) {
  const { t } = useTranslation();
  const query = useOfferRegionsQuery({ from: period.from, to: period.to, productId });
  const phone = useMediaQuery('(max-width: 767.98px)');
  const rows = query.data && !isMissing(query.data) ? query.data : null;
  const best = rows?.reduce<(typeof rows)[number] | null>((top, row) => {
    const rate = share(row.delivered, row.delivered + row.refused) ?? -1;
    return rate > (top ? share(top.delivered, top.delivered + top.refused) ?? -1 : -1) ? row : top;
  }, null);
  return (
    <SectionCard
      id="offer-regions"
      testId="offer-regions"
      title={best && !phone ? t('rep.f.reg.title', { name: best.name }) : t('rep.f.reg.titlePlain')}
      sub={<>{t('rep.f.reg.sub', { name, period: periodShort })} <span className={shared.taklif}>{t('rep.f.reg.taklif')}</span>{phone ? ` · ${t('rep.f.reg.subRight')}` : null}</>}
      className={phone ? reports.flat : undefined}
    >
      {query.isPending ? <LoadingLine /> : query.isError ? (
        <p className={shared.muted}>{t('rep.f.reg.error')}</p>
      ) : !rows ? (
        <PendingNote testId="regions-missing">{t('rep.f.reg.missing')}</PendingNote>
      ) : phone ? (
        // Telefon: har viloyat karta, o'ngda sotilish (admin-hisobot-offerlar.mobil).
        <ul className={reports.cards} data-testid="regions-cards">
          {rows.map((row) => {
            const finished = row.delivered + row.refused;
            const approve = share(row.confirmed, row.validLeads);
            return (
              <li key={row.regionId ?? row.name}>
                <div className={reports.cardHead}>
                  <span className={reports.cardName}>
                    <span className={shared.nameMain}>{row.name}</span>
                    <span className={shared.nameSub}>{t('rep.f.reg.saleLabel')}</span>
                  </span>
                  <span className={reports.cardAmount}>{finished ? pct(share(row.delivered, finished)) : DASH}</span>
                </div>
                <dl className={reports.facts}>
                  <div><dt>{t('rep.col.leads')}</dt><dd>{num(row.leads)}</dd></div>
                  <div><dt>{t('rep.col.approve')}</dt><dd>{approve === null ? DASH : `${pct(approve)} · ${num(row.confirmed)} / ${num(row.validLeads)}`}</dd></div>
                  <div><dt>{t('rep.f.reg.col.delivered')}</dt><dd>{num(row.delivered)}</dd></div>
                  <div><dt>{t('rep.o.col.refused')}</dt><dd>{num(row.refused)}</dd></div>
                </dl>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className={shared.tableWrap}>
          <table className={shared.table}>
            <caption>{t('rep.f.reg.caption')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('rep.f.reg.col.region')}</th>
                <th scope="col" data-num>{t('rep.col.leads')}</th>
                <th scope="col" data-num>{t('rep.col.approve')}</th>
                <th scope="col" data-num>{t('rep.f.reg.col.delivered')}</th>
                <th scope="col" data-num>{t('rep.col.sale')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.regionId ?? row.name}>
                  <td><span className={shared.nameMain}>{row.name}</span></td>
                  <td data-num>{num(row.leads)}</td>
                  <td data-num><RatioCell rate={share(row.confirmed, row.validLeads)} part={row.confirmed} whole={row.validLeads} /></td>
                  <td data-num>{num(row.delivered)}</td>
                  <td data-num>{row.delivered + row.refused ? <RatioCell rate={share(row.delivered, row.delivered + row.refused)} part={row.delivered} whole={row.delivered + row.refused} /> : DASH}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SectionCard>
  );
}

/** S1 va S3 sinovi (BE-39, faqat admin): ikki variant kartasi, maqsad chizig'i, CSV — backend fayli. */
export function VariantCard({ productId, name, period }: Omit<OfferDetailsProps, 'periodShort'>) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const [downloading, setDownloading] = useState(false);
  const query = useVariantReportQuery({ from: period.from, to: period.to, productId });
  const data = query.data;
  const target = data?.targetAcceptedPerVariant ?? 400;
  const pick = (variant: 's1' | 's3'): VariantReportRow | null => {
    const rows = data?.rows.filter((row) => row.variant === variant) ?? [];
    return rows.find((row) => row.productId === productId) ?? rows.find((row) => !row.productId) ?? null;
  };
  const variants = (['s1', 's3'] as const).map((variant) => ({ variant, row: pick(variant) }));
  const sum = (value: number | null | undefined) => (typeof value === 'number' ? t('dsh.unit.sum', { amount: num(value) }) : DASH);
  const download = async () => {
    setDownloading(true);
    try {
      await downloadVariantCsv({ from: period.from, to: period.to, productId });
    } catch (error) {
      notification.error({ title: t('rep.f.s.error'), description: getApiErrorMessage(error) });
    } finally {
      setDownloading(false);
    }
  };
  return (
    <SectionCard
      id="offer-s1s3"
      testId="offer-s1s3"
      title={t('rep.f.s.title', { state: t(data?.targetReached ? 'rep.f.s.reached' : 'rep.f.s.far') })}
      sub={t('rep.f.s.sub', { name })}
      action={(
        <button type="button" className={shared.smallButton} onClick={() => void download()} disabled={downloading || !data} aria-busy={downloading || undefined}>
          <Download aria-hidden />
          {t('rep.f.s.csv')}
        </button>
      )}
    >
      {query.isPending ? <LoadingLine /> : query.isError && !data ? (
        <p className={shared.muted}>{t('rep.f.s.error')}</p>
      ) : !variants.some((item) => item.row) ? (
        <p className={shared.muted}>{t('rep.f.s.empty')}</p>
      ) : (
        <>
          <div className={styles.variants}>
            {variants.map(({ variant, row }) => (
              <div key={variant} className={styles.variant} data-testid={`variant-${variant}`}>
                <div className={styles.variantHead}>
                  <span className={styles.variantName}>{variant.toUpperCase()}</span>
                  <span className={styles.variantAmount}>
                    <strong>{sum(row?.amountPer1000Visits)}</strong>
                    <span>{t('rep.f.s.per1000')}</span>
                  </span>
                </div>
                <div className={styles.variantTarget}>
                  <div className={styles.parcelRow}>
                    <span className={shared.muted}>{t('rep.f.s.target', { target: num(target) })}</span>
                    <strong>{t('rep.f.s.targetValue', { accepted: num(row?.accepted ?? 0), target: num(target), percent: pct(share(row?.accepted ?? 0, target)) })}</strong>
                  </div>
                  <span className={styles.track} role="img" aria-label={`${variant.toUpperCase()}: ${row?.accepted ?? 0} / ${target}`}>
                    <span data-tone="nav" style={{ width: `${barWidth(row?.accepted ?? 0, target)}%` }} />
                  </span>
                </div>
                <dl className={styles.variantList}>
                  <div><dt>{t('rep.f.s.visits')}</dt><dd>{num(row?.visits)}</dd></div>
                  <div><dt>{t('rep.f.s.apps')}</dt><dd>{t('rep.f.s.appsValue', { count: num(row?.applications), percent: pct(row?.duplicateRate) })}</dd></div>
                  <div><dt>{t('rep.f.s.validConfirmed')}</dt><dd>{`${num(row?.valid)} · ${num(row?.confirmed)}`}</dd></div>
                  <div><dt>{t('rep.f.s.shipped')}</dt><dd>{num(row?.shipped)}</dd></div>
                  <div><dt>{t('rep.f.s.accepted')}</dt><dd>{num(row?.accepted)}</dd></div>
                  <div><dt>{t('rep.f.s.returned')}</dt><dd>{num(row?.returned)}</dd></div>
                  <div><dt>{t('rep.f.s.amount')}</dt><dd>{sum(row?.amount)}</dd></div>
                </dl>
              </div>
            ))}
          </div>
          <div className={styles.infoBanner} role="status">
            <Info aria-hidden />
            <p>{rich(t('rep.f.s.foot1', { target: num(target) }), { strong: <strong>{t('rep.f.s.rule')}</strong> })}</p>
          </div>
          <ul className={reports.footList}>
            <li>{t('rep.f.s.foot2')}</li>
            <li>{t('rep.f.s.foot3')}</li>
          </ul>
        </>
      )}
    </SectionCard>
  );
}
