import { CircleAlert, Info } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatMinutes } from '../../../shared/lib/duration';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { num } from '../lib/format';
import type { useNowView } from '../model/useNowView';
import { LiveStatus, MoreLink } from './MetricsParts';
import styles from './NowBlock.module.css';

interface NowBlockProps {
  now: ReturnType<typeof useNowView>;
  /** Qizil ro'yxat havolasi: admin — lidlar ro'yxati, nazoratchi — qizil ro'yxat. */
  redLink: string;
}

/** Admin-panel «Hozir»: qizil ro'yxat ogohlantirishi va ro'yxat (navbat, bron, rejalashtirilgan, operatorlar). */
export function NowList({ now, redLink }: NowBlockProps) {
  const { t } = useTranslation();
  const { view, updatedAt, failed } = now;
  return (
    <section className={styles.card} aria-labelledby="now-title" data-testid="now-block">
      <div className={styles.head}>
        <h2 id="now-title" className={styles.h2}>{t('dsh.now.title')}</h2>
        {updatedAt ? <span className={styles.time}>{tashkentClock(updatedAt)}</span> : null}
      </div>
      {failed ? <p className={styles.error} role="alert">{t('dsh.now.error')}</p> : null}
      {view?.red && view.red.total > 0 ? (
        <div className={styles.alert} role="alert">
          <CircleAlert aria-hidden />
          <div>
            <p className={styles.alertText}>
              <strong>{t('dsh.now.red', { count: view.red.total })}</strong> {t('dsh.now.redText', { fresh: view.red.fresh, overdue: view.red.overdue })}
            </p>
            <div className={styles.alertLink}><MoreLink to={redLink}>{t('dsh.now.openLeads')}</MoreLink></div>
          </div>
        </div>
      ) : null}
      {view ? (
        <dl className={styles.dl}>
          <Row label={t('dsh.now.queue')} value={`${num(view.queue)} ${t('dsh.unit.leads')}`} note={view.queue ? t('dsh.now.queueNote', { callbacks: view.callbacks, fresh: view.fresh }) : null} />
          <Row label={t('dsh.now.booked')} value={`${num(view.booked)} ${t('dsh.unit.leads')}`} note={view.booked ? t('dsh.now.bookedNote', { count: view.bookedOperators }) : null} />
          <Row label={t('dsh.now.scheduled')} value={t('dsh.unit.count', { count: num(view.scheduledToday) })} />
          <Row
            label={t('dsh.now.operators')}
            value={t('dsh.now.online', { count: view.online })}
            note={view.online || view.paused ? t('dsh.now.operatorsNote', { paused: view.paused, offline: view.offline }) : t('dsh.now.accountsNote', { count: view.accounts })}
          />
          <Row
            label={t('dsh.now.free')}
            value={view.online ? String(view.free) : '—'}
            note={!view.online ? t('dsh.now.noneOnline') : view.free === 0 ? t('dsh.now.allBusy') : null}
          />
        </dl>
      ) : null}
    </section>
  );
}

function Row({ label, value, note }: { label: string; value: string; note?: string | null }) {
  return (
    <div className={styles.dlRow}>
      <dt>{label}</dt>
      <dd><strong>{value}</strong>{note ? <span className={styles.note}>{note}</span> : null}</dd>
    </div>
  );
}

/** Nazoratchi-panel «Hozir»: 6 karta (qizil ro'yxat birinchi), pastda eng uzoq kutayotgan lid. */
export function NowCards({ now, redLink }: NowBlockProps) {
  const { t } = useTranslation();
  const { view, updatedAt, failed, stale } = now;
  const time = updatedAt ? tashkentClock(updatedAt) : '';
  return (
    <section className={`${styles.card} ${styles.cardWide}`} aria-labelledby="now-title" data-testid="now-block">
      <div className={styles.headWide}>
        <div className={styles.headTitle}>
          <h2 id="now-title" className={styles.h2}>{t('dsh.now.title')}</h2>
          {time ? <span className={styles.time}>{t('spn.now.time', { time })}</span> : null}
        </div>
        <LiveStatus updatedAt={updatedAt} stale={stale} />
      </div>
      {failed ? <p className={styles.error} role="alert">{t('dsh.now.error')}</p> : null}
      {view ? (
        <>
          <div className={styles.cards}>
            <div className={styles.tile} data-red data-testid="now-red">
              <span className={styles.tileLabel}>{t('spn.now.red')}</span>
              <span className={styles.tileValue}>{view.red ? num(view.red.total) : '—'}<span className={styles.tileUnit}>{' '}{t('dsh.unit.leads')}</span></span>
              {view.red ? <span className={styles.tileSub}>{t('spn.now.redSub', { fresh: view.red.fresh, overdue: view.red.overdue })}</span> : null}
              <Link to={redLink} className={styles.tileLink}>{t('spn.now.redOpen')}</Link>
            </div>
            <Tile label={t('dsh.now.queue')} value={num(view.queue)} unit={t('dsh.unit.leads')} sub={t('spn.now.queueSub', { callbacks: view.callbacks, fresh: view.fresh })} />
            <Tile label={t('dsh.now.booked')} value={num(view.booked)} unit={t('dsh.unit.leads')} sub={t('spn.now.bookedSub', { count: view.bookedOperators })} />
            <Tile label={t('spn.now.scheduled')} value={num(view.scheduledToday)} unit={t('dsh.unit.ta')} sub={t('spn.now.scheduledSub')} />
            <Tile label={t('dsh.now.operators')} value={String(view.online)} unit={t('dsh.unit.online')} sub={t('spn.now.operatorsSub', { paused: view.paused, offline: view.offline })} />
            <Tile
              label={t('dsh.now.free')}
              value={view.online ? String(view.free) : '—'}
              sub={!view.online ? t('spn.now.freeNone') : view.free === 0 ? t('spn.now.freeBusy') : t('spn.now.freeSome')}
            />
          </div>
          {view.oldest ? (
            <p className={styles.oldest}>
              <Info aria-hidden />
              <span>
                {view.oldest.position
                  ? t('spn.oldest', { lead: view.oldest.lead, duration: formatMinutes(t, view.oldest.minutes), position: view.oldest.position })
                  : t('spn.oldestNoPos', { lead: view.oldest.lead, duration: formatMinutes(t, view.oldest.minutes) })}
                {view.online && view.free === 0 ? t('spn.noFree') : null}
              </span>
            </p>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

function Tile({ label, value, unit, sub }: { label: string; value: string; unit?: string; sub: string }) {
  return (
    <div className={styles.tile}>
      <span className={styles.tileLabel}>{label}</span>
      <span className={styles.tileValue}>{value}{unit ? <span className={styles.tileUnit}>{' '}{unit}</span> : null}</span>
      <span className={styles.tileSub}>{sub}</span>
    </div>
  );
}
