import { displayStatus, listDecision, readSpam, streamCodeOf } from '../../../features/adminFraud/lib/fraudLogic';
import { dayClock, relativeDayClock } from '../../../features/adminFraud/lib/fraudTime';
import type { FraudAction, FraudIncident } from '../../../features/adminFraud/model/fraudTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { leadNumber } from '../../../shared/lib/leadNumber';

export type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;
export type NameOf = (id: string | null | undefined, given?: string | null) => string | null;

/** Foydalanuvchi kodi («U-1932»): qo'lda ochilgan hodisalarda sahifa o'rniga. */
export const userCode = (id: string | null | undefined) => (id ? `U-${id}` : '—');

/** Tizim tekshiradigan qoidalar — ro'yxatda sahifa kodi bilan. */
const PAGE_RULES = new Set(['QUALITY', 'SPAM_IP', 'SELF_ORDER']);

/** Ro'yxat sarlavhasi: qoida nomi (spam — to'liq ifoda). */
export function incidentTitle(incident: FraudIncident, t: Translate): string {
  return incident.rule === 'SPAM_IP' ? t('fr.list.spamTitle') : t(`fr.rule.${incident.rule}`);
}

/** «Diyor S. · sahifa m5t8kd», «Temur K. · operator», «Elchi sverkasi · L-1049», «Bobur Y. · U-1932». */
export function incidentSub(incident: FraudIncident, name: NameOf, t: Translate): string {
  if (incident.rule === 'FAKE_CONFIRM') return `${name(incident.operatorId, incident.operatorName) ?? '—'} · ${t('fr.list.operator')}`;
  if (incident.rule === 'COURIER_CASH') return [t('fr.list.courier'), incident.leadId ? leadNumber(incident.leadId) : null].filter(Boolean).join(' · ');
  const affiliate = name(incident.affiliateId, incident.affiliateName) ?? '—';
  if (!PAGE_RULES.has(incident.rule)) return incident.affiliateId ? `${affiliate} · ${userCode(incident.affiliateId)}` : affiliate;
  const code = streamCodeOf(incident);
  const parts = [affiliate, code ? t('fr.list.page', { code }) : null];
  if (incident.rule === 'SELF_ORDER' && incident.leadId) parts.push(leadNumber(incident.leadId));
  return parts.filter(Boolean).join(' · ');
}

/** Qatorning uchinchi satri: ochiq — vaqt va tizim taklifi / kim ochgan; yopilgan — qachon, qaror, kim. */
export function incidentMeta(incident: FraudIncident, name: NameOf, t: Translate, now: number): string {
  const today = (clock: string) => t('fr.list.today', { clock });
  if (incident.status !== 'OPEN') {
    const decision = listDecision(incident);
    const actor = name(incident.closedBy ?? incident.decision?.actorId, incident.closedByName ?? incident.decision?.actorName);
    return [relativeDayClock(incident.closedAt, today, now), decision ? t(`fr.action.${decision}`) : null, actor].filter(Boolean).join(' · ');
  }
  const time = relativeDayClock(incident.detectedAt, today, now);
  let tail: string | null = null;
  if (incident.detectedBy) tail = t('fr.list.manual', { name: name(incident.detectedBy, incident.detectedByName) ?? '—' });
  else if (displayStatus(incident) === 'FEE_HELD') tail = t('fr.list.held');
  else if (incident.rule === 'SPAM_IP') tail = t('fr.list.spamLeads', { count: readSpam(incident.evidence).leadsInWindow });
  else if (incident.proposedAction) tail = t('fr.list.proposed', { action: t(`fr.proposed.${incident.proposedAction}`) });
  return tail ? `${time} · ${tail}` : time;
}

/** «bugun, 14:20 · tizim» yoki «13.01, 18:00 · Nodira K.». */
export function detectedText(incident: FraudIncident, name: NameOf, t: Translate, now: number): string {
  const time = relativeDayClock(incident.detectedAt, (clock) => t('fr.list.today', { clock }), now);
  return incident.detectedBy ? t('fr.dd.admin', { time, name: name(incident.detectedBy, incident.detectedByName) ?? '—' }) : t('fr.dd.system', { time });
}

/** Tarix «Kimga» ustuni: ism va izoh («sahifa h2q7vz · 7 ariza», «mijoz», «U-1932 · 1 sahifa to‘xtadi»). */
export function actionTarget(action: FraudAction, name: NameOf, t: Translate): { main: string; sub: string } {
  const evidence = (action.evidence ?? {}) as Record<string, unknown>;
  const count = (key: string) => {
    const value = evidence[key];
    return typeof value === 'number' ? value : null;
  };
  if (action.targetType === 'PHONE') return { main: action.targetName || action.target, sub: t('fr.history.customer') };
  if (action.targetType === 'OPERATOR') return { main: name(action.target, action.targetName) ?? userCode(action.target), sub: t('fr.history.operator') };
  const main = name(action.affiliateId, action.affiliateName) ?? '—';
  if (action.targetType === 'AFFILIATE') {
    const stopped = count('streamsStopped');
    return { main, sub: [userCode(action.affiliateId ?? action.target), stopped !== null ? t('fr.history.stopped', { count: stopped }) : null].filter(Boolean).join(' · ') };
  }
  const code = action.streamCode ?? (action.targetType === 'STREAM' ? `#${action.target}` : null);
  const parts = [code ? t('fr.history.page', { code }) : null];
  if (action.targetType === 'LEAD') parts.push(leadNumber(action.target));
  const leads = count('leads') ?? count('leadsInWindow');
  if (action.targetType === 'IP' && leads !== null) parts.push(t('fr.history.leads', { count: leads }));
  if (action.targetType === 'IP' && !code) parts.push(action.target);
  return { main, sub: parts.filter(Boolean).join(' · ') };
}

/** Qisqa vaqt («14.01, 12:40») — tarix jadvali. */
export const historyTime = (value: string) => dayClock(value);

/** «L-1242», «l1242», «1242» → «1242»; boshqasi — `null`. */
export function parseLeadInput(value: string): string | null {
  const match = /^\s*(?:l\s*-?\s*)?(\d{1,12})\s*$/i.exec(value);
  return match ? match[1] : null;
}
