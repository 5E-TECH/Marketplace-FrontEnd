import { ChevronRight, CircleCheck, CircleMinus, CircleX, RefreshCw, TriangleAlert, type LucideIcon } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { getApiRequestId } from '../../../shared/api/apiError';
import { refetchFailingLiveQueries } from '../../../shared/api/liveQuery';
import { rich } from '../../../shared/i18n/richText';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { Badge, type BadgeTone } from '../../../shared/ui/Badge/Badge';
import type { IndicatorStatus } from '../lib/indicators';
import { DASH, num, pct } from '../lib/format';
import styles from './metrics.module.css';

const STATUS: Record<Exclude<IndicatorStatus, null>, { tone: BadgeTone; icon: LucideIcon }> = {
  ok: { tone: 'success', icon: CircleCheck },
  low: { tone: 'warning', icon: TriangleAlert },
  none: { tone: 'neutral', icon: CircleMinus },
  stage2: { tone: 'neutral', icon: CircleMinus },
  diff: { tone: 'danger', icon: CircleX },
};

/** Maqsadda · Maqsaddan past · Hali yo‘q · 2-bosqich · Farq bor (so'z doim yoziladi). */
export function StatusChip({ status }: { status: IndicatorStatus }) {
  const { t } = useTranslation();
  if (!status) return <span className={styles.muted}>{DASH}</span>;
  const { tone, icon } = STATUS[status];
  return <Badge tone={tone} icon={icon} testId="status-chip">{t(`dsh.status.${status}`)}</Badge>;
}

/** «Sotuvchilar hisoboti ›». */
export function MoreLink({ to, children, small = false }: { to: string; children: ReactNode; small?: boolean }) {
  return (
    <Link to={to} className={styles.moreLink} data-small={small || undefined}>
      {children}
      <ChevronRight aria-hidden />
    </Link>
  );
}

export interface KpiTarget {
  label: string;
  value: string;
}

interface KpiCardProps {
  label: string;
  value: ReactNode;
  unit?: string;
  sub?: ReactNode;
  targets?: readonly KpiTarget[];
  status?: IndicatorStatus;
  link?: { to: string; label: string };
  /** Nazoratchi: maqsadlar ustma-ust (6 va 12-oy), belgi pastida. */
  stacked?: boolean;
  testId?: string;
}

/** KPI kartasi (admin-panel, hisobotlar): nom, katta son, asos, maqsad va holat, hisobot havolasi. */
export function KpiCard({ label, value, unit, sub, targets, status, link, stacked = false, testId }: KpiCardProps) {
  return (
    <div className={styles.kpi} data-testid={testId}>
      <span className={styles.kpiLabel}>{label}</span>
      <span className={styles.kpiValue}>
        {value}
        {unit ? <span className={styles.kpiUnit}>{' '}{unit}</span> : null}
      </span>
      {sub ? <span className={styles.kpiSub}>{sub}</span> : null}
      {targets?.length || status !== undefined ? (
        <div className={styles.kpiTarget} data-stacked={stacked || undefined}>
          {targets?.map((target) => (
            <span key={target.label} className={styles.kpiTargetText}>
              {target.label} <strong>{target.value}</strong>
            </span>
          ))}
          {status !== undefined ? <span className={styles.kpiChip}><StatusChip status={status} /></span> : null}
        </div>
      ) : null}
      {link ? <div className={styles.kpiLink}><MoreLink to={link.to} small>{link.label}</MoreLink></div> : null}
    </div>
  );
}

/** Yuklanish: KPI kartasi skeleti (nomi ko'rinadi, son va asos — kulrang chiziq). */
export function KpiSkeleton({ label, withTarget = true }: { label: string; withTarget?: boolean }) {
  return (
    <div className={styles.kpi} aria-hidden>
      <span className={styles.kpiLabel}>{label}</span>
      <span className={styles.skeletonValue}><span /></span>
      <span className={styles.skeletonLine} />
      {withTarget ? <div className={styles.kpiTarget}><span className={styles.skeletonShort} /></div> : null}
      {withTarget ? <div className={styles.kpiLink} /> : null}
    </div>
  );
}

/** «Ko‘rsatkichlar hisoblanmoqda…». */
export function LoadingLine() {
  const { t } = useTranslation();
  return (
    <p className={styles.loadingLine} role="status">
      <span className={styles.spinner} aria-hidden />
      {t('dsh.loading')}
    </p>
  );
}

/** «Real vaqtda yangilanadi · 14:37»; aloqa uzilsa — «Oxirgi yangilanish · 14:31» (sariq). */
export function LiveStatus({ updatedAt, stale }: { updatedAt: number; stale: boolean }) {
  const { t } = useTranslation();
  if (!updatedAt) return null;
  return (
    <span className={styles.live} data-stale={stale || undefined} data-testid="live-status">
      <RefreshCw aria-hidden />
      {stale ? t('dsh.lastUpdate') : t('dsh.live')} · <strong>{tashkentClock(updatedAt)}</strong>
    </span>
  );
}

/** Eskirgan ma'lumot banneri: «Ma’lumot 14:31 dan beri yangilanmadi…» + «Yangilash». */
export function StaleBanner({ updatedAt, onRefresh }: { updatedAt: number; onRefresh?: () => void }) {
  const { t } = useTranslation();
  const time = tashkentClock(updatedAt);
  return (
    <div className={styles.stale} role="status" data-testid="stale-banner">
      <TriangleAlert aria-hidden />
      <div>
        <p className={styles.bannerText}>
          <strong>{t('dsh.stale.title', { time })}</strong> {t('dsh.stale.text', { time })}
        </p>
        <button type="button" className={styles.smallButton} onClick={onRefresh ?? refetchFailingLiveQueries}>
          <RefreshCw aria-hidden />
          {t('dsh.stale.refresh')}
        </button>
      </div>
    </div>
  );
}

/** Ko'rsatkichlar yuklanmadi (admin-panel holatlar «Xato»): «Hozir» bloki ishlashda davom etadi; jonli so'rov 60 s da o'zi qayta urinadi. */
export function MetricsError({ error, onRetry, title, text }: { error: unknown; onRetry: () => void; title?: string; text?: string }) {
  const { t } = useTranslation();
  const code = getApiRequestId(error);
  return (
    <section className={styles.card} aria-labelledby="metrics-error" data-testid="metrics-error">
      <h2 id="metrics-error" className={styles.h2}>{t('dsh.error.heading')}</h2>
      <div className={styles.errorBody} role="alert">
        <span className={styles.errorIcon} aria-hidden><CircleX /></span>
        <p className={styles.stateTitle}>{title ?? t('dsh.error.title')}</p>
        <p className={styles.stateText}>
          {text ?? t('dsh.error.text')}
          {code ? <> {rich(t('dsh.error.code'), { code: <span className={styles.code}>{code}</span> })}</> : null}
        </p>
        <button type="button" className={styles.retry} onClick={onRetry}>
          <RefreshCw aria-hidden />
          {t('dsh.error.retry')}
        </button>
      </div>
    </section>
  );
}

/** Izohdagi har gapning «Atama — ta'rif» atamasi qalin (hisobotlar pastidagi izohlar, dizayndagidek). */
export function TermText({ text }: { text: string }) {
  return (
    <>
      {text.split(/(?<=\. )/).map((sentence, index) => {
        const term = /^([^—:,.]{1,40}) — /.exec(sentence)?.[1];
        return <Fragment key={index}>{term ? <><strong className={styles.term}>{term}</strong>{sentence.slice(term.length)}</> : sentence}</Fragment>;
      })}
    </>
  );
}

/** Blok kartasi: `h2`, ostida izoh, o'ngda havola (admin-panel bo'limlari). */
export function SectionCard({ id, title, sub, action, children, className, testId }: {
  id: string;
  title: ReactNode;
  sub?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <section className={`${styles.card} ${className ?? ''}`.trim()} aria-labelledby={id} data-testid={testId}>
      <div className={styles.cardHead}>
        <div className={styles.cardTitle}>
          <h2 id={id} className={styles.h2}>{title}</h2>
          {sub ? <p className={styles.cardSub}>{sub}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Foiz va uning asosi ustma-ust: «85%» / «68 / 80» (jadval katagi). Qizil — TZ 7 chegarasidan past. */
export function RatioCell({ rate, part, whole, danger = false, large = false }: { rate: number | null; part?: number | null; whole?: number | null; danger?: boolean; large?: boolean }) {
  // Asos 0 / 0 — foiz ham, kasr ham yo'q: faqat «—» (sotuvchi.dc, lidsiz qator).
  if (rate === null && (part === null || part === undefined || whole === 0)) return <span className={styles.muted}>{DASH}</span>;
  return (
    <span className={styles.ratio} data-danger={danger || undefined} data-large={large || undefined}>
      <span className={styles.ratioMain}>{pct(rate)}</span>
      {typeof part === 'number' && typeof whole === 'number' ? <span className={styles.ratioSub}>{num(part)} / {num(whole)}</span> : null}
    </span>
  );
}

/** Taklif endpointi 404 — blok o'rnida «API kutilmoqda» izohi (blok tushib qolmaydi). */
export function PendingNote({ children, testId }: { children: ReactNode; testId?: string }) {
  const { t } = useTranslation();
  return (
    <p className={styles.pending} data-testid={testId}>
      <Badge tone="neutral" icon={CircleMinus}>{t('dsh.pending')}</Badge>
      <span>{children}</span>
    </p>
  );
}

/** Avatar bosh harflari (28 px, nazoratchi va operatorlar jadvali). */
export function Initials({ text }: { text: string }) {
  return <span className={styles.initials} aria-hidden>{text}</span>;
}
