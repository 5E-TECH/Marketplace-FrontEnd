import { App } from 'antd';
import { CalendarClock, CircleAlert, CircleCheck, CircleMinus, CircleX, Clock, History, Info, Send, TrendingUp } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { isRouteMissing, useElchiForecastQuery, useForecastDispatchesQuery, useRetryDispatchMutation } from '../../../features/elchiForecast/api/forecastApi';
import { busiestRegion, canRetry, dailyAverage, dispatchState, forecastTotal, fullDay, pendingOf, regionRows, shortDay, weekdayOf, type DispatchState, type RegionRow } from '../../../features/elchiForecast/lib/forecastRules';
import type { ElchiForecast, ForecastDispatch, ForecastDispatchPage, ForecastDispatchStatus, Maybe } from '../../../features/elchiForecast/model/forecastTypes';
import { getApiErrorMessage, getApiErrorStatus } from '../../../shared/api/apiError';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDate, tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { Dialog, DialogCancel, DialogHint, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import styles from '../AdminIntegrationsPage.module.css';
import fc from './Forecast.module.css';
import { CardHead, EmptyBlock, RowsSkeleton } from './parts';

type T = ReturnType<typeof useTranslation>['t'];

const STATE_TONE: Record<DispatchState, 'success' | 'danger' | 'warning' | 'neutral'> = {
  sent: 'success', skipped: 'neutral', pending: 'warning', failed: 'danger', waiting: 'neutral', none: 'neutral',
};
const STATE_ICON: Record<DispatchState, typeof CircleCheck> = {
  sent: CircleCheck, skipped: CircleMinus, pending: Clock, failed: CircleX, waiting: CalendarClock, none: CalendarClock,
};
const STATUS_TONE: Record<ForecastDispatchStatus, 'success' | 'danger' | 'warning' | 'neutral'> = { SENT: 'success', PENDING: 'warning', FAILED: 'danger', SKIPPED: 'neutral' };
const STATUS_ICON: Record<ForecastDispatchStatus, typeof CircleCheck> = { SENT: CircleCheck, PENDING: Clock, FAILED: CircleX, SKIPPED: CircleMinus };
/** Kanal nomi: ma'lum adapterlar tarjimada, boshqasi (EQ-06 dan keyingi haqiqiy kanal) — serverdagi nomi bilan. */
const KNOWN_CHANNELS = new Set(['off', 'stub']);

const weekday = (t: T, day: string) => t(`efc.wd.${String(weekdayOf(day))}` as TranslationKey);
const dayLabel = (t: T, day: string) => `${weekday(t, day)} ${shortDay(day)}`;
const regionLabel = (t: T, row: { regionSoato: string; regionName: string | null }) => row.regionName ?? t('efc.regionCode', { code: row.regionSoato });
const channelLabel = (t: T, channel: string) => (KNOWN_CHANNELS.has(channel) ? t(`efc.channel.${channel}` as TranslationKey) : channel);
const clockOf = (iso: string) => tashkentClock(new Date(iso));

/**
 * «Elchi prognozi» (ELC-7, №192 admin-elchi-prognoz; Integratsiyalar bo'limi): viloyatlar bo'yicha ertangi va keyingi
 * kunlar posilkalari (BE-101 `GET /admin/elchi-forecast`), oxirgi kunlik yuborish holati va «Yuborish tarixi» oynasi
 * (`GET /admin/elchi-forecast/dispatches`). Yuborilmagan (`FAILED`) kunni qo'lda qayta yuborish — taklif; server
 * bermasa oynada halol izoh. 404 — server hali bermaydi (eski backend), soxta raqam ko'rsatilmaydi.
 */
export function ForecastView({ phone, now }: { phone: boolean; now: number }) {
  const { t } = useTranslation();
  const query = useElchiForecastQuery();
  const journal = useForecastDispatchesQuery(1);
  const [history, setHistory] = useState(false);
  const [retry, setRetry] = useState<ForecastDispatch | null>(null);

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
  const rows = regionRows(forecast.days);
  const page = journal.data;
  const latest = page?.available ? (page.data.items[0] ?? null) : null;
  const state = page?.available ? dispatchState(latest, tashkentDate(now)) : null;
  const journalNote = journal.isError && !page ? t('efc.historyError') : page && !page.available ? t('efc.historyMissing') : null;
  const first = forecast.days[0];
  const last = forecast.days[forecast.days.length - 1];
  return (
    <>
      <ForecastKpis forecast={forecast} rows={rows} state={state} latest={latest} journalNote={journalNote} t={t} />
      {state && latest ? <DispatchBanner state={state} latest={latest} t={t} onRetry={() => setRetry(latest)} onHistory={() => setHistory(true)} /> : null}
      <section className={styles.card} aria-labelledby="efc-title" data-testid="forecast-card">
        <CardHead
          id="efc-title"
          title={t('efc.title')}
          sub={first ? t('efc.sub', { from: shortDay(first.date), to: shortDay(last.date), at: tashkentDateTime(forecast.generatedAt) }) : null}
          tools={<button type="button" className={styles.button} aria-haspopup="dialog" onClick={() => setHistory(true)} data-testid="forecast-history-open"><History aria-hidden />{t('efc.history')}</button>}
        />
        {rows.length === 0 ? (
          <EmptyBlock icon={<TrendingUp />} title={t('efc.emptyTitle')} text={t('efc.emptyText')} testId="forecast-empty" />
        ) : phone ? <RegionList forecast={forecast} rows={rows} t={t} /> : <RegionTable forecast={forecast} rows={rows} t={t} />}
        <p className={styles.note} data-testid="forecast-method"><Info aria-hidden />{t('efc.method', { count: forecast.weeks })}</p>
        {latest?.status === 'SKIPPED' ? <p className={styles.note} data-testid="forecast-channel-off"><CircleMinus aria-hidden />{t('efc.channelOff')}</p> : null}
      </section>
      {history ? <HistoryDialog phone={phone} onClose={() => setHistory(false)} /> : null}
      {retry ? <RetryDialog dispatch={retry} phone={phone} onClose={() => setRetry(null)} /> : null}
    </>
  );
}

/** KPI: oxirgi yuborish holati, ertaga (shundan tasdiqlangan), kunlar jami, eng band viloyat. */
function ForecastKpis({ forecast, rows, state, latest, journalNote, t }: {
  forecast: ElchiForecast; rows: RegionRow[]; state: DispatchState | null; latest: ForecastDispatch | null; journalNote: string | null; t: T;
}) {
  const Icon = state ? STATE_ICON[state] : CalendarClock;
  let stateSub: string;
  if (!state || !latest) stateSub = journalNote ?? (state === 'none' ? t('efc.kpi.noneSub') : '…');
  else if (state === 'sent') stateSub = t('efc.kpi.sentAt', { time: clockOf(latest.sentAt ?? latest.createdAt), count: latest.nextDayTotal });
  else if (state === 'skipped') stateSub = t('efc.kpi.skippedAt', { time: clockOf(latest.createdAt) });
  else if (state === 'failed') stateSub = t('efc.kpi.failedAt', { day: shortDay(latest.date), count: latest.attempts });
  else if (state === 'pending') stateSub = latest.attempts > 0 && latest.nextAttemptAt ? t('efc.kpi.retryAt', { count: latest.attempts, time: clockOf(latest.nextAttemptAt) }) : t('efc.kpi.pendingSub');
  else stateSub = t('efc.kpi.waitingSub', { day: shortDay(latest.date) });
  const total = forecastTotal(forecast);
  const busiest = busiestRegion(rows);
  const tomorrow = forecast.days[0];
  return (
    <div className={styles.kpis}>
      <div className={styles.kpi} data-tone={state === 'failed' ? 'danger' : undefined} data-testid="forecast-kpi-send" data-state={state ?? 'unknown'}>
        <span className={styles.kpiLabel}>{t('efc.kpi.send')}</span>
        <span className={fc.stateValue} data-tone={state ? STATE_TONE[state] : 'neutral'}><Icon aria-hidden />{state ? t(`efc.state.${state}` as TranslationKey) : '—'}</span>
        <span className={styles.kpiSub}>{stateSub}</span>
      </div>
      <div className={styles.kpi} data-testid="forecast-kpi-tomorrow">
        <span className={styles.kpiLabel}>{t('efc.kpi.tomorrow')}</span>
        <span className={styles.kpiValue}>{tomorrow ? tomorrow.total : '—'}<span className={styles.kpiUnit}>{' '}{t('efc.unit')}</span></span>
        <span className={styles.kpiSub}>{tomorrow ? t('efc.kpi.tomorrowSub', { day: dayLabel(t, tomorrow.date), count: pendingOf(tomorrow) }) : '—'}</span>
      </div>
      <div className={styles.kpi} data-testid="forecast-kpi-week">
        <span className={styles.kpiLabel}>{t('efc.kpi.week', { count: forecast.days.length })}</span>
        <span className={styles.kpiValue}>{total}<span className={styles.kpiUnit}>{' '}{t('efc.unit')}</span></span>
        <span className={styles.kpiSub}>{t('efc.kpi.average', { count: dailyAverage(total, forecast.days.length) })}</span>
      </div>
      <div className={styles.kpi} data-testid="forecast-kpi-region">
        <span className={styles.kpiLabel}>{t('efc.kpi.region')}</span>
        <span className={fc.regionValue}>{busiest ? regionLabel(t, busiest) : '—'}</span>
        <span className={styles.kpiSub}>{busiest ? t('efc.kpi.regionSub', { count: busiest.total, share: total ? Math.round((busiest.total / total) * 100) : 0 }) : '—'}</span>
      </div>
    </div>
  );
}

/** Yuborilmadi (urinishlar tugadi) — qizil banner va qayta yuborish; qayta urinish kutilmoqda — sariq banner. */
function DispatchBanner({ state, latest, t, onRetry, onHistory }: { state: DispatchState; latest: ForecastDispatch; t: T; onRetry: () => void; onHistory: () => void }) {
  const failed = state === 'failed';
  if (!failed && !(state === 'pending' && latest.attempts > 0)) return null;
  return (
    <section className={styles.banner} data-tone={failed ? undefined : 'warning'} role="alert" aria-labelledby="efc-banner-h" data-testid="forecast-banner" data-state={state}>
      <span className={styles.bannerIcon} aria-hidden>{failed ? <CircleX /> : <CircleAlert />}</span>
      <div className={styles.bannerBody}>
        <strong id="efc-banner-h">
          {failed ? t('efc.banner.failed', { day: fullDay(latest.date) }) : t('efc.banner.retry', { time: latest.nextAttemptAt ? clockOf(latest.nextAttemptAt) : '—' })}
        </strong>
        {latest.lastError ? <p data-testid="forecast-banner-error">{t('efc.banner.error', { error: latest.lastError, count: latest.attempts })}</p> : null}
        {failed && latest.alertedAt ? <p>{t('efc.banner.alerted', { time: tashkentDateTime(latest.alertedAt) })}</p> : null}
        <p>{failed ? t('efc.banner.text') : t('efc.banner.retryText')}</p>
        <div className={styles.bannerActions}>
          {canRetry(state) ? <button type="button" className={`${styles.button} ${styles.primary}`} aria-haspopup="dialog" onClick={onRetry} data-testid="forecast-resend"><Send aria-hidden />{t('efc.resend')}</button> : null}
          <button type="button" className={styles.link} aria-haspopup="dialog" onClick={onHistory}>{t('efc.history')}</button>
        </div>
      </div>
    </section>
  );
}

function RegionTable({ forecast, rows, t }: { forecast: ElchiForecast; rows: RegionRow[]; t: T }) {
  return (
    <div className={styles.tableScroll}>
      <table className={fc.grid} data-testid="forecast-table">
        <caption className={styles.visuallyHidden}>{t('efc.caption')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('efc.colRegion')}</th>
            {forecast.days.map((day) => (
              <th key={day.date} scope="col" data-weekend={weekdayOf(day.date) === 0 || undefined}>{weekday(t, day.date)}<small>{shortDay(day.date)}</small></th>
            ))}
            <th scope="col">{t('efc.colTotal')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const peak = Math.max(...row.cells.map((cell) => cell?.forecast ?? 0));
            return (
              <tr key={row.regionSoato} data-testid={`forecast-row-${row.regionSoato}`}>
                <th scope="row" className={fc.regionCell}>{regionLabel(t, row)}</th>
                {row.cells.map((cell, index) => (
                  <td
                    key={forecast.days[index].date}
                    className={cell && cell.forecast === peak && peak > 0 ? fc.peak : undefined}
                    title={cell ? t('efc.cellHint', { pending: cell.pending, average: cell.average }) : undefined}
                  >
                    {cell ? cell.forecast : '—'}
                  </td>
                ))}
                <td>{row.total}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr data-testid="forecast-totals">
            <td>{t('efc.colTotal')}</td>
            {forecast.days.map((day) => <td key={day.date}>{day.total}</td>)}
            <td>{forecastTotal(forecast)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function RegionList({ forecast, rows, t }: { forecast: ElchiForecast; rows: RegionRow[]; t: T }) {
  const columns = { gridTemplateColumns: `repeat(${String(Math.max(1, forecast.days.length))}, minmax(0, 1fr))` };
  return (
    <>
      <ul className={fc.regionList} aria-label={t('efc.caption')} data-testid="forecast-table">
        {rows.map((row) => (
          <li key={row.regionSoato} className={fc.regionItem} data-testid={`forecast-row-${row.regionSoato}`}>
            <span className={fc.regionTop}><strong>{regionLabel(t, row)}</strong><span>{t('efc.parcels', { count: row.total })}</span></span>
            <dl className={fc.days} style={columns}>
              {row.cells.map((cell, index) => (
                <div key={forecast.days[index].date}><dt>{dayLabel(t, forecast.days[index].date)}</dt><dd>{cell ? cell.forecast : '—'}</dd></div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
      <p className={fc.listTotal} data-testid="forecast-totals"><span>{t('efc.colTotal')}</span><span>{t('efc.parcels', { count: forecastTotal(forecast) })}</span></p>
    </>
  );
}

function StatusBadge({ status, t }: { status: ForecastDispatchStatus; t: T }) {
  return <Badge tone={STATUS_TONE[status]} icon={STATUS_ICON[status]} testId="forecast-send-status">{t(`efc.status.${status}` as TranslationKey)}</Badge>;
}

/** Yuborilgan nusxa: «23.12 – 25.12: 13 · 10 · 9». */
const copyText = (t: T, dispatch: ForecastDispatch) => {
  const days = dispatch.forecast.days;
  return days.length ? t('efc.h.days', { from: shortDay(days[0].date), to: shortDay(days[days.length - 1].date), values: days.map((day) => day.total).join(' · ') }) : null;
};
/** Qatordagi vaqt: yuborilgan, oxirgi urinish yoki yaratilgan. */
const whenOf = (dispatch: ForecastDispatch) => tashkentDateTime(dispatch.sentAt ?? dispatch.lastAttemptAt ?? dispatch.createdAt);

function StatusCell({ dispatch, t }: { dispatch: ForecastDispatch; t: T }) {
  return (
    <>
      <StatusBadge status={dispatch.status} t={t} />
      {dispatch.lastError ? <span className={fc.errorText}>{dispatch.lastError}</span> : null}
      {dispatch.status === 'PENDING' && dispatch.nextAttemptAt ? <span className={fc.sub}>{t('efc.h.nextAttempt', { time: tashkentDateTime(dispatch.nextAttemptAt) })}</span> : null}
      {dispatch.alertedAt ? <span className={fc.sub}>{t('efc.h.alerted', { time: tashkentDateTime(dispatch.alertedAt) })}</span> : null}
    </>
  );
}

function historyBody(result: Maybe<ForecastDispatchPage>, phone: boolean, t: T): ReactNode {
  if (!result.available) return <EmptyBlock icon={<History />} title={t('efc.missingTitle')} text={t('efc.historyMissing')} />;
  if (result.data.items.length === 0) return <EmptyBlock icon={<History />} title={t('efc.historyEmpty')} text={t('efc.historyEmptyText')} testId="forecast-history-empty" />;
  if (phone) {
    return (
      <ul className={fc.historyList} data-testid="forecast-history-rows">
        {result.data.items.map((dispatch) => (
          <li key={dispatch.date} className={fc.historyItem} data-testid={`forecast-dispatch-${dispatch.date}`}>
            <span className={fc.historyTop}><strong>{dayLabel(t, dispatch.date)}.{dispatch.date.slice(0, 4)}</strong><StatusBadge status={dispatch.status} t={t} /></span>
            <span>{t('efc.h.tomorrow', { count: dispatch.nextDayTotal })}{copyText(t, dispatch) ? ` · ${copyText(t, dispatch) ?? ''}` : ''}</span>
            <span className={fc.sub}>{t('efc.h.channelValue', { channel: channelLabel(t, dispatch.channel), count: dispatch.attempts })} · {whenOf(dispatch)}</span>
            {dispatch.lastError ? <span className={fc.errorText}>{dispatch.lastError}</span> : null}
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div className={styles.tableScroll}>
      <table className={fc.historyTable} data-testid="forecast-history-rows">
        <thead>
          <tr>
            <th scope="col">{t('efc.h.day')}</th>
            <th scope="col">{t('efc.h.forecast')}</th>
            <th scope="col">{t('efc.h.status')}</th>
            <th scope="col">{t('efc.h.channel')}</th>
            <th scope="col">{t('efc.h.when')}</th>
          </tr>
        </thead>
        <tbody>
          {result.data.items.map((dispatch) => (
            <tr key={dispatch.date} data-testid={`forecast-dispatch-${dispatch.date}`}>
              <td>{fullDay(dispatch.date)}<span className={fc.sub}>{weekday(t, dispatch.date)}</span></td>
              <td>{t('efc.h.tomorrow', { count: dispatch.nextDayTotal })}{copyText(t, dispatch) ? <span className={fc.sub}>{copyText(t, dispatch)}</span> : null}</td>
              <td><StatusCell dispatch={dispatch} t={t} /></td>
              <td>{channelLabel(t, dispatch.channel)}<span className={fc.sub}>{t('efc.h.attempts', { count: dispatch.attempts })}</span>{dispatch.reference ? <span className={fc.sub}>{t('efc.h.reference', { value: dispatch.reference })}</span> : null}</td>
              <td>{whenOf(dispatch)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** «Yuborish tarixi» — kunlik yuborishlar (kunga bitta, yangisi tepada, 20 tadan). */
function HistoryDialog({ phone, onClose }: { phone: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const query = useForecastDispatchesQuery(page);
  const result = query.data;
  const body = query.isError && !result
    ? <LoadError variant="row" error={query.error} onRetry={() => void query.refetch()} title={t('efc.historyError')} />
    : !result ? <RowsSkeleton rows={5} /> : historyBody(result, phone, t);
  const pages = result?.available ? result.data.totalPages : 0;
  const total = result?.available ? result.data.total : 0;
  return (
    <Dialog open title={t('efc.history')} description={t('efc.historyDesc')} icon={<History />} width={820} onClose={onClose} testId="forecast-history"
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

/** Tasdiq: yuborilmagan kunning muzlatilgan nusxasini Elchi'ga yana bir bor yuborish (taklif endpoint). */
function RetryDialog({ dispatch, phone, onClose }: { dispatch: ForecastDispatch; phone: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const retry = useRetryDispatchMutation();
  const [failure, setFailure] = useState<{ missing: boolean; text: string } | null>(null);
  const run = () => {
    setFailure(null);
    retry.mutate(dispatch.date, {
      onSuccess: (result) => {
        notification.success({
          title: result.status === 'SENT' ? t('efc.retryDone') : t('efc.retryQueued'),
          description: t('efc.retryDoneText', { day: fullDay(result.date), count: result.nextDayTotal }),
          placement: phone ? 'top' : 'bottomRight',
          duration: 5,
        });
        onClose();
      },
      onError: (reason) => setFailure(isRouteMissing(reason) ? { missing: true, text: t('efc.retryMissing') } : { missing: false, text: getApiErrorMessage(reason) }),
    });
  };
  return (
    <Dialog
      open
      title={t('efc.retryTitle')}
      description={t('efc.retryDesc', { day: fullDay(dispatch.date) })}
      icon={<Send />}
      locked={retry.isPending}
      onClose={onClose}
      width={520}
      testId="forecast-retry-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={retry.isPending}>{t('efc.cancel')}</DialogCancel>
          <DialogPrimary onClick={run} saving={retry.isPending} savingLabel={t('efc.sending')} icon={<Send />} disabled={failure?.missing}>{t('efc.retrySubmit')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.dialogBody}>
        <dl className={styles.facts}>
          <dt>{t('efc.h.forecast')}</dt>
          <dd>{t('efc.h.tomorrow', { count: dispatch.nextDayTotal })}{copyText(t, dispatch) ? ` · ${copyText(t, dispatch) ?? ''}` : ''}</dd>
          <dt>{t('efc.h.channel')}</dt>
          <dd>{t('efc.h.channelValue', { channel: channelLabel(t, dispatch.channel), count: dispatch.attempts })}</dd>
          {dispatch.lastError ? <><dt>{t('efc.lastError')}</dt><dd>{dispatch.lastError}</dd></> : null}
        </dl>
        {failure ? (
          <div className={styles.result} data-tone={failure.missing ? undefined : 'danger'} role="alert" data-testid="forecast-retry-error" data-missing={failure.missing || undefined}>
            {failure.missing ? <Info aria-hidden /> : <CircleX aria-hidden />}
            <span><strong>{t('efc.retryFailed')}</strong>{failure.text}</span>
          </div>
        ) : null}
        <DialogHint>{t('efc.retryHint')}</DialogHint>
      </div>
    </Dialog>
  );
}
