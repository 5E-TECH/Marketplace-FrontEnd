import { isOverdueCallback, isRedNew, waitingMinutes } from '../lib/queueView';
import type { LeadStatus, QueueLead, RedListItem } from './supervisorTypes';

/**
 * O'tkaziladigan lid (FE-21): qizil ro'yxat qatori yoki navbatdagi lid — o'tkazish paneli, varaq va oynada bir xil
 * ko'rinish («L-1277 · Mohira», «39 daq · navbatda, 14-o‘rin», «Urinish 0»).
 */
export interface TransferLeadView {
  id: string;
  customerName: string;
  productName: string;
  status: LeadStatus;
  /** Qizil ro'yxat sababi; navbatdan ochilganda — lid holatidan. */
  red: RedListItem['reason'] | null;
  operatorId: string | null;
  operatorName: string | null;
  queuePosition: number | null;
  waitingMinutes: number;
  attempts: number;
  /** Ariza vaqti va viloyat (taklif maydonlari; kelmasa — yangi lidda `since`). */
  createdAt: string | null;
  regionName: string | null;
  callbackAt: string | null;
  /** O'tkazilsa operator bronini egallaydi; vaqti kelmagan rejalashtirilgan qo'ng'iroq — yo'q (BE-35). */
  takesBooking: boolean;
}

export function fromRedItem(item: RedListItem, operatorName: string | null = null): TransferLeadView {
  const fresh = item.reason === 'NEW_WAITING';
  return {
    id: item.leadId,
    customerName: item.customerName,
    productName: item.productName,
    status: item.status,
    red: item.reason,
    operatorId: item.operatorId,
    operatorName: item.operatorName ?? operatorName,
    queuePosition: item.queuePosition,
    waitingMinutes: item.waitingMinutes,
    attempts: item.attempts,
    createdAt: item.createdAt ?? (fresh ? item.since : null),
    regionName: item.regionName ?? null,
    callbackAt: fresh ? null : item.since,
    takesBooking: true,
  };
}

export function fromQueueLead(lead: QueueLead, now: number): TransferLeadView {
  const callbackAt = lead.callbackAt ? Date.parse(lead.callbackAt) : Number.NaN;
  return {
    id: lead.id,
    customerName: lead.customerName,
    productName: lead.productName,
    status: lead.status,
    red: isRedNew(lead, now) ? 'NEW_WAITING' : isOverdueCallback(lead, now) ? 'CALLBACK_OVERDUE' : null,
    operatorId: lead.operatorId,
    operatorName: lead.operatorName,
    queuePosition: lead.queuePosition,
    waitingMinutes: waitingMinutes(lead, now),
    attempts: lead.attemptsCount,
    createdAt: lead.createdAt,
    regionName: lead.regionName,
    callbackAt: lead.callbackAt,
    takesBooking: !(lead.status === 'CALLBACK' && callbackAt > now),
  };
}
