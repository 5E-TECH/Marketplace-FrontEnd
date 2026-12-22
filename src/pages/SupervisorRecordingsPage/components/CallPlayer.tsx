import { Archive, AudioLines, ChevronRight, CircleX, Download, EllipsisVertical, Flag, FlagOff, History, LoaderCircle, Lock, Pause, PhoneCall, Play, RefreshCw, RotateCcw, RotateCw, ShieldCheck } from 'lucide-react';
import type { KeyboardEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { getApiRequestId } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import { formatAudioTime } from '../../../shared/ui/AudioPlayer/audioTime';
import { PillSelect } from '../../../shared/ui/PillSelect/PillSelect';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import { missedReasonOf, type CallView } from '../model/callView';
import { usePlayback, type Playback } from '../model/playback';
import { WAVE_BARS } from '../model/waveform';
import { StereoWave } from './StereoWave';
import styles from './CallPlayer.module.css';

type Translate = ReturnType<typeof useTranslation>['t'];

const SPEEDS = ['0.75', '1', '1.25', '1.5', '2'] as const;
const SKIP_SECONDS = 10;
/** To'lqinni ochib bo'lmasa (eski brauzer) — tekis qator, ijro baribir ishlaydi. */
const FLAT: readonly number[] = new Array<number>(WAVE_BARS).fill(0.06);

export interface CallPlayerProps {
  view: CallView;
  /** Telefon (R1): admin amallari «⋮» varag'ida, boshqaruv markazda, vaqt va tezlik ostida. */
  phone?: boolean;
  /** «Nizoli deb belgilash» — faqat admin (BE-52: nazoratchiga 403). */
  onDispute: (view: CallView) => void;
  onMenu?: (view: CallView) => void;
  leadHref: string;
  /** Admin (admin-yozuvlar): yuklab olish va nizoni yopish, integratsiya va audit havolalari. */
  admin?: AdminPlayerActions;
}

export interface AdminPlayerActions {
  onDownload: (view: CallView) => void;
  /** Nizo belgisini olish (BE-52 `DELETE /calls/{id}/dispute`). */
  onCloseDispute: (view: CallView) => void;
  /** «Yozuv topilmadi» — «Integratsiya jurnalini ochish». */
  integrationsHref: string;
  /** «Yozuv o‘chirilgan» — «Audit yozuvini ochish». */
  auditHref: string;
}

/**
 * Pleyer (nazoratchi-yozuvlar o'ng ustun): kim, qachon, urinish, kanal, kim tugatdi; lid va natija; stereo to'lqin;
 * −10 s · ijro · +10 s · vaqt · tezlik; pastda audit, saqlash muddati va «Yuklab olish — faqat admin» (TEL-7).
 * Holatlar: yuklanmoqda, ochib bo'lmadi, tayyorlanmoqda, jonli, yozuv yo'q, saqlash muddati tugagan, nizoli.
 * Amallar faqat adminda (BE-52: nizo belgisini ADMIN, SUPERADMIN qo'yadi va oladi; nazoratchi faqat ko'radi).
 */
export function CallPlayer({ view, phone = false, onDispute, onMenu, leadHref, admin }: CallPlayerProps) {
  const { t } = useTranslation();
  const playback = usePlayback();
  const { call } = view;
  // Admin: tayyor yozuvni yuklab oladi va nizoli deb belgilaydi; nizo belgisi bo'lsa (qaysi holatda bo'lsa ham) — oladi.
  const canDownload = Boolean(admin) && view.state === 'READY';
  const canDispute = Boolean(admin) && view.state === 'READY' && !view.disputed;
  const canClear = Boolean(admin) && view.disputed;
  const hasActions = canDownload || canDispute || canClear;
  const meta = [
    tashkentDateTime(view.at),
    call.attemptNumber ? t('nrec.p.attempt', { number: call.attemptNumber }) : null,
    call.channel ? t(`nrec.p.channel.${call.channel}`) : null,
    call.endedBy && view.state !== 'LIVE' ? t(`nrec.p.ended.${call.endedBy}`) : null,
  ].filter(Boolean).join(' · ');

  let body: ReactNode;
  if (view.state === 'READY' && playback) body = <PlaybackView playback={playback} phone={phone} admin={Boolean(admin)} />;
  else if (view.state === 'LIVE') {
    body = (
      <StateBox icon={<PhoneCall />} title={t('nrec.p.live', { time: view.seconds === null ? '—' : formatAudioTime(view.seconds) })} text={t('nrec.p.liveText')}>
        <span className={styles.stage}>{t('nrec.p.stage2')}</span>
      </StateBox>
    );
  } else if (view.state === 'PENDING') {
    body = <StateBox icon={<LoaderCircle className={styles.spin} />} title={t('nrec.p.pending')} text={t('nrec.p.pendingText')} />;
  } else if (view.state === 'MISSING') {
    body = (
      <StateBox tone="danger" icon={<CircleX />} title={t('nrec.p.missing')} text={admin ? t('arec.p.missingText') : t('nrec.p.missingText')} alert>
        {admin
          ? <Link to={admin.integrationsHref} className={styles.textLink}>{t('arec.p.openIntegrations')}<ChevronRight aria-hidden /></Link>
          : <Link to={leadHref} className={styles.textLink}>{t('nrec.p.openLead')}<ChevronRight aria-hidden /></Link>}
      </StateBox>
    );
  } else if (view.state === 'EXPIRED') {
    // BE-52: muddat tugagan — tinglash ham, yuklab olish ham yo'q (server 404 `RECORDING_EXPIRED`).
    const date = view.keptUntil === null ? '—' : tashkentDay(view.keptUntil);
    body = (
      <>
        <StateBox icon={<Archive />} title={t('nrec.p.expired')} text={t('nrec.p.expiredText', { date })}>
          {admin ? <Link to={admin.auditHref} className={styles.textLink}>{t('arec.p.openAudit')}<ChevronRight aria-hidden /></Link> : null}
        </StateBox>
        <ul className={styles.notes}>
          <li><History aria-hidden /><span>{t(admin ? 'arec.p.expiredAudit' : 'nrec.p.expiredAudit')}</span></li>
        </ul>
      </>
    );
  } else {
    body = <StateBox icon={<AudioLines />} title={t('nrec.p.noTalk')} text={t('nrec.p.noTalkText', { reason: t(`nrec.row.${missedReasonOf(call)}`) })} />;
  }

  const chips = (
    <span className={styles.chips}>
      {view.result && view.state !== 'LIVE' ? <StatusBadge family="lead" code={view.result} /> : null}
      {view.disputed ? <span className={styles.disputedChip}><Flag aria-hidden />{t('nrec.p.disputed')}</span> : null}
    </span>
  );

  const metaLine = <p className={styles.meta}><strong>{call.operatorName}</strong> · {meta}</p>;
  const title = <h2 id="call-player-title" className={styles.title}>{view.title}</h2>;
  // Telefon (holatlar 17): meta to'liq kenglikda, ostida sarlavha va belgilar, o'ngda «⋮».
  const head = phone ? (
    <div className={styles.phoneHead}>
      {metaLine}
      <div className={styles.phoneTitleRow}>
        <div className={styles.phoneTitle}>
          {title}
          {(view.result && view.state !== 'LIVE') || view.disputed ? chips : null}
        </div>
        {hasActions && onMenu ? (
          <button type="button" className={styles.menuButton} aria-haspopup="dialog" aria-label={t('nrec.m.actions', { lead: view.lead })} title={t('nrec.m.actions', { lead: view.lead })} onClick={() => onMenu(view)} data-testid="call-menu">
            <EllipsisVertical aria-hidden />
          </button>
        ) : null}
      </div>
    </div>
  ) : (
    <div className={styles.head}>
      <div className={styles.headMain}>
        {metaLine}
        <div className={styles.titleRow}>{title}{chips}</div>
      </div>
      {admin && hasActions ? (
        <div className={styles.actions}>
          {canDownload ? (
            <button type="button" className={styles.secondary} aria-haspopup="dialog" onClick={() => admin.onDownload(view)} data-testid="call-download">
              <Download aria-hidden />{t('arec.p.download')}
            </button>
          ) : null}
          {canClear ? (
            <button type="button" className={styles.secondary} aria-haspopup="dialog" onClick={() => admin.onCloseDispute(view)} data-testid="call-dispute-close">
              <FlagOff aria-hidden />{t('arec.p.closeDispute')}
            </button>
          ) : canDispute ? (
            <button type="button" className={styles.secondary} aria-haspopup="dialog" onClick={() => onDispute(view)} data-testid="call-dispute">
              <Flag aria-hidden />{t('nrec.p.dispute')}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );

  return (
    <section className={styles.player} aria-labelledby="call-player-title" data-testid="call-player" data-state={view.state} data-phone={phone || undefined} data-admin={admin ? true : undefined}>
      {head}
      {body}
    </section>
  );
}

function StateBox({ icon, title, text, tone, alert = false, children }: { icon: ReactNode; title: string; text: ReactNode; tone?: 'danger'; alert?: boolean; children?: ReactNode }) {
  return (
    <div className={styles.stateBox} role={alert ? 'alert' : 'status'} data-tone={tone}>
      <span className={styles.stateIcon} aria-hidden>{icon}</span>
      <div className={styles.stateBody}>
        <p className={styles.stateTitle}>{title}</p>
        <p className={styles.stateText}>{text}</p>
        {children ? <div className={styles.stateActions}>{children}</div> : null}
      </div>
    </div>
  );
}

/** Tayyor yozuv: to'lqin, boshqaruv va izohlar; ochib bo'lmasa — xato va «Qayta urinish». */
function PlaybackView({ playback, phone, admin }: { playback: Playback; phone: boolean; admin: boolean }) {
  const { t } = useTranslation();
  const { view, current, duration, ready, playing } = playback;

  if (playback.failed) {
    const code = getApiRequestId(playback.error);
    return (
      <>
        <div className={styles.stateBox} role="alert" data-tone="danger">
          <span className={styles.stateIcon} aria-hidden><CircleX /></span>
          <div className={styles.stateBody}>
            <p className={styles.stateTitle}>{t('nrec.p.failed')}</p>
            <p className={styles.stateText}>{t('nrec.p.failedText')}{code ? <> <span className={styles.code}>{t('nrec.p.failedCode', { code })}</span></> : null}</p>
            <div className={styles.stateActions}>
              <button type="button" className={styles.secondary} data-size={phone ? 'large' : undefined} onClick={playback.retry}>
                <RefreshCw aria-hidden />{t('audio.retry')}
              </button>
            </div>
          </div>
        </div>
        <ul className={styles.notes}><li data-testid="call-audit-note"><ShieldCheck aria-hidden /><span>{t(playback.failedAfterLink ? 'nrec.p.failedAudited' : 'nrec.p.failedAudit')}</span></li></ul>
      </>
    );
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const tag = (event.target as HTMLElement).tagName;
    if (event.key === ' ' && tag !== 'BUTTON' && tag !== 'SELECT') {
      event.preventDefault();
      playback.toggle();
    }
  };
  const PlayIcon = playing ? Pause : Play;
  const playLabel = playing ? t('audio.pause') : t('audio.play');
  const timeText = t('nrec.p.of', { now: formatAudioTime(current), total: formatAudioTime(duration) });
  const kept = view.keptUntil === null ? null : tashkentDay(view.keptUntil);
  const buttons = (
    <div className={styles.buttons}>
      <button type="button" className={styles.skip} aria-label={t('audio.back')} title={t('audio.back')} disabled={!ready} onClick={() => playback.seek(current - SKIP_SECONDS)}><RotateCcw aria-hidden /></button>
      <button type="button" className={styles.play} aria-label={playLabel} title={`${playLabel} (Space)`} aria-keyshortcuts="Space" onClick={playback.toggle} data-testid="call-play"><PlayIcon aria-hidden /></button>
      <button type="button" className={styles.skip} aria-label={t('audio.forward')} title={t('audio.forward')} disabled={!ready} onClick={() => playback.seek(current + SKIP_SECONDS)}><RotateCw aria-hidden /></button>
    </div>
  );
  const timer = (
    <span className={styles.timer} role="timer" aria-label={timeText}>
      <span className={styles.timerNow}>{formatAudioTime(current)}</span>
      <span className={styles.timerTotal}>/ {formatAudioTime(duration)}</span>
    </span>
  );
  const speed = <PillSelect className={styles.speed} label={t('audio.speed')} value={playback.speed} onChange={playback.setSpeed} options={SPEEDS.map((value) => ({ value, label: `${value}×` }))} />;

  return (
    <div className={styles.playback} role="group" aria-label={view.title} onKeyDown={onKeyDown} data-testid="call-playback" data-ready={ready || undefined}>
      <StereoWave
        operator={playback.wave?.operator ?? (playback.waveFailed ? FLAT : null)}
        customer={playback.wave?.customer ?? (playback.waveFailed ? FLAT : null)}
        current={current}
        duration={duration}
        notice={view.call.notice ?? null}
        onSeek={ready ? playback.seek : null}
      />
      {playback.loading ? (
        <p className={styles.loading} role="status"><span aria-hidden />{t('audio.loading')}</p>
      ) : phone ? (
        <>
          <div className={styles.phoneButtons}>{buttons}</div>
          <div className={styles.phoneTime}>{timer}{speed}</div>
        </>
      ) : (
        <div className={styles.controls}>{buttons}{timer}{speed}</div>
      )}
      {playback.loading ? null : (
        <ul className={styles.notes}>
          {playback.auditAt || !view.disputed ? (
            <li data-testid="call-audit-note">
              <ShieldCheck aria-hidden />
              {playback.auditAt ? <span>{t('nrec.p.audited')} <strong>{tashkentClock(playback.auditAt)}</strong></span> : <span>{t('nrec.p.auditOnPlay')}</span>}
            </li>
          ) : null}
          {kept ? <li data-testid="call-kept-note"><Archive aria-hidden /><span>{keptText(t, kept, view)}</span></li> : null}
          <li><Lock aria-hidden /><span>{admin ? t('arec.p.encrypted') : view.disputed ? t('nrec.p.adminCloses') : t('nrec.p.noDownload')}</span></li>
        </ul>
      )}
    </div>
  );
}

/**
 * «<b>14.04.2027</b> gacha saqlanadi (90 kun)» yoki nizoli — «(1 yil, nizoli)» (BE-52 `retention.keepUntil`); kunlar
 * noma'lum bo'lsa — qavssiz. Sana qalin.
 */
function keptText(t: Translate, date: string, view: CallView): ReactNode {
  const marker = '\u0000';
  let text: string;
  if (view.keptByDispute) text = t('nrec.p.keptDisputed', { date: marker });
  else if (view.keepDays !== null) text = t('nrec.p.kept', { date: marker, days: view.keepDays });
  else text = t('nrec.p.keptPlain', { date: marker });
  const [before, after] = text.split(marker);
  return <>{before}<strong>{date}</strong>{after}</>;
}
