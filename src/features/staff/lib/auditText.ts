import { isUserRole } from '../../auth/model/authTypes';
import { ROLE_LABEL_KEYS } from '../../auth/lib/roleLabels';
import { asRecord, readText } from '../../../shared/api/responseFields';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { shortPersonName } from '../../../shared/lib/personName';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import type { AuditEntry } from '../model/staffTypes';
import { userCode } from '../model/staffRules';

type T = (key: TranslationKey, params?: Record<string, string | number>) => string;

const ACTION_KEYS: Record<string, TranslationKey> = {
  'withdrawal.approve': 'staff.audit.withdrawal.approve',
  'withdrawal.pay': 'staff.audit.withdrawal.pay',
  'user.role.update': 'staff.audit.user.role.update',
  'admin.team.role.update': 'staff.audit.user.role.update',
  'user.block': 'staff.audit.user.block',
  'user.unblock': 'staff.audit.user.unblock',
  'user.2fa.reset': 'staff.audit.user.2fa.reset',
  'user.password.reset': 'staff.audit.user.password.reset',
  'user.session.revoke': 'staff.audit.user.session.revoke',
  'admin.team.create': 'staff.audit.admin.team.create',
  'user.team.update': 'staff.audit.user.team.update',
  'operator.softphone.update': 'staff.audit.operator.softphone.update',
  // FE-105: operator telefoni (meta `{before, after}` — `{kind, value}`).
  'operator.phone.set': 'oph.audit.set',
  'operator.phone.delete': 'oph.audit.delete',
  'user.impersonate': 'staff.audit.user.impersonate',
  'supervisor.operator.create': 'staff.audit.supervisor.operator.create',
  'supervisor.operator.update': 'staff.audit.supervisor.operator.update',
  'supervisor.operator.deactivate': 'staff.audit.supervisor.operator.deactivate',
  'supervisor.operator.activate': 'staff.audit.supervisor.operator.activate',
  'supervisor.block.request': 'staff.audit.supervisor.block.request',
  'supervisor.unblock.request': 'staff.audit.supervisor.unblock.request',
  // FE-11: nazoratchi yozuvlari (TEL-7) va operator holati.
  'call.recording.listen': 'staff.audit.call.recording.listen',
  'call.recording.download': 'staff.audit.call.recording.download',
  'call.recording.denied': 'staff.audit.call.recording.denied',
  'call.recording.dispute': 'staff.audit.call.recording.dispute',
  'operator.state.update': 'staff.audit.operator.state.update',
  'operator.bonus.revoke-request': 'staff.audit.operator.bonus.revoke-request',
  // FE-35: sotuvchi kartasidagi qarorlar (taklif fe-35).
  'seller.fee.hold': 'sel.auditAction.feeHold',
  'seller.fee.release': 'sel.auditAction.feeRelease',
  'stream.pause': 'sel.auditAction.streamPause',
  'stream.resume': 'sel.auditAction.streamResume',
  'seller.api-key.revoke': 'sel.auditAction.keyRevoke',
  // FE-50 (taklif §5): masofadan ishlash ruxsati va telefondagi ish joyining yopilishi.
  'user.remote_work.grant': 'arw.audit.grant',
  'user.remote_work.revoke': 'arw.audit.revoke',
  'user.remote_work.close': 'arw.audit.close',
};

/** «Masofadan ishlash» yozuvi izohi: «‘Suhbatdan keyin’; izoh yo‘q» yoki «L-1284 natijasi saqlangach». */
function remoteWorkDetail(entry: AuditEntry, t: T): string {
  const meta = entry.meta;
  const mode = readText(meta, 'mode');
  const lead = readText(meta, 'leadId');
  if (entry.action === 'user.remote_work.revoke') {
    const modeText = mode === 'NOW' || mode === 'AFTER_CALL' ? t(mode === 'NOW' ? 'arw.mode.quoted.NOW' : 'arw.mode.quoted.AFTER_CALL') : '';
    return [modeText, readText(meta, 'comment') || t('arw.audit.noComment')].filter(Boolean).join('; ');
  }
  if (entry.action === 'user.remote_work.close') {
    if (!lead) return t('arw.audit.closedIdle');
    return t(mode === 'NOW' ? 'arw.audit.closedNow' : 'arw.audit.closedAfter', { lead: leadNumber(lead) });
  }
  return '';
}

const WORK_STATE_KEYS: Record<string, TranslationKey> = {
  ONLINE: 'staff.ops.state.ONLINE',
  BREAK: 'staff.ops.state.BREAK',
  OFFLINE: 'staff.ops.state.OFFLINE',
};

const STATUS_KEYS: Record<string, TranslationKey> = {
  REQUESTED: 'staff.auditStatus.REQUESTED',
  APPROVED: 'staff.auditStatus.APPROVED',
  PAID: 'staff.auditStatus.PAID',
  REJECTED: 'staff.auditStatus.REJECTED',
};

/** O'zgarish qiymati: holat, rol, telefon raqami yoki xom qiymat. */
function valueText(value: unknown, t: T): string {
  const record = asRecord(value);
  const raw = readText(record, 'status', 'role', 'value') || (typeof value === 'string' ? value : '');
  if (!raw) return '';
  if (STATUS_KEYS[raw]) return t(STATUS_KEYS[raw]);
  if (WORK_STATE_KEYS[raw]) return t(WORK_STATE_KEYS[raw]);
  return isUserRole(raw) ? t(ROLE_LABEL_KEYS[raw]) : raw;
}

/**
 * Audit yozuvi kartadagi «Oxirgi amallari» qatori (admin-foydalanuvchi-karta): «Pul yechish · Sherzod A.» va
 * «1 000 000 so‘m · So‘raldi → Tasdiqlandi». Nomi ma'lum bo'lmagan amal — backend kodi bilan.
 */
export function auditText(entry: AuditEntry, t: T): { title: string; detail: string } {
  const meta = entry.meta;
  const target = readText(meta, 'targetName') || readText(asRecord(meta.after), 'name') || readText(asRecord(meta.before), 'name');
  const action = ACTION_KEYS[entry.action] ? t(ACTION_KEYS[entry.action]) : entry.action;
  // Qo'ng'iroq yozuvi — lid raqami («Yozuv tinglandi · L-1276»).
  const lead = entry.entityType === 'Call' ? readText(meta, 'leadId') : '';
  const who = lead ? leadNumber(lead) : target ? shortPersonName(target) : entry.entityId ? userCode(entry.entityId) : '';
  const before = valueText(meta.before, t);
  const after = valueText(meta.after, t);
  const amount = typeof meta.amount === 'number' ? t('staff.money', { amount: formatMoney(meta.amount) }) : '';
  const reason = readText(meta, 'reason');
  // Olib tashlashda faqat oldingi qiymat bor («201 → —» o'rniga «201»).
  const change = before && after ? `${before} → ${after}` : after || (entry.action === 'operator.phone.delete' ? before : '');
  return {
    title: who ? `${action} · ${who}` : action,
    detail: entry.action.startsWith('user.remote_work.') ? remoteWorkDetail(entry, t) : [amount, change, reason].filter(Boolean).join(' · '),
  };
}
