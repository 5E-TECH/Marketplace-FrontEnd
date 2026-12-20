import { ChevronRight, CircleMinus, CircleX } from 'lucide-react';
import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { rowQuality, type RowQuality } from '../../../features/sellerQuality/lib/sellerQualityLogic';
import type { QualityThresholds, SellerQuality, SellerQualityRow } from '../../../features/sellerQuality/model/sellerQualityTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDate } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { leadsSince, rowBadge, type Translate } from '../model/qualityText';
import styles from '../AffiliateQualityPage.module.css';
import { CardError, CardSkeleton } from './CardStates';

interface QualityCardProps {
  phone: boolean;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  data: { source: 'check' | 'stats'; quality: SellerQuality } | undefined;
  now: number;
}

const clamp = (value: number) => `${Math.max(0, Math.min(100, value)).toFixed(2)}%`;

function StateBadge({ quality, thresholds }: { quality: RowQuality; thresholds: QualityThresholds }) {
  const { t } = useTranslation();
  const badge = rowBadge(t, quality, thresholds);
  const icon = badge.icon === 'x' ? CircleX : badge.icon === 'minus' ? CircleMinus : badge.icon;
  return <Badge tone={badge.tone} icon={icon} testId="sq-row-state">{badge.text}</Badge>;
}

/** «53% (34 / 64)»: chegaradan past — foiz qizil; baholanmagan yoki lid yo'q — «—». */
function Rate({ value, part, whole, low }: { value: number | null; part: number; whole: number; low: boolean }) {
  if (value === null) return <span className={styles.dash}>—</span>;
  return (
    <span className={styles.rate} data-low={low || undefined}>
      <b>{value}%</b> <span>({part} / {whole})</span>
    </span>
  );
}

/** Chegara shkalasi: chegaragacha qizil zona, chegara chizig'i va joriy qiymat nuqtasi. */
function Meter({ label, value, limit }: { label: string; value: number; limit: number }) {
  const { t } = useTranslation();
  const low = value < limit;
  return (
    <div className={styles.meterGroup}>
      <span className={styles.meterLabel}>{label} — <b data-low={low || undefined}>{value}%</b></span>
      <div className={styles.track} role="img" aria-label={t('sq.meter.aria', { label, value, limit })}>
        <span className={styles.trackBase} />
        <span className={styles.trackZone} style={{ width: clamp(limit) }} />
        <span className={styles.trackMark} style={{ left: clamp(limit) }} />
        <span className={styles.trackDot} style={{ left: clamp(value) }} />
      </div>
      <div className={styles.scale}><span>0%</span><b>{t('sq.meter.limit', { value: limit })}</b><span>100%</span></div>
    </div>
  );
}

function Meters({ quality, thresholds, code, prefix }: { quality: RowQuality; thresholds: QualityThresholds; code: string; prefix: boolean }) {
  const { t } = useTranslation();
  const label = (text: string) => (prefix ? `${code} · ${text}` : text);
  return (
    <div className={styles.meters} data-testid={`sq-meters-${code}`}>
      {quality.validPercent !== null ? <Meter label={label(t('sq.meter.valid'))} value={quality.validPercent} limit={thresholds.validPercent} /> : null}
      {quality.confirmPercent !== null ? <Meter label={label(t('sq.meter.confirm'))} value={quality.confirmPercent} limit={thresholds.confirmPercent} /> : null}
    </div>
  );
}

interface RowView {
  row: SellerQualityRow;
  quality: RowQuality;
  since: string;
}

function rowsOf(t: Translate, data: SellerQuality, now: number): RowView[] {
  const today = tashkentDate(now);
  const dayOf = (iso: string) => tashkentDate(Date.parse(iso));
  return data.items.map((row) => ({
    row,
    quality: rowQuality(row, data.thresholds),
    since: leadsSince(t, row, data.thresholds.windowDays, today, dayOf),
  }));
}

function QualityTable({ rows, thresholds }: { rows: RowView[]; thresholds: QualityThresholds }) {
  const { t } = useTranslation();
  const below = rows.filter((item) => item.quality.state === 'below');
  return (
    <>
      <div className={styles.tableWrap}>
        <table className={styles.table} data-testid="sq-quality-table">
          <caption>{t('sq.quality.caption')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('sq.col.page')}</th>
              <th scope="col" data-num>{t('sq.col.leads')}</th>
              <th scope="col" data-num>{t('sq.col.valid')}</th>
              <th scope="col" data-num>{t('sq.col.confirm')}</th>
              <th scope="col" data-num>{t('sq.col.sales')}</th>
              <th scope="col">{t('sq.col.state')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ row, quality, since }) => (
              <tr key={row.streamId} data-testid={`sq-quality-${row.code}`}>
                <td>
                  <span className={styles.stack}>
                    <span className={styles.strong}>{row.code}</span>
                    <span className={styles.sub}>{row.productName}</span>
                  </span>
                </td>
                <td data-num>
                  <span className={styles.stack} data-num>
                    <span className={styles.strong}>{row.leads}</span>
                    <span className={styles.sub}>{since}</span>
                  </span>
                </td>
                <td data-num><Rate value={row.leads ? quality.validPercent : null} part={row.valid} whole={row.leads} low={quality.validBelow} /></td>
                <td data-num><Rate value={row.valid ? quality.confirmPercent : null} part={row.confirmed} whole={row.valid} low={quality.confirmBelow} /></td>
                <td data-num><Rate value={quality.salesPercent} part={row.delivered} whole={row.delivered + row.refused} low={false} /></td>
                <td><StateBadge quality={quality} thresholds={thresholds} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {below.map(({ row, quality }) => <Meters key={row.streamId} quality={quality} thresholds={thresholds} code={row.code} prefix={below.length > 1} />)}
    </>
  );
}

/** Telefon (sotuvchi-sifat-choralar.mobil): baholangan sahifa — karta va shkala; baholanmagan — ixcham qator. */
function QualityPhone({ rows, thresholds }: { rows: RowView[]; thresholds: QualityThresholds }) {
  const { t } = useTranslation();
  return (
    <ul className={styles.qualityList} data-testid="sq-quality-list">
      {rows.map(({ row, quality, since }) => {
        if (quality.state === 'noLeads' || quality.state === 'notRated') {
          const line = quality.state === 'noLeads'
            ? [t('sq.leads.none'), since].join(' — ')
            : `${t('sq.leads.count', { count: row.leads })} · ${t('sq.state.notRated', { min: thresholds.minLeads })}`;
          return (
            <li key={row.streamId} className={styles.qualityItem} data-compact data-testid={`sq-quality-${row.code}`}>
              <span className={styles.sub}>{row.code}</span>
              <span className={styles.strong}>{line}</span>
            </li>
          );
        }
        return (
          <li key={row.streamId} className={styles.qualityItem} data-testid={`sq-quality-${row.code}`}>
            <span className={styles.itemHead}>
              <span className={styles.itemTitle}>{row.code} · {row.productName}</span>
              <StateBadge quality={quality} thresholds={thresholds} />
            </span>
            <dl className={styles.dl}>
              <div><dt>{t('sq.col.leads')}</dt><dd>{row.leads} · {since}</dd></div>
              <div><dt>{t('sq.col.valid')}</dt><dd><Rate value={quality.validPercent} part={row.valid} whole={row.leads} low={quality.validBelow} /></dd></div>
              <div><dt>{t('sq.col.confirm')}</dt><dd><Rate value={row.valid ? quality.confirmPercent : null} part={row.confirmed} whole={row.valid} low={quality.confirmBelow} /></dd></div>
              <div><dt>{t('sq.col.sales')}</dt><dd><Rate value={quality.salesPercent} part={row.delivered} whole={row.delivered + row.refused} low={false} /></dd></div>
            </dl>
            {quality.state === 'below' ? <Meters quality={quality} thresholds={thresholds} code={row.code} prefix={false} /> : null}
          </li>
        );
      })}
    </ul>
  );
}

/** «Sahifalaringiz sifati»: har sahifa — lidlar, yaroqli, tasdiq, sotilish va holat; past sahifa uchun shkala. */
export function QualityCard({ phone, loading, error, onRetry, data, now }: QualityCardProps) {
  const { t } = useTranslation();
  const thresholds = data?.quality.thresholds;
  const lastCheck = data?.quality.lastCheckAt ? tashkentClock(Date.parse(data.quality.lastCheckAt)) : null;
  const subtitle = !data ? null
    : lastCheck ? t(phone ? 'sq.quality.checkShort' : 'sq.quality.check', { time: lastCheck })
      : t('sq.quality.window', { days: data.quality.thresholds.windowDays });
  let body;
  if (error && !data) body = <CardError onRetry={onRetry} testId="sq-quality-error" />;
  else if (loading || !data || !thresholds) body = <CardSkeleton />;
  else if (!data.quality.items.length) body = <p className={styles.muted}>{t('sq.quality.empty')}</p>;
  else {
    const rows = rowsOf(t, data.quality, now);
    body = (
      <Fragment>
        {phone ? <QualityPhone rows={rows} thresholds={thresholds} /> : <QualityTable rows={rows} thresholds={thresholds} />}
        <p className={styles.muted}>{t('sq.quality.foot', { min: thresholds.minLeads, valid: thresholds.validPercent, confirm: thresholds.confirmPercent })}</p>
      </Fragment>
    );
  }
  return (
    <section className={styles.card} aria-labelledby="sq-quality" data-testid="sq-quality" data-source={data?.source}>
      <div className={styles.cardHead}>
        <div className={styles.cardTitle}>
          <h2 id="sq-quality">{t('sq.quality.title')}</h2>
          {subtitle ? <span data-testid="sq-quality-check">{subtitle}</span> : null}
        </div>
        {phone || !data ? null : <Link className={styles.headLink} to="/affiliate/stats">{t('sq.quality.stats')}<ChevronRight aria-hidden /></Link>}
      </div>
      {body}
    </section>
  );
}
