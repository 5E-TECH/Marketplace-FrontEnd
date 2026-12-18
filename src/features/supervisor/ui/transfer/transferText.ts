import type { useTranslation } from '../../../../shared/i18n/useTranslation';
import { formatMinutes } from '../../../../shared/lib/duration';
import { leadNumber } from '../../../../shared/lib/leadNumber';
import { tashkentClock } from '../../../../shared/lib/tashkentTime';
import { freeSlots } from '../../lib/redList';
import type { QueueOperator } from '../../model/supervisorTypes';
import type { TransferLeadView } from '../../model/transferView';

/** O'tkazish oynasi va panelidagi matnlar (FE-21). */
type Translate = ReturnType<typeof useTranslation>['t'];

const clock = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

/** «natija kiritmoqda · L-1256», «suhbatda 01:12 · L-1284», «navbatdan lid kutmoqda». */
export function activityText(t: Translate, activity: QueueOperator['activity'], now: number): string {
  if (!activity) return t('al.act.IDLE');
  const seconds = activity.since ? Math.max(0, Math.floor((now - Date.parse(activity.since)) / 1000)) : 0;
  const label = t(`al.act.${activity.kind}`, { time: clock(seconds) });
  return activity.leadId && activity.kind !== 'IDLE' ? `${label} · ${leadNumber(activity.leadId)}` : label;
}

/** Bron joyi yetadimi: vaqti kelmagan qo'ng'iroq bron olmaydi. */
export const fits = (operator: QueueOperator, bookings: number) => bookings === 0 || freeSlots(operator) >= bookings;

/** «39 daq · navbatda 14-o‘rin», «Dilnoza R.da bronda», «qo‘ng‘iroq 15:10 · Sabina X.da». */
export function waitText(t: Translate, lead: TransferLeadView, short = true): string {
  const name = lead.operatorName ?? '—';
  if (lead.queuePosition !== null) return t(short ? 'rl.p.waitQueueShort' : 'rl.p.waitQueue', { duration: formatMinutes(t, lead.waitingMinutes), position: lead.queuePosition });
  if (lead.status === 'BOOKED') return t('rl.p.waitBooked', { name });
  if (lead.status === 'CALLBACK' && !lead.takesBooking && lead.callbackAt) return t('rl.p.waitScheduled', { time: tashkentClock(Date.parse(lead.callbackAt)), name });
  return lead.operatorId ? t('rl.p.waitOwner', { duration: formatMinutes(t, lead.waitingMinutes), name }) : t('rl.minutes', { duration: formatMinutes(t, lead.waitingMinutes) });
}

/** «O‘tkazilgandan keyin»: operator bronlari (yoki rejalashtirilgani), oldingi egasi va navbat. */
export function previewRows(t: Translate, leads: readonly TransferLeadView[], target: QueueOperator, operators: readonly QueueOperator[], queueSize: number | null) {
  const bookings = leads.filter((lead) => lead.takesBooking).length;
  const scheduled = leads.length - bookings;
  const rows: Array<{ label: string; value: string }> = [];
  if (bookings) rows.push({ label: t('rl.p.bookingsOf', { name: target.name }), value: t('rl.p.move', { from: target.activeBookings, to: target.activeBookings + bookings, max: target.maxBookings }) });
  if (scheduled) rows.push({ label: t('rl.p.scheduledOf', { name: target.name }), value: t('rl.p.moveCount', { from: target.scheduledCalls, to: target.scheduledCalls + scheduled }) });
  // Bronda turgan lid boshqa operatorga o'tsa — oldingi egasining broni bo'shaydi.
  for (const source of operators) {
    const moved = leads.filter((lead) => lead.status === 'BOOKED' && lead.operatorId === source.operatorId).length;
    if (moved && source.operatorId !== target.operatorId) {
      rows.push({ label: t('rl.p.bookingsOf', { name: source.name }), value: t('rl.p.move', { from: source.activeBookings, to: Math.max(0, source.activeBookings - moved), max: source.maxBookings }) });
    }
  }
  const queued = leads.filter((lead) => lead.queuePosition !== null).length;
  if (queued && queueSize !== null) rows.push({ label: t('rl.p.queue'), value: t('rl.p.queueMove', { from: queueSize, to: Math.max(0, queueSize - queued) }) });
  return rows;
}
