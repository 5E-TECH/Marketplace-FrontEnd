import { Ban, Check, ChevronRight, CirclePause, CirclePlay, Ellipsis, ExternalLink, LogIn, Lock, LockOpen, Phone, TriangleAlert, Unlock, UserX } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useAppSelector } from '../../app/store/hooks';
import { useAffiliateMetricsQuery } from '../../features/adminMetrics/api/metricsQueries';
import { rangeText } from '../../features/adminMetrics/lib/period';
import { usePeriod } from '../../features/adminMetrics/lib/usePeriod';
import { MetricsError } from '../../features/adminMetrics/ui/MetricsParts';
import { SellerNotFoundError } from '../../features/adminSellers/api/sellersApi';
import { useSellerProfileQuery } from '../../features/adminSellers/api/sellersQueries';
import { maskSellerPhone, statsFromMetrics } from '../../features/adminSellers/lib/sellerRules';
import type { SellerProfile, SellerStats, SellerStream } from '../../features/adminSellers/model/sellerTypes';
import { SelfEmployedBadge, SellerStatusBadge } from '../../features/adminSellers/ui/SellerBadges';
import { SellerDialogs, type SellerDialogState, type SellerSubject } from '../../features/adminSellers/ui/SellerDialogs';
import type { StreamAction } from '../../features/adminSellers/ui/StreamsTable';
import { FraudErrorBlock } from '../../features/adminFraud/ui/FraudStates';
import { selectAuthUser } from '../../features/auth/model/authSlice';
import { Avatar } from '../../features/staff/ui/StaffBadges';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { shortPersonName } from '../../shared/lib/personName';
import { tashkentDateTime, tashkentDay } from '../../shared/lib/tashkentTime';
import { Dialog } from '../../shared/ui/Dialog/Dialog';
import { usePageBack, usePageTitle } from '../../shared/ui/PageHeader/pageTitle';
import { ActionsBlock, AuditBlock, BalanceBlock, KeysBlock, LeadsBlock, ProfileBlock, ResultsBlock, StreamsBlock } from './components/SellerBlocks';
import styles from './AdminSellerPage.module.css';

type Translate = ReturnType<typeof useTranslation>['t'];
type HeaderAction = 'warn' | 'hold' | 'release' | 'block' | 'unblock' | 'impersonate';

const STEPS = [
  { key: 'sel.ladder.step1', status: 'WARNING' },
  { key: 'sel.ladder.step2', status: 'HOLD' },
  { key: 'sel.ladder.step3', status: 'BLOCKED' },
] as const;

function nowText(profile: SellerProfile, t: Translate): string {
  if (profile.status === 'WARNING') return t('sel.ladder.now1');
  if (profile.status === 'HOLD') return t('sel.ladder.now2');
  if (profile.status === 'BLOCKED') return t('sel.ladder.now3');
  return t('sel.ladder.none');
}

/** «Jazo zinasi» (TZ 7): uch qadam, joriy qadam belgilangan, o'ngda «Hozir: …». */
function Ladder({ profile }: { profile: SellerProfile }) {
  const { t } = useTranslation();
  return (
    <div className={styles.ladder} data-testid="seller-ladder">
      <span className={styles.ladderLabel}>{t('sel.ladder.title')}</span>
      <ol>
        {STEPS.map((step, index) => {
          const current = profile.status === step.status;
          return (
            <li key={step.key} data-current={current || undefined}>
              <span className={styles.stepNo} aria-hidden>{current ? <Check /> : index + 1}</span>
              <span>{t(step.key)}</span>
              {index < STEPS.length - 1 ? <ChevronRight className={styles.stepArrow} aria-hidden /> : null}
            </li>
          );
        })}
      </ol>
      <span className={styles.ladderNow}>{t('sel.ladder.now')} <strong>{nowText(profile, t)}</strong></span>
    </div>
  );
}

/** Holat izohi: bloklangan yoki haqi ushlangan — kim, qachon, nega (admin-sotuvchi-karta.holatlar). */
function StateBanner({ profile }: { profile: SellerProfile }) {
  const { t } = useTranslation();
  if (profile.status === 'BLOCKED') {
    return (
      <div className={styles.stateBanner} data-tone="danger" role="note" data-testid="seller-blocked-banner">
        <UserX aria-hidden />
        <div>
          <p className={styles.stateTitle}>{profile.block?.at ? t('sel.state.blocked', { at: tashkentDateTime(profile.block.at) }) : t('sel.status.BLOCKED')}</p>
          <p>{[profile.block?.by ? shortPersonName(profile.block.by) : null, profile.block?.reason ? t('sel.state.reason', { reason: profile.block.reason }) : null].filter(Boolean).join(' · ')}{profile.block?.by || profile.block?.reason ? '. ' : ''}{t('sel.state.blockedText')}</p>
        </div>
      </div>
    );
  }
  if (profile.status === 'HOLD' && profile.sanction) {
    return (
      <div className={styles.stateBanner} data-tone="warning" role="note" data-testid="seller-hold-banner">
        <Lock aria-hidden />
        <div>
          <p className={styles.stateTitle}>{t('sel.state.hold', { at: tashkentDateTime(profile.sanction.since) })}</p>
          <p>{[profile.sanction.by, profile.sanction.reason].filter(Boolean).join(': ') || t('sel.state.holdText')}</p>
          <Link to="/admin/fraud/fees" className={styles.stateLink}>{t('sel.state.openFraud')}</Link>
        </div>
      </div>
    );
  }
  return null;
}

function Header({ profile, superadmin, phone, tablet, onAction }: { profile: SellerProfile; superadmin: boolean; phone: boolean; tablet: boolean; onAction: (action: HeaderAction) => void }) {
  const { t } = useTranslation();
  const [sheet, setSheet] = useState(false);
  const blocked = profile.status === 'BLOCKED';
  const held = profile.status === 'HOLD';
  const name = shortPersonName(profile.name);
  const actions: Array<{ key: HeaderAction; label: string; icon: typeof Ban; tone?: 'danger' | 'primary' }> = blocked
    ? [{ key: 'unblock', label: t('sel.act.unblock'), icon: Unlock, tone: 'primary' }]
    : [
      ...(held ? [] : [{ key: 'warn' as const, label: t('sel.act.warn'), icon: TriangleAlert }]),
      held ? { key: 'release' as const, label: t('sel.act.release'), icon: LockOpen } : { key: 'hold' as const, label: t('sel.act.hold'), icon: Lock },
      { key: 'block' as const, label: t('sel.act.block'), icon: Ban, tone: 'danger' as const },
    ];
  const canImpersonate = superadmin && !blocked;
  // Telefonda raqam alohida qatorda (admin-sotuvchi-karta.mobil); hamma joyda niqoblangan (mezon 5).
  const sub = [t('sel.head.role'), t('sel.head.registered', { date: tashkentDay(profile.createdAt) }), ...(phone ? [] : [maskSellerPhone(profile.phone)])].join(' · ');
  const run = (key: HeaderAction) => { setSheet(false); window.setTimeout(() => onAction(key)); };
  const moreButton = (
    <button type="button" className={tablet ? `${styles.button} ${styles.moreButton}` : styles.iconButton} aria-label={t('sel.head.more', { name })} title={t('sel.head.more', { name })} onClick={() => setSheet(true)} data-testid="seller-actions-sheet">
      <Ellipsis aria-hidden />
    </button>
  );
  return (
    <section className={styles.head} aria-label={t('sel.head.aria')} data-testid="seller-header">
      <div className={styles.headTop}>
        <Avatar name={profile.name} size={48} tone="dark" />
        <div className={styles.headText}>
          <div className={styles.headName}>
            <h1>{profile.name}</h1>
            {phone ? null : <><SellerStatusBadge status={profile.status} /><SelfEmployedBadge value={profile.selfEmployed} full /></>}
          </div>
          <p>{sub}</p>
        </div>
        {phone ? moreButton : tablet ? null : (
          <div className={styles.headActions}>
            {actions.map((action) => (
              <button key={action.key} type="button" className={styles.button} data-tone={action.tone} onClick={() => onAction(action.key)} data-testid={`seller-action-${action.key}`}>
                <action.icon aria-hidden />
                {action.label}
              </button>
            ))}
            {canImpersonate ? (
              <button type="button" className={styles.iconButton} aria-label={t('sel.act.impersonate')} title={t('sel.act.impersonate')} onClick={() => onAction('impersonate')}>
                <LogIn aria-hidden />
              </button>
            ) : null}
          </div>
        )}
      </div>
      {tablet ? (
        // Planshet (admin-sotuvchi-karta.planshet): amallar ikkinchi qatorda, «Bloklash» — ⋯ varag'ida.
        <div className={styles.headActionsRow}>
          {actions.filter((action) => action.tone !== 'danger').map((action) => (
            <button key={action.key} type="button" className={styles.button} data-tone={action.tone} onClick={() => onAction(action.key)} data-testid={`seller-action-${action.key}`}>
              <action.icon aria-hidden />
              {action.label}
            </button>
          ))}
          {actions.some((action) => action.tone === 'danger') || canImpersonate ? moreButton : null}
        </div>
      ) : null}
      {phone ? (
        <>
          <div className={styles.headBadges}><SellerStatusBadge status={profile.status} /><SelfEmployedBadge value={profile.selfEmployed} full /></div>
          <p className={styles.headPhone}><Phone aria-hidden />{maskSellerPhone(profile.phone)}</p>
        </>
      ) : null}
      <StateBanner profile={profile} />
      <Ladder profile={profile} />
      <Dialog open={sheet} onClose={() => setSheet(false)} title={t('sel.head.sheet', { name })} description={t('sel.head.sheetSub')} icon={<Ellipsis />} tone="neutral">
        <div className={styles.sheetList}>
          {[...actions.filter((action) => action.tone !== 'danger'), ...(canImpersonate ? [{ key: 'impersonate' as const, label: t('sel.act.impersonate'), icon: LogIn, tone: undefined }] : []), ...actions.filter((action) => action.tone === 'danger')].map((action) => (
            <button key={action.key} type="button" className={styles.sheetItem} data-tone={action.tone} onClick={() => run(action.key)}>
              <action.icon aria-hidden />
              {action.label}
            </button>
          ))}
        </div>
      </Dialog>
    </section>
  );
}

/** Telefon: sahifa kartasi bosilganda — amallar varag'i (admin-sotuvchi-karta.mobil «Sahifa kartasi»). */
function StreamSheet({ stream, onAction, onClose }: { stream: SellerStream | null; onAction: (stream: SellerStream, action: StreamAction) => void; onClose: () => void }) {
  const { t } = useTranslation();
  if (!stream) return null;
  const run = (action: StreamAction) => { onClose(); window.setTimeout(() => onAction(stream, action)); };
  return (
    <Dialog open onClose={onClose} title={t('sel.stream.sheet', { code: stream.code })} description={t('sel.stream.result', { clicks: stream.clicks, leads: stream.leads, sales: stream.sales })} icon={<Ellipsis />} tone="neutral">
      <div className={styles.sheetList}>
        {stream.link ? <button type="button" className={styles.sheetItem} onClick={() => run('open')}><ExternalLink aria-hidden />{t('sel.stream.open')}</button> : null}
        {stream.status === 'STOPPED'
          ? <button type="button" className={styles.sheetItem} onClick={() => run('resume')}><CirclePlay aria-hidden />{t('sel.stream.resume')}</button>
          : <button type="button" className={styles.sheetItem} onClick={() => run('pause')}><CirclePause aria-hidden />{t('sel.stream.pause')}</button>}
      </div>
    </Dialog>
  );
}

/**
 * Sotuvchi kartasi (FE-35; admin-sotuvchi-karta №151): sarlavha va jazo zinasi, natija (FE-22 bilan bir manba), lidlar,
 * balans (BE-22), sahifalar, lid API kalitlari, audit, profil va choralar. Har blok o'z manbasidan; server bermagan
 * qism blok o'rnida halol izoh bilan qoladi.
 */
export default function AdminSellerPage() {
  const { t } = useTranslation();
  const { sellerId = '' } = useParams();
  const location = useLocation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  // Ikki ustun (asosiy + 360 px) 1400 px dan; torroqda — planshet tartibi, jadvallar sig'adi.
  const wide = !useMediaQuery('(max-width: 1399.98px)');
  const auth = useAppSelector(selectAuthUser);
  const { period, today, setPeriod } = usePeriod('last7');
  const profile = useSellerProfileQuery(sellerId);
  const metrics = useAffiliateMetricsQuery({ from: period.from, to: period.to });
  const [dialog, setDialog] = useState<SellerDialogState | null>(null);
  const [streamSheet, setStreamSheet] = useState<SellerStream | null>(null);
  const data = profile.data;
  usePageTitle(data ? shortPersonName(data.name) : t('sel.card.title'));
  usePageBack({ path: '/admin/sellers', label: t('sel.title') });

  // «#sahifalar» (ro'yxat menyusidagi «Sahifani to‘xtatish») — karta yuklangach o'sha blokka.
  useEffect(() => {
    if (!data || !location.hash) return;
    document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [data, location.hash]);

  const row = metrics.data?.metrics.rows.find((item) => String(item.key) === sellerId) ?? null;
  const stats: SellerStats | null = metrics.data ? statsFromMetrics(row) : null;
  const range = rangeText(period.from, period.to);

  if (profile.isError && !data) {
    const notFound = profile.error instanceof SellerNotFoundError;
    return (
      <div className={styles.page}>
        <section className={styles.block}>
          {notFound ? (
            <div className={styles.emptyBox} data-testid="seller-not-found">
              <UserX aria-hidden />
              <div><strong>{t('sel.card.notFound')}</strong><p>{t('sel.card.notFoundText')}</p><Link to="/admin/sellers" className={styles.link}>{t('sel.card.back')}</Link></div>
            </div>
          ) : <FraudErrorBlock title={t('sel.card.error')} text={t('sel.error.text')} error={profile.error} onRetry={() => void profile.refetch()} retrying={profile.isFetching} size="large" />}
        </section>
      </div>
    );
  }
  if (!data) return <div className={styles.page}><section className={styles.block}><div className={styles.skeleton}><span /><span /><span /></div></section></div>;

  const subject: SellerSubject = { id: data.id, name: data.name, status: data.status, streams: null, balance: data.balance, stats, sanction: data.sanction, block: data.block, range };
  const onHeader = (action: HeaderAction) => setDialog({ kind: action, seller: subject });
  const onStream = (stream: SellerStream, action: StreamAction) => {
    if (action === 'open') {
      if (stream.link) window.open(stream.link, '_blank', 'noopener');
      return;
    }
    setDialog({ kind: action, stream });
  };

  const results = (
    <ResultsBlock
      stats={stats}
      period={period}
      today={today}
      onPeriod={setPeriod}
      updatedAt={metrics.dataUpdatedAt}
      loading={!metrics.data && !metrics.isError}
      error={metrics.isError && !metrics.data ? <MetricsError error={metrics.error} onRetry={() => void metrics.refetch()} /> : null}
      createdAt={data.createdAt}
    />
  );
  const leads = <LeadsBlock sellerId={sellerId} period={period} phone={phone} />;
  const balance = <BalanceBlock profile={data} stats={stats} profileUpdatedAt={profile.dataUpdatedAt} phone={phone} />;
  const streams = <StreamsBlock sellerId={sellerId} period={period} phone={phone} tablet={!phone && !wide} onAction={onStream} onSelect={setStreamSheet} />;
  const keys = <KeysBlock sellerId={sellerId} phone={phone} onRevoke={(apiKey) => setDialog({ kind: 'revoke', seller: subject, apiKey })} />;
  const audit = <AuditBlock sellerId={sellerId} />;
  const profileBlock = <ProfileBlock profile={data} />;
  const actions = <ActionsBlock sellerId={sellerId} />;

  const columns = (left: ReactNode, right: ReactNode) => (
    <div className={styles.columns}>
      <div className={styles.main}>{left}</div>
      <div className={styles.side}>{right}</div>
    </div>
  );

  return (
    <div className={styles.page} data-layout={phone ? 'phone' : wide ? 'desktop' : 'tablet'} data-testid="seller-card">
      <Header profile={data} superadmin={auth?.role === 'SUPERADMIN'} phone={phone} tablet={!phone && !wide} onAction={onHeader} />
      {wide ? (
        <>
          {columns(<>{results}{leads}</>, balance)}
          {streams}
          {columns(<>{keys}{audit}</>, <>{profileBlock}{actions}</>)}
        </>
      ) : (
        <>
          {results}
          {balance}
          {leads}
          {streams}
          {actions}
          {profileBlock}
          {keys}
          {audit}
        </>
      )}
      <StreamSheet stream={streamSheet} onAction={onStream} onClose={() => setStreamSheet(null)} />
      <SellerDialogs state={dialog} onClose={() => setDialog(null)} returnTo={`/admin/sellers/${encodeURIComponent(sellerId)}`} />
    </div>
  );
}
