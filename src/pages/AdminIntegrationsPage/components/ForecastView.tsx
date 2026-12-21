import { App } from 'antd';
import { CalendarClock, CircleAlert, CircleCheck, CircleX, Clock, History, Send, TrendingUp } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { SENDS_PAGE, useElchiForecastQuery, useForecastSendsQuery, useSendForecastMutation } from '../../../features/elchiForecast/api/forecastApi';
import { busiestRegion, canResend, dailyAverage, sendState, shortDay, weekdayOf, type SendState } from '../../../features/elchiForecast/lib/forecastRules';
import type { ElchiForecast, ForecastSend, ForecastSendStatus } from '../../../features/elchiForecast/model/forecastTypes';
import { getApiErrorMessage, getApiErrorStatus } from '../../../shared/api/apiError';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortOptionalName } from '../../../shared/lib/personName';
import { tashkentClock, tashkentDate, tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { Dialog, DialogCancel, DialogHint, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import styles from '../AdminIntegrationsPage.module.css';
import fc from './Forecast.module.css';
import { CardHead, EmptyBlock, RowsSkeleton } from './parts';

type T = ReturnType<typeof useTranslation>['t'];

const STATE_TONE: Record<SendState, 'success' | 'danger' | 'warning' | 'neutral'> = {
  sent: 'success', failed: 'danger', pending: 'warning', waiting: 'neutral', late: 'warning', none: 'neutral',
};
const STATE_ICON: Record<SendState, typeof CircleCheck> = {
  sent: CircleCheck, failed: CircleX, pending: Clock, waiting: CalendarClock, late: CircleAlert, none: CalendarClock,
};
const SEND_TONE: Record<ForecastSendStatus, 'success' | 'danger' | 'warning'> = { SENT: 'success', FAILED: 'danger', PENDING: 'warning' };
const SEND_ICON: Record<ForecastSendStatus, typeof CircleCheck> = { SENT: CircleCheck, FAILED: CircleX, PENDING: Clock };

const weekday = (t: T, day: string) => t(`efc.wd.${String(weekdayOf(day))}` as TranslationKey);
const dayLabel = (t: T, day: string) => `${weekday(t, day)} ${shortDay(day)}`;

/**
 * «Elchi prognozi» (ELC-7, №192 admin-elchi-prognoz; Integratsiyalar bo'limi): viloyatlar bo'yicha kunlik posilkalar
 * (ertadan 7 kun), bugungi yuborish holati (yuborildi yoki xato), «Qayta yuborish» va «Yuborish tarixi» oynasi.
 * Prognoz va kunlik yuborish — serverda (taklif API); 404 — server hali bermaydi, soxta raqam ko'rsatilmaydi.
 */
export function ForecastView({ phone, now }: { phone: boolean; now: number }) {
  const { t } = useTranslation();
  const query = useElchiForecastQuery();
  const [history, setHistory] = useState(false);
  const [sending, setSending] = useState(false);

  if (query.isError && !query.data) {
    const forbidden = getApiErrorStatus(query.error) === 403;
    return (
      <section className={styles.card} aria-labelledby="efc-title" data-testid="forecast-error">
        <CardHead id="efc-title" title={t('efc.title')} />
        <LoadError
          error={query.error}
          onRetry={() => void query.refetch()}
          variant="block"
          heading={forbidden ? t('efc.forbidden') : t('efc.loadError')}
          body={forbidden ? t('efc.forbiddenText') : t('efc.loadErrorText')}
        />
      </section>
    );
  }
  if (query.isPending) return <section className={styles.card} aria-busy="true" data-testid="forecast-loading"><RowsSkeleton rows={6} /></section>;
  if (!query.data.available) {
    return (
      <section className={styles.card} aria-labelledby="efc-title" data-testid="forecast-missing">
        <CardHead id="efc-title" title={t('efc.title')} />
        <EmptyBlock icon={<TrendingUp />} title={t('efc.missingTitle')} text={t('efc.missingText')} />
      </section>
    );
  }

  const forecast = query.data.data;
  const state = sendState(forecast.lastSend, forecast.schedule.time, now);
  return (
    <>
      <ForecastKpis forecast={forecast} state={state} now={now} t={t} />
      <SendBanner forecast={forecast} state={state} t={t} onSend={() => setSending(true)} onHistory={() => setHistory(true)} />
      <section className={styles.card} aria-labelledby="efc-title" data-testid="forecast-card">
        <CardHead
          id="efc-title"
          title={t('efc.title')}
          sub={forecast.dates.length ? t('efc.sub', { from: shortDay(forecast.dates[0]), to: shortDay(forecast.dates[forecast.dates.length - 1]), at: tashkentDateTime(forecast.generatedAt) }) : null}
          tools={(
            <>
              <button type="button" className={styles.button} aria-haspopup="dialog" onClick={() => setHistory(true)} data-testid="forecast-history-open"><History aria-hidden />{t('efc.history')}</button>
              <button type="button" className={styles.button} aria-haspopup="dialog" onClick={() => setSending(true)} disabled={state === 'pending'} data-testid="forecast-send-open"><Send aria-hidden />{t('efc.sendNow')}</button>
            </>
          )}
        />
        {forecast.regions.length === 0 ? (
          <EmptyBlock icon={<TrendingUp />} title={t('efc.emptyTitle')} text={t('efc.emptyText')} testId="forecast-empty" />
        ) : phone ? <RegionList forecast={forecast} t={t} /> : <RegionTable forecast={forecast} t={t} />}
        <p className={styles.note}><CalendarClock aria-hidden />{t('efc.scheduleNote', { time: forecast.schedule.time, count: forecast.schedule.recipients })}</p>
      </section>
      {history ? <HistoryDialog phone={phone} onClose={() => setHistory(false)} /> : null}
      {sending ? <SendDialog forecast={forecast} phone={phone} onClose={() => setSending(false)} /> : null}
    </>
  );
}

/** KPI: yuborish holati, ertaga, 7 kun jami, eng band viloyat. */
function ForecastKpis({ forecast, state, now, t }: { forecast: ElchiForecast; state: SendState; now: number; t: T }) {
  const Icon = STATE_ICON[state];
  const last = forecast.lastSend;
  const stateSub = state === 'sent' && last?.sentAt ? t('efc.kpi.sentAt', { time: tashkentClock(new Date(last.sentAt)), count: last.total })
    // Xato kechagi (yoki undan oldingi) yuborishda bo'lsa — kun ham yoziladi («15.12, 18:00 dan beri»).
    : state === 'failed' && last ? t('efc.kpi.failedAt', { time: last.day === tashkentDate(now) ? tashkentClock(new Date(last.createdAt)) : `${shortDay(last.day)}, ${tashkentClock(new Date(last.createdAt))}`, count: last.attempts })
      : state === 'waiting' ? t('efc.kpi.waitingAt', { time: forecast.schedule.time })
        : state === 'late' ? t('efc.kpi.lateAt', { time: forecast.schedule.time })
          : state === 'pending' ? t('efc.kpi.pendingSub')
            : t('efc.kpi.noneSub', { time: forecast.schedule.time });
  const busiest = busiestRegion(forecast.regions);
  const tomorrow = forecast.dates[0];
  return (
    <div className={styles.kpis}>
      <div className={styles.kpi} data-tone={state === 'failed' ? 'danger' : undefined} data-testid="forecast-kpi-send" data-state={state}>
        <span className={styles.kpiLabel}>{t('efc.kpi.send')}</span>
        <span className={fc.stateValue} data-tone={STATE_TONE[state]}><Icon aria-hidden />{t(`efc.state.${state}` as TranslationKey)}</span>
        <span className={styles.kpiSub}>{stateSub}</span>
      </div>
      <div className={styles.kpi} data-testid="forecast-kpi-tomorrow">
        <span className={styles.kpiLabel}>{t('efc.kpi.tomorrow')}</span>
        <span className={styles.kpiValue}>{forecast.totals[0] ?? '—'}<span className={styles.kpiUnit}>{' '}{t('efc.unit')}</span></span>
        <span className={styles.kpiSub}>{tomorrow ? dayLabel(t, tomorrow) : '—'}</span>
      </div>
      <div className={styles.kpi} data-testid="forecast-kpi-week">
        <span className={styles.kpiLabel}>{t('efc.kpi.week', { count: forecast.dates.length })}</span>
        <span className={styles.kpiValue}>{forecast.total}<span className={styles.kpiUnit}>{' '}{t('efc.unit')}</span></span>
        <span className={styles.kpiSub}>{t('efc.kpi.average', { count: dailyAverage(forecast) })}</span>
      </div>
      <div className={styles.kpi} data-testid="forecast-kpi-region">
        <span className={styles.kpiLabel}>{t('efc.kpi.region')}</span>
        <span className={fc.regionValue}>{busiest?.name ?? '—'}</span>
        <span className={styles.kpiSub}>{busiest ? t('efc.kpi.regionSub', { count: busiest.total, share: forecast.total ? Math.round((busiest.total / forecast.total) * 100) : 0 }) : '—'}</span>
      </div>
    </div>
  );
}

/** Xato yoki kechikkan yuborish — qizil/sariq banner, «Qayta yuborish» va tarix. */
function SendBanner({ forecast, state, t, onSend, onHistory }: { forecast: ElchiForecast; state: SendState; t: T; onSend: () => void; onHistory: () => void }) {
  if (!canResend(state) || state === 'none') return null;
  const last = forecast.lastSend;
  const failed = state === 'failed';
  return (
    <section className={styles.banner} data-tone={failed ? undefined : 'warning'} role="alert" aria-labelledby="efc-banner-h" data-testid="forecast-banner" data-state={state}>
      <span className={styles.bannerIcon} aria-hidden>{failed ? <CircleX /> : <CircleAlert />}</span>
      <div className={styles.bannerBody}>
        <strong id="efc-banner-h">{failed ? t('efc.banner.failed', { day: last ? shortDay(last.day) : '—' }) : t('efc.banner.late', { time: forecast.schedule.time })}</strong>
        {failed && last?.error ? <p data-testid="forecast-banner-error">{t('efc.banner.error', { error: last.error, count: last.attempts })}</p> : null}
        <p>{t('efc.banner.text')}</p>
        <div className={styles.bannerActions}>
          <button type="button" className={`${styles.button} ${styles.primary}`} aria-haspopup="dialog" onClick={onSend} data-testid="forecast-resend"><Send aria-hidden />{t('efc.resend')}</button>
          <button type="button" className={styles.link} aria-haspopup="dialog" onClick={onHistory}>{t('efc.history')}</button>
        </div>
      </div>
    </section>
  );
}

function RegionTable({ forecast, t }: { forecast: ElchiForecast; t: T }) {
  return (
    <div className={styles.tableScroll}>
      <table className={fc.grid} data-testid="forecast-table">
        <caption className={styles.visuallyHidden}>{t('efc.caption')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('efc.colRegion')}</th>
            {forecast.dates.map((day) => (
              <th key={day} scope="col" data-weekend={weekdayOf(day) === 0 || undefined}>{weekday(t, day)}<small>{shortDay(day)}</small></th>
            ))}
            <th scope="col">{t('efc.colTotal')}</th>
          </tr>
        </thead>
        <tbody>
          {forecast.regions.map((region) => {
            const peak = Math.max(...region.parcels);
            return (
              <tr key={region.regionCode} data-testid={`forecast-row-${region.regionCode}`}>
                <th scope="row" className={fc.regionCell}>{region.name}</th>
                {region.parcels.map((value, index) => (
                  <td key={forecast.dates[index]} className={value === peak && value > 0 ? fc.peak : undefined}>{value}</td>
                ))}
                <td>{region.total}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr data-testid="forecast-totals">
            <td>{t('efc.colTotal')}</td>
            {forecast.totals.map((value, index) => <td key={forecast.dates[index]}>{value}</td>)}
            <td>{forecast.total}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function RegionList({ forecast, t }: { forecast: ElchiForecast; t: T }) {
  return (
    <>
      <ul className={fc.regionList} aria-label={t('efc.caption')} data-testid="forecast-table">
        {forecast.regions.map((region) => (
          <li key={region.regionCode} className={fc.regionItem} data-testid={`forecast-row-${region.regionCode}`}>
            <span className={fc.regionTop}><strong>{region.name}</strong><span>{t('efc.parcels', { count: region.total })}</span></span>
            <dl className={fc.days}>
              {region.parcels.map((value, index) => (
                <div key={forecast.dates[index]}><dt>{weekday(t, forecast.dates[index])}</dt><dd>{value}</dd></div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
      <p className={fc.listTotal} data-testid="forecast-totals"><span>{t('efc.colTotal')}</span><span>{t('efc.parcels', { count: forecast.total })}</span></p>
    </>
  );
}

function SendBadge({ status, t }: { status: ForecastSendStatus; t: T }) {
  return <Badge tone={SEND_TONE[status]} icon={SEND_ICON[status]} testId="forecast-send-status">{t(`efc.status.${status}` as TranslationKey)}</Badge>;
}

const triggerText = (send: ForecastSend, t: T) => (send.trigger === 'MANUAL' ? t('efc.trigger.manual', { name: shortOptionalName(send.actorName) ?? '—' }) : t('efc.trigger.schedule'));

/** «Yuborish tarixi» — kunlik yuborish jurnali (yangisi oldin, 20 tadan). */
function HistoryDialog({ phone, onClose }: { phone: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const query = useForecastSendsQuery(page, true);
  const result = query.data;

  let body: ReactNode;
  if (query.isError && !result) body = <LoadError variant="row" error={query.error} onRetry={() => void query.refetch()} title={t('efc.historyError')} />;
  else if (!result) body = <RowsSkeleton rows={5} />;
  else if (!result.available) body = <EmptyBlock icon={<History />} title={t('efc.missingTitle')} text={t('efc.missingText')} />;
  else if (result.data.items.length === 0) body = <EmptyBlock icon={<History />} title={t('efc.historyEmpty')} />;
  else if (phone) {
    body = (
      <ul className={fc.historyList} data-testid="forecast-history-rows">
        {result.data.items.map((send) => (
          <li key={send.id} className={fc.historyItem} data-testid={`forecast-send-${send.id}`}>
            <span className={fc.historyTop}><strong>{tashkentDateTime(send.sentAt ?? send.createdAt)}</strong><SendBadge status={send.status} t={t} /></span>
            <span>{t('efc.h.forecastValue', { from: shortDay(send.forecastFrom), count: send.days })} · {t('efc.parcels', { count: send.total })}</span>
            <span className={fc.sub}>{triggerText(send, t)} · {t('efc.h.attempts', { count: send.attempts })}</span>
            {send.error ? <span className={fc.errorText}>{send.error}</span> : null}
          </li>
        ))}
      </ul>
    );
  } else {
    body = (
      <div className={styles.tableScroll}>
        <table className={fc.historyTable} data-testid="forecast-history-rows">
          <thead>
            <tr>
              <th scope="col">{t('efc.h.when')}</th>
              <th scope="col">{t('efc.h.forecast')}</th>
              <th scope="col" className={fc.right}>{t('efc.h.parcels')}</th>
              <th scope="col">{t('efc.h.status')}</th>
              <th scope="col">{t('efc.h.how')}</th>
            </tr>
          </thead>
          <tbody>
            {result.data.items.map((send) => (
              <tr key={send.id} data-testid={`forecast-send-${send.id}`}>
                <td>{tashkentDateTime(send.sentAt ?? send.createdAt)}</td>
                <td>{t('efc.h.forecastValue', { from: shortDay(send.forecastFrom), count: send.days })}<span className={fc.sub}>{t('efc.h.regions', { count: send.regions })}</span></td>
                <td className={fc.right}>{send.total}</td>
                <td>
                  <SendBadge status={send.status} t={t} />
                  {send.error ? <span className={fc.errorText}>{send.error}</span> : null}
                </td>
                <td>{triggerText(send, t)}<span className={fc.sub}>{t('efc.h.attempts', { count: send.attempts })}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  const total = result?.available ? result.data.total : 0;
  const pages = Math.max(1, Math.ceil(total / SENDS_PAGE));
  return (
    <Dialog open title={t('efc.history')} description={t('efc.historyDesc')} icon={<History />} width={760} onClose={onClose} testId="forecast-history"
      footer={<DialogCancel onClick={onClose}>{t('efc.close')}</DialogCancel>}
    >
      <div className={fc.history}>
        {body}
        {pages > 1 ? (
          <div className={fc.pager}>
            <span>{t('efc.h.page', { page, pages, total })}</span>
            <div>
              <button type="button" className={styles.button} onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1 || query.isFetching}>{t('efc.h.prev')}</button>
              <button type="button" className={styles.button} onClick={() => setPage((value) => Math.min(pages, value + 1))} disabled={page >= pages || query.isFetching}>{t('efc.h.next')}</button>
            </div>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}

/** Tasdiq: prognozni hozir Elchi jamoasiga yuborish (jadvaldan tashqari; jurnalga «Qo‘lda» bo'lib yoziladi). */
function SendDialog({ forecast, phone, onClose }: { forecast: ElchiForecast; phone: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const send = useSendForecastMutation();
  const [failure, setFailure] = useState<string | null>(null);
  const run = () => {
    setFailure(null);
    send.mutate(undefined, {
      onSuccess: (result) => {
        notification.success({
          title: result.status === 'SENT' ? t('efc.sendDone') : t('efc.sendQueued'),
          description: t('efc.sendDoneText', { count: result.total, regions: result.regions }),
          placement: phone ? 'top' : 'bottomRight',
          duration: 5,
        });
        onClose();
      },
      onError: (reason) => setFailure(getApiErrorMessage(reason)),
    });
  };
  return (
    <Dialog
      open
      title={t('efc.sendTitle')}
      description={t('efc.sendDesc', { count: forecast.schedule.recipients })}
      icon={<Send />}
      locked={send.isPending}
      onClose={onClose}
      width={520}
      testId="forecast-send-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={send.isPending}>{t('efc.cancel')}</DialogCancel>
          <DialogPrimary onClick={run} saving={send.isPending} savingLabel={t('efc.sending')} icon={<Send />}>{t('efc.sendSubmit')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.dialogBody}>
        <dl className={styles.facts}>
          <dt>{t('efc.h.forecast')}</dt>
          <dd>{forecast.dates.length ? `${dayLabel(t, forecast.dates[0])} – ${dayLabel(t, forecast.dates[forecast.dates.length - 1])}` : '—'}</dd>
          <dt>{t('efc.h.parcels')}</dt>
          <dd>{t('efc.sendTotal', { count: forecast.total, regions: forecast.regions.length })}</dd>
          <dt>{t('efc.lastSend')}</dt>
          <dd>{forecast.lastSend ? `${t(`efc.status.${forecast.lastSend.status}` as TranslationKey)} · ${tashkentDateTime(forecast.lastSend.sentAt ?? forecast.lastSend.createdAt)}` : '—'}</dd>
        </dl>
        {failure ? (
          <div className={styles.result} data-tone="danger" role="alert" data-testid="forecast-send-error">
            <CircleX aria-hidden />
            <span><strong>{t('efc.sendFailed')}</strong>{failure}</span>
          </div>
        ) : null}
        <DialogHint>{t('efc.sendHint', { time: forecast.schedule.time })}</DialogHint>
      </div>
    </Dialog>
  );
}
