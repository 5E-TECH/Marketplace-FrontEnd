import { ChevronLeft, ChevronRight, CircleAlert, CircleCheck, Copy, MessageSquare } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { rangeText } from '../../../features/adminMetrics/lib/period';
import { PendingNote } from '../../../features/adminMetrics/ui/MetricsParts';
import shared from '../../../features/adminMetrics/ui/metrics.module.css';
import { shiftMap, shiftSlot } from '../../../features/shifts/api/shiftsApi';
import { useApplyShiftsMutation, useTeamShiftsQuery } from '../../../features/shifts/api/shiftsQueries';
import { copyWeekOps, ddmm, hoursText, isOvernight, mondayOf, parseWeek, shiftLength, weekDates, weekdayIndex } from '../../../features/shifts/lib/shiftWeek';
import type { Shift, ShiftPlanResult } from '../../../features/shifts/model/shiftTypes';
import { displayName } from '../../../features/staff/lib/staffFormat';
import { userCode } from '../../../features/staff/model/staffRules';
import type { TeamMember } from '../../../features/staff/model/teamTypes';
import { Avatar } from '../../../features/staff/ui/StaffBadges';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { addDays } from '../../../shared/lib/tashkentTime';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { ShiftDialog } from './ShiftDialog';
import type { ShiftLayout } from './ShiftTab';
import styles from './ShiftTab.module.css';

interface ShiftScheduleProps {
  layout: ShiftLayout;
  members: readonly TeamMember[];
  today: string;
  segment: ReactNode;
}

/**
 * «Haftalik jadval» (nazoratchi-smena «haftalik»): operatorlar × 7 kun, katakni bosish — smena oynasi (o'tgan kun ham —
 * backend ruxsat beradi, o'zgarish hisobotga ta'sir qiladi). «O‘tgan haftadan nusxa» — o'tgan hafta shu haftaga
 * (bugundan boshlab). Hafta URL da (`?hafta=`). Telefonda — kun tanlanadi, ostida operatorlar ro'yxati. Jadval — real
 * `GET /supervisor/shifts`, saqlash — `POST` / `PATCH` / `DELETE /supervisor/shifts`.
 */
export function ShiftSchedule({ layout, members, today, segment }: ShiftScheduleProps) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const monday = parseWeek(params.get('hafta'), today);
  const dates = weekDates(monday);
  const sunday = dates[6];
  const query = useTeamShiftsQuery(monday, sunday);
  const [editing, setEditing] = useState<{ member: TeamMember; date: string } | null>(null);
  const [copying, setCopying] = useState(false);
  const [saved, setSaved] = useState<{ week: string; result: ShiftPlanResult } | null>(null);
  const [picked, setPicked] = useState<string | null>(null);

  const result = query.data;
  // Hafta almashganda oldingi hafta jadvali ko'rsatilmaydi (sanalari boshqa) — yangisi kelguncha kataklar «—».
  const loading = query.isPending || query.isPlaceholderData;
  const available = !loading && result?.available === true;
  const unavailable = !loading && result?.available === false;
  const failed = query.isError && !result;
  const items = result?.available && !loading ? result.data : null;
  const shifts = useMemo(() => shiftMap(items ?? []), [items]);

  const setWeek = (next: string) => {
    const search = new URLSearchParams(window.location.search);
    if (next === mondayOf(today)) search.delete('hafta');
    else search.set('hafta', next);
    setParams(search, { replace: true });
    setPicked(null);
  };
  const isCurrent = monday === mondayOf(today);
  const canCopy = available && sunday >= today && members.length > 0;

  const shiftOf = (operatorId: string, date: string): Shift | null => shifts.get(shiftSlot(operatorId, date)) ?? null;
  const dayName = (date: string) => t(`smn.wd.${weekdayIndex(date)}` as TranslationKey);
  const weekMinutes = (member: TeamMember) => dates.reduce((sum, date) => {
    const shift = shiftOf(member.user.id, date);
    return sum + (shift ? shiftLength(shift) : 0);
  }, 0);
  const totalMinutes = members.reduce((sum, member) => sum + weekMinutes(member), 0);
  const dayCount = (date: string) => members.filter((member) => shiftOf(member.user.id, date)).length;

  const cell = (member: TeamMember, date: string) => {
    const name = displayName(member.user);
    const shift = shiftOf(member.user.id, date);
    const value = !available ? t('smn.cell.unknown') : shift ? t('smn.cell.shiftAria', { start: shift.start, end: shift.end }) : t('smn.cell.off');
    return (
      <button
        type="button"
        className={styles.cell}
        data-kind={shift ? 'shift' : 'off'}
        data-past={date < today || undefined}
        disabled={!available}
        aria-label={t('smn.cell.aria', { name, day: `${dayName(date)} ${ddmm(date)}`, value })}
        title={shift?.comment ?? undefined}
        data-testid={`shift-cell-${member.user.id}-${date}`}
        onClick={() => setEditing({ member, date })}
      >
        {!available ? '—' : shift ? (
          <>
            {shift.start}–{shift.end}
            <small>{isOvernight(shift) ? t('smn.cell.overnight') : hoursText(t, shiftLength(shift))}{shift.comment ? <MessageSquare aria-hidden /> : null}</small>
          </>
        ) : t('smn.cell.off')}
      </button>
    );
  };

  const who = (member: TeamMember) => (
    <span className={styles.who}>
      <Avatar name={member.user.name || member.user.phone} />
      <span className={styles.whoText}>
        <span>{displayName(member.user)}</span>
        <span>{userCode(member.user.id)}</span>
      </span>
    </span>
  );

  const weekNav = (
    <div className={styles.week}>
      <button type="button" className={styles.iconButton} aria-label={t('smn.week.prev')} onClick={() => setWeek(addDays(monday, -7))} data-testid="shift-week-prev"><ChevronLeft aria-hidden /></button>
      <span className={styles.weekLabel} aria-live="polite" data-testid="shift-week">{rangeText(monday, sunday)}</span>
      <button type="button" className={styles.iconButton} aria-label={t('smn.week.next')} onClick={() => setWeek(addDays(monday, 7))} data-testid="shift-week-next"><ChevronRight aria-hidden /></button>
    </div>
  );

  const outcome = saved && saved.week === monday ? saved.result : null;
  const notices = (
    <>
      {unavailable ? <PendingNote testId="shift-schedule-pending">{t('smn.schedule.pending')}</PendingNote> : null}
      {failed ? <LoadError variant="row" error={query.error} onRetry={() => void query.refetch()} title={t('smn.schedule.error')} /> : null}
      {outcome && outcome.created + outcome.updated + outcome.removed > 0 ? (
        <p className={styles.notice} data-tone="success" role="status" data-testid="shift-saved">
          <CircleCheck aria-hidden />
          <span>{t('smn.saved', { created: outcome.created, updated: outcome.updated, removed: outcome.removed })}</span>
        </p>
      ) : null}
      {outcome && outcome.failed.length > 0 ? (
        <div className={styles.notice} data-tone="danger" role="alert" data-testid="shift-save-failed">
          <CircleAlert aria-hidden />
          <div>
            <span>{t('smn.savedFailed', { count: outcome.failed.length })}</span>
            <ul className={styles.failList}>
              {outcome.failed.map((item) => <li key={`${item.date}-${item.message}`}>{ddmm(item.date)} — {item.message}</li>)}
            </ul>
          </div>
        </div>
      ) : null}
      {loading && !failed ? <p className={shared.loadingLine} role="status"><span className={shared.spinner} aria-hidden />{t('smn.loading')}</p> : null}
    </>
  );

  const phone = layout === 'phone';
  const day = picked && dates.includes(picked) ? picked : dates.includes(today) ? today : monday;

  return (
    <>
      <div className={styles.toolbar}>
        {segment}
        <div className={styles.toolbarRight}>
          {weekNav}
          {isCurrent ? null : <button type="button" className={styles.ghost} onClick={() => setWeek(mondayOf(today))}>{t('smn.week.current')}</button>}
          {phone ? null : (
            <button type="button" className={styles.ghost} disabled={!canCopy} onClick={() => setCopying(true)} data-testid="shift-copy"><Copy aria-hidden />{t('smn.copy')}</button>
          )}
        </div>
      </div>
      <section className={styles.card} aria-labelledby="shift-schedule-title" aria-busy={loading || undefined} data-testid="shift-schedule">
        <div className={styles.cardHead}>
          <div className={styles.cardTitle}>
            <h2 id="shift-schedule-title">{t('smn.schedule.title')}</h2>
            <p>{t('smn.schedule.sub', { range: rangeText(monday, sunday), count: members.length })}</p>
          </div>
          {phone ? <button type="button" className={styles.ghost} disabled={!canCopy} onClick={() => setCopying(true)} data-testid="shift-copy"><Copy aria-hidden />{t('smn.copyShort')}</button> : null}
        </div>
        {notices}
        {members.length === 0 ? (
          <p className={styles.note}>{t('smn.schedule.noMembers')}</p>
        ) : phone ? (
          <>
            <div className={styles.days} role="tablist" aria-label={t('smn.days')}>
              {dates.map((date) => (
                <button key={date} type="button" role="tab" className={styles.day} aria-selected={date === day} onClick={() => setPicked(date)} data-testid={`shift-day-${date}`}>
                  {dayName(date)}<span>{date.slice(8, 10)}</span>
                </button>
              ))}
            </div>
            <ul className={styles.dayList} aria-label={`${dayName(day)} ${ddmm(day)}`}>
              {members.map((member) => <li key={member.user.id}>{who(member)}{cell(member, day)}</li>)}
            </ul>
          </>
        ) : (
          <div className={styles.tableScroll}>
            <table className={styles.grid}>
              <caption className={styles.visuallyHidden}>{t('smn.schedule.caption', { range: rangeText(monday, sunday) })}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('smn.col.operator')}</th>
                  {dates.map((date) => (
                    <th key={date} scope="col" data-today={date === today || undefined}>
                      {dayName(date)}<span>{ddmm(date)}</span>
                    </th>
                  ))}
                  <th scope="col">{t('smn.col.week')}</th>
                </tr>
              </thead>
              <tbody>
                {members.map((member) => (
                  <tr key={member.user.id} data-testid={`shift-row-${member.user.id}`}>
                    <th scope="row">{who(member)}</th>
                    {dates.map((date) => <td key={date} data-today={date === today || undefined}>{cell(member, date)}</td>)}
                    <td>{items ? hoursText(t, weekMinutes(member)) : '—'}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">{t('smn.col.atWork')}</th>
                  {dates.map((date) => <td key={date} data-testid={`shift-count-${date}`}>{items ? dayCount(date) : '—'}</td>)}
                  <td data-testid="shift-week-total">{items ? hoursText(t, totalMinutes) : '—'}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <ul className={styles.foot}>
          <li>{t('smn.schedule.foot.edit')}</li>
          <li>{t('smn.schedule.foot.start')}</li>
          <li>{t('smn.foot.tz')}</li>
        </ul>
      </section>
      {editing ? (
        <ShiftDialog
          name={displayName(editing.member.user)}
          operatorId={editing.member.user.id}
          date={editing.date}
          today={today}
          shift={shiftOf(editing.member.user.id, editing.date)}
          existing={(date) => shiftOf(editing.member.user.id, date)}
          onClose={() => setEditing(null)}
          onSaved={(next) => {
            setSaved({ week: monday, result: next });
            setEditing(null);
          }}
        />
      ) : null}
      {copying ? (
        <CopyWeekDialog
          monday={monday}
          today={today}
          operatorIds={members.map((member) => member.user.id)}
          current={shifts}
          onClose={() => setCopying(false)}
          onSaved={(next) => {
            setSaved({ week: monday, result: next });
            setCopying(false);
          }}
        />
      ) : null}
    </>
  );
}

interface CopyWeekDialogProps {
  monday: string;
  today: string;
  operatorIds: readonly string[];
  current: ReadonlyMap<string, Shift>;
  onClose: () => void;
  onSaved: (result: ShiftPlanResult) => void;
}

/** «O‘tgan haftadan nusxa»: o'tgan hafta yuklanadi, nechta katak o'zgarishi aytiladi, keyin ketma-ket saqlanadi. */
function CopyWeekDialog({ monday, today, operatorIds, current, onClose, onSaved }: CopyWeekDialogProps) {
  const { t } = useTranslation();
  const from = addDays(monday, -7);
  const to = addDays(monday, -1);
  const previous = useTeamShiftsQuery(from, to);
  const save = useApplyShiftsMutation();
  const [error, setError] = useState<string | null>(null);
  const data = previous.data;
  const ops = data?.available && !previous.isPlaceholderData
    ? copyWeekOps(shiftMap(data.data), current, operatorIds, monday, today, shiftSlot)
    : null;
  const run = () => {
    if (!ops?.length) return;
    setError(null);
    save.mutate(ops, {
      onSuccess: (result) => {
        if (result.failed.length === ops.length) setError(result.failed.map((item) => `${ddmm(item.date)} — ${item.message}`).join(' · '));
        else onSaved(result);
      },
      onError: (reason) => setError(getApiErrorMessage(reason)),
    });
  };
  return (
    <Dialog
      open
      title={t('smn.copy.title')}
      description={t('smn.copy.desc', { from: rangeText(from, to), to: rangeText(monday, addDays(monday, 6)) })}
      icon={<Copy />}
      locked={save.isPending}
      onClose={onClose}
      testId="shift-copy-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={save.isPending}>{t('smn.dialog.cancel')}</DialogCancel>
          <DialogPrimary onClick={run} disabled={!ops?.length} saving={save.isPending} savingLabel={t('smn.dialog.saving')} icon={<Copy />}>{t('smn.copy.run')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.dialogBody}>
        {previous.isError && !data ? <LoadError variant="row" error={previous.error} onRetry={() => void previous.refetch()} title={t('smn.schedule.error')} /> : null}
        {data?.available === false ? <PendingNote>{t('smn.schedule.pending')}</PendingNote> : null}
        {!ops && !previous.isError && data?.available !== false ? <p className={shared.loadingLine} role="status"><span className={shared.spinner} aria-hidden />{t('smn.loading')}</p> : null}
        {ops ? (
          <p className={styles.summary} data-testid="shift-copy-count">
            {ops.length ? <>{t('smn.copy.count')} <strong>{ops.length}</strong></> : t('smn.copy.none')}
          </p>
        ) : null}
        <p className={styles.note}>{t('smn.copy.rules')}</p>
        {error ? <p className={styles.error} role="alert" data-testid="shift-copy-error">{error}</p> : null}
      </div>
    </Dialog>
  );
}
