import { ChevronRight, CircleMinus, CircleX } from 'lucide-react';
import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import type { StreamExtras } from '../../../features/sellerQuality/api/sellerQualityApi';
import { rowQuality, salesPercent, sinceDecision, type RowQuality } from '../../../features/sellerQuality/lib/sellerQualityLogic';
import type { QualityRules, SellerOverview, SellerStreamQuality } from '../../../features/sellerQuality/model/sellerQualityTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDate } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { leadsSince, rowBadge, type Translate } from '../model/qualityText';
import styles from '../AffiliateQualityPage.module.css';
import { CardError, CardMissing, CardSkeleton } from './CardStates';

interface QualityCardProps {
  phone: boolean;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  /** Server sahifalar sifatini bermaydi (404 — eski backend). */
  missing: boolean;
  overview: SellerOverview | null;
  /** Mahsulot nomi va sotilish (kelmasa — nomsiz, «—»). */
  extras: StreamExtras | undefined;
  now: number;
}

const clamp = (value: number) => `${Math.max(0, Math.min(100, value)).toFixed(2)}%`;

function StateBadge({ quality, thresholds }: { quality: RowQuality; thresholds: QualityRules }) {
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

function Meters({ quality, thresholds, code, prefix }: { quality: RowQuality; thresholds: QualityRules; code: string; prefix: boolean }) {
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
  row: SellerStreamQuality;
  productName: string | null;
  quality: RowQuality;
  since: string;
  delivered: number;
  refused: number;
  sales: number | null;
}

function rowsOf(t: Translate, overview: SellerOverview, extras: StreamExtras | undefined, now: number): RowView[] {
  const today = tashkentDate(now);
  const dayOf = (iso: string) => tashkentDate(Date.parse(iso));
  const { rules } = overview;
  return overview.streams.map((row) => {
    const info = extras?.streams[row.streamId];
    const sale = extras?.sales[row.code];
    const delivered = sale?.delivered ?? 0;
    const refused = sale?.refused ?? 0;
    return {
      row,
      productName: info?.productName ?? null,
      quality: rowQuality(row, rules),
      since: leadsSince(t, { decision: sinceDecision(row.from, rules.windowDays, now), from: row.from, createdAt: info?.createdAt ?? null, leads: row.leads }, rules.windowDays, today, dayOf),
      delivered,
      refused,
      sales: salesPercent(delivered, refused),
    };
  });
}

function QualityTable({ rows, thresholds }: { rows: RowView[]; thresholds: QualityRules }) {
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
            {rows.map(({ row, productName, quality, since, delivered, refused, sales }) => (
              <tr key={row.streamId} data-testid={`sq-quality-${row.code}`}>
                <td>
                  <span className={styles.stack}>
                    <span className={styles.strong}>{row.code}</span>
                    {productName ? <span className={styles.sub}>{productName}</span> : null}
                  </span>
                </td>
                <td data-num>
                  <span className={styles.stack} data-num>
                    <span className={styles.strong}>{row.leads}</span>
                    <span className={styles.sub}>{since}</span>
                  </span>
                </td>
                <td data-num><Rate value={quality.validPercent} part={row.validLeads} whole={row.leads} low={quality.validBelow} /></td>
                <td data-num><Rate value={quality.confirmPercent} part={row.confirmed} whole={row.validLeads} low={quality.confirmBelow} /></td>
                <td data-num><Rate value={sales} part={delivered} whole={delivered + refused} low={false} /></td>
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
function QualityPhone({ rows, thresholds }: { rows: RowView[]; thresholds: QualityRules }) {
  const { t } = useTranslation();
  return (
    <ul className={styles.qualityList} data-testid="sq-quality-list">
      {rows.map(({ row, productName, quality, since, delivered, refused, sales }) => {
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
              <span className={styles.itemTitle}>{[row.code, productName].filter(Boolean).join(' · ')}</span>
              <StateBadge quality={quality} thresholds={thresholds} />
            </span>
            <dl className={styles.dl}>
              <div><dt>{t('sq.col.leads')}</dt><dd>{row.leads} · {since}</dd></div>
              <div><dt>{t('sq.col.valid')}</dt><dd><Rate value={quality.validPercent} part={row.validLeads} whole={row.leads} low={quality.validBelow} /></dd></div>
              <div><dt>{t('sq.col.confirm')}</dt><dd><Rate value={quality.confirmPercent} part={row.confirmed} whole={row.validLeads} low={quality.confirmBelow} /></dd></div>
              <div><dt>{t('sq.col.sales')}</dt><dd><Rate value={sales} part={delivered} whole={delivered + refused} low={false} /></dd></div>
            </dl>
            {quality.state === 'below' ? <Meters quality={quality} thresholds={thresholds} code={row.code} prefix={false} /> : null}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * «Sahifalaringiz sifati»: har sahifa — lidlar, yaroqli, tasdiq (server `streams`, davr va baho serverniki), sotilish
 * (BE-28) va holat; past sahifa uchun shkala. Server tekshiruv vaqtini bermaydi — sarlavha ostida davr.
 */
export function QualityCard({ phone, loading, error, onRetry, missing, overview, extras, now }: QualityCardProps) {
  const { t } = useTranslation();
  const rules = overview?.rules;
  const subtitle = rules ? t('sq.quality.window', { days: rules.windowDays }) : null;
  let body;
  if (error && !overview) body = <CardError onRetry={onRetry} testId="sq-quality-error" />;
  else if (loading) body = <CardSkeleton />;
  else if (missing || !overview || !rules) body = <CardMissing text={t('sq.quality.missing')} testId="sq-quality-missing" />;
  else if (!overview.streams.length) body = <p className={styles.muted}>{t('sq.quality.empty')}</p>;
  else {
    const rows = rowsOf(t, overview, extras, now);
    body = (
      <Fragment>
        {phone ? <QualityPhone rows={rows} thresholds={rules} /> : <QualityTable rows={rows} thresholds={rules} />}
        <p className={styles.muted}>{t('sq.quality.foot', { min: rules.minLeads, valid: rules.validPercent, confirm: rules.confirmPercent })}</p>
      </Fragment>
    );
  }
  return (
    <section className={styles.card} aria-labelledby="sq-quality" data-testid="sq-quality">
      <div className={styles.cardHead}>
        <div className={styles.cardTitle}>
          <h2 id="sq-quality">{t('sq.quality.title')}</h2>
          {subtitle ? <span data-testid="sq-quality-check">{subtitle}</span> : null}
        </div>
        {phone || !overview ? null : <Link className={styles.headLink} to="/affiliate/stats">{t('sq.quality.stats')}<ChevronRight aria-hidden /></Link>}
      </div>
      {body}
    </section>
  );
}
