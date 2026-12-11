import { leadNumber } from '../../../shared/lib/leadNumber';
import { isFreeOperator } from '../../supervisor/lib/queueView';
import type { RedList } from '../../supervisor/model/supervisorTypes';
import type { LiveSummary } from '../api/liveApi';

/**
 * «Hozir» bloki ko'rinishi (admin-panel, nazoratchi-panel): faqat server bergan jamlanmalar — navbat (`newLeads` +
 * `dueCallbacks`), bron, operatorlar holati (`queue-summary`) va qizil ro'yxat hisoblagichlari (`red-list`).
 */
export interface NowView {
  queue: number;
  callbacks: number;
  fresh: number;
  booked: number;
  /** Bronlar necha operatorda. */
  bookedOperators: number;
  scheduledToday: number;
  online: number;
  paused: number;
  offline: number;
  accounts: number;
  free: number;
  /** Qizil ro'yxat (yuklanmagan bo'lsa — null). */
  red: { total: number; fresh: number; overdue: number } | null;
  /** Eng uzoq kutayotgan yangi lid: «L-1277, 39 daq (navbatda 14-o‘rin)». */
  oldest: { lead: string; minutes: number; position: number | null } | null;
}

export function nowView(live: LiveSummary, red: RedList | undefined): NowView {
  const operators = live.operators;
  const fresh = red?.items.filter((item) => item.reason === 'NEW_WAITING') ?? [];
  const oldest = fresh.reduce<(typeof fresh)[number] | null>((best, item) => (!best || item.waitingMinutes > best.waitingMinutes ? item : best), null);
  return {
    queue: live.newLeads + live.dueCallbacks,
    callbacks: live.dueCallbacks,
    fresh: live.newLeads,
    booked: live.booked,
    bookedOperators: operators.filter((item) => item.activeBookings > 0).length,
    scheduledToday: live.scheduledToday,
    online: operators.filter((item) => item.state === 'ONLINE').length,
    paused: operators.filter((item) => item.state === 'BREAK').length,
    offline: operators.filter((item) => item.state === 'OFFLINE').length,
    accounts: operators.length,
    free: operators.filter(isFreeOperator).length,
    red: red ? { total: red.newWaiting + red.callbackOverdue, fresh: red.newWaiting, overdue: red.callbackOverdue } : null,
    oldest: oldest ? { lead: leadNumber(oldest.leadId), minutes: oldest.waitingMinutes, position: oldest.queuePosition ?? null } : null,
  };
}
