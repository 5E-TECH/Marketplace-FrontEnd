import { deviceTitle, parseDeviceInfo } from '../../auth/lib/boundDevice';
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
  // BE-140 (FE-107): superadmin sotuvchi yoki optovik hisobini ochdi; egasi vaqtinchalik parolni almashtirdi.
  'user.account.open': 'pwl.audit.open',
  'user.password.change': 'pwl.audit.change',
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
  // BE-52: nizo belgisi (admin), saqlash muddati tugashi va sozlamasi.
  'call.recording.dispute.set': 'staff.audit.call.recording.dispute.set',
  'call.recording.dispute.clear': 'staff.audit.call.recording.dispute.clear',
  'call.recording.expired': 'staff.audit.call.recording.expired',
  'call.recording.retention.update': 'staff.audit.call.recording.retention.update',
  'operator.state.update': 'staff.audit.operator.state.update',
  'operator.bonus.revoke-request': 'staff.audit.operator.bonus.revoke-request',
  // FE-35: sahifani to'xtatish va qayta ochish (BE-55, `entityType: 'Stream'`); haqni ushlash — taklif fe-35.
  'seller.fee.hold': 'sel.auditAction.feeHold',
  'seller.fee.release': 'sel.auditAction.feeRelease',
  'stream.stop': 'sel.auditAction.streamPause',
  'stream.resume': 'sel.auditAction.streamResume',
  'seller.api-key.revoke': 'sel.auditAction.keyRevoke',
  // FE-69 (taklif BE-94): qurilma ajratildi va boshqa qurilmadan kirildi (meta `device: {client, model, browser, os}`).
  'user.device.unbind': 'dvb.audit.unbind',
  'user.device.replace': 'dvb.audit.replace',
  // FE-67 (taklif): jonli tinglash — `entityType: 'Call'`, meta `{ leadId, before|after: { mode } }`.
  'call.monitor.start': 'lc.audit.start',
  'call.monitor.mode': 'lc.audit.mode',
  'call.monitor.stop': 'lc.audit.stop',
};

/** Qurilma amali (FE-69): meta `device` — «Samsung Galaxy A54 · Android ilova» yoki «Chrome · Windows». */
function deviceText(entry: AuditEntry, t: T): string {
  if (!entry.action.startsWith('user.device.')) return '';
  const device = asRecord(entry.meta.device);
  return Object.keys(device).length ? deviceTitle(parseDeviceInfo(device), t) : '';
}

/** BE-78 masofadan ishlash ruxsati: meta `{from, to, sessionsEnded}` — «o‘chiq → yoqilgan» yoki aksincha. */
const REMOTE_ACCESS_ACTION = 'user.remote-access.update';

function remoteAccessText(entry: AuditEntry, t: T): { action: string; detail: string } {
  const { to, sessionsEnded } = entry.meta;
  if (typeof to !== 'boolean') return { action: t('arw.title'), detail: '' };
  return { action: t(to ? 'arw.audit.grant' : 'arw.audit.revoke'), detail: !to && sessionsEnded === true ? t('arw.audit.sessionsEnded') : '' };
}

const WORK_STATE_KEYS: Record<string, TranslationKey> = {
  ONLINE: 'staff.ops.state.ONLINE',
  BREAK: 'staff.ops.state.BREAK',
  OFFLINE: 'staff.ops.state.OFFLINE',
};

/** Sahifa holati (BE-55 `stream.stop|resume` meta `before/after.status`). */
const STREAM_STATUS_KEYS: Record<string, TranslationKey> = {
  ACTIVE: 'sel.stream.ACTIVE',
  STOPPED: 'sel.stream.STOPPED',
};

/** Jonli tinglash rejimi (FE-67 `call.monitor.*` meta `before/after.mode`). */
const MONITOR_MODE_KEYS: Record<string, TranslationKey> = {
  LISTEN: 'lc.action.LISTEN',
  WHISPER: 'lc.action.WHISPER',
  BARGE: 'lc.action.BARGE',
};

const STATUS_KEYS: Record<string, TranslationKey> = {
  REQUESTED: 'staff.auditStatus.REQUESTED',
  APPROVED: 'staff.auditStatus.APPROVED',
  PAID: 'staff.auditStatus.PAID',
  REJECTED: 'staff.auditStatus.REJECTED',
};

/** O'zgarish qiymati: holat, rol, telefon raqami yoki xom qiymat. */
function valueText(value: unknown, t: T, stream = false): string {
  const record = asRecord(value);
  const raw = readText(record, 'status', 'role', 'value', 'mode') || (typeof value === 'string' ? value : '');
  if (!raw) return '';
  if (stream && STREAM_STATUS_KEYS[raw]) return t(STREAM_STATUS_KEYS[raw]);
  if (MONITOR_MODE_KEYS[raw]) return t(MONITOR_MODE_KEYS[raw]);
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
  const remote = entry.action === REMOTE_ACCESS_ACTION ? remoteAccessText(entry, t) : null;
  const action = remote?.action ?? (ACTION_KEYS[entry.action] ? t(ACTION_KEYS[entry.action]) : entry.action);
  // Qo'ng'iroq yozuvi — lid raqami («Yozuv tinglandi · L-1276»).
  const lead = entry.entityType === 'Call' ? readText(meta, 'leadId') : '';
  // Sahifa yozuvi — kod va sotuvchi («Sahifa to‘xtatildi · k7Qm2x · Sinov S.»).
  const stream = entry.entityType === 'Stream';
  const code = stream ? readText(meta, 'code') : '';
  const person = target ? shortPersonName(target) : '';
  const who = lead ? leadNumber(lead) : code ? [code, person].filter(Boolean).join(' · ') : person || (entry.entityId ? userCode(entry.entityId) : '');
  const before = valueText(meta.before, t, stream);
  const after = valueText(meta.after, t, stream);
  const amount = typeof meta.amount === 'number' ? t('staff.money', { amount: formatMoney(meta.amount) }) : '';
  const reason = readText(meta, 'reason');
  const device = deviceText(entry, t);
  // Olib tashlashda faqat oldingi qiymat bor («201 → —» o'rniga «201»).
  const change = before && after ? `${before} → ${after}` : after || (entry.action === 'operator.phone.delete' ? before : '');
  return {
    title: who ? `${action} · ${who}` : action,
    detail: remote ? remote.detail : [amount, change, device, reason].filter(Boolean).join(' · '),
  };
}
