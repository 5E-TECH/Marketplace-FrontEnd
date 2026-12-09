import { HOLD_LIMIT_DAYS, holdDay } from './fraudTime';
import type {
  FeeHold,
  FeeHoldCounts,
  FraudAction,
  FraudActionKind,
  FraudDecisionAction,
  FraudDecisionInfo,
  FraudDisplayStatus,
  FraudIncident,
  FraudIncidentDetail,
  QualityEvidence,
  SpamEvidence,
} from '../model/fraudTypes';

const num = (value: unknown, fallback = 0): number => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value : typeof value === 'number' ? String(value) : null);

/** Hodisaga tegishli choralar (detail `actions` — shu hodisa va shu sahifa bo'yicha, eng yangisi birinchi). */
const ownActions = (incidentId: string, actions: readonly FraudAction[]) => actions.filter((action) => action.incidentId === incidentId);

/**
 * Hodisa lidida faol ushlov: taklif `feeHeld`; kelmasa — shu hodisaning oxirgi HOLD_FEE / RELEASE_FEE chorasi;
 * ro'yxatda choralar yo'q — tizim ochgan SELF_ORDER (backend lid yozilganda haqni o'zi ushlaydi).
 */
export function hasActiveHold(incident: FraudIncident, actions?: readonly FraudAction[]): boolean {
  if (typeof incident.feeHeld === 'boolean') return incident.feeHeld;
  if (incident.status !== 'OPEN' || !incident.leadId) return false;
  if (actions) {
    const last = ownActions(incident.id, actions).find((action) => action.action === 'HOLD_FEE' || action.action === 'RELEASE_FEE');
    return last?.action === 'HOLD_FEE';
  }
  return incident.rule === 'SELF_ORDER' && incident.detectedBy === null;
}

/** Ekrandagi holat (dizayn №174): 3 ta backend holati va ushlov / kim ochgani. */
export function displayStatus(incident: FraudIncident, actions?: readonly FraudAction[]): FraudDisplayStatus {
  if (incident.status === 'RESOLVED') return 'RESOLVED';
  if (incident.status === 'DISMISSED') return 'DISMISSED';
  if (hasActiveHold(incident, actions)) return 'FEE_HELD';
  return incident.detectedBy ? 'REVIEW' : 'AWAITING';
}

const DECISIONS: readonly FraudActionKind[] = ['WARN', 'STOP_STREAM', 'RELEASE_FEE', 'BLOCK_AFFILIATE', 'REVOKE_BONUS', 'DISMISS', 'HOLD_FEE'];

/** Yopilgan hodisa qarori: taklif `decision`, kelmasa — shu hodisaning admin qilgan oxirgi chorasi. */
export function decisionOf(detail: FraudIncidentDetail): FraudDecisionInfo | null {
  if (detail.decision) return detail.decision;
  if (detail.status === 'OPEN') return null;
  const action = ownActions(detail.id, detail.actions).find((item) => item.actorId !== null && DECISIONS.includes(item.action));
  if (!action) return detail.closedAt ? { action: detail.status === 'DISMISSED' ? 'DISMISS' : 'WARN', reason: '', actorId: detail.closedBy, actorName: detail.closedByName, at: detail.closedAt } : null;
  return { action: action.action, reason: action.reason.replace(/^Asossiz: /, ''), actorId: action.actorId, actorName: action.actorName, at: action.createdAt };
}

/** Ro'yxatdagi yopilgan hodisa: qaysi chora va kim (taklif `decision`; kelmasa holatdan). */
export function listDecision(incident: FraudIncident): FraudActionKind | null {
  if (incident.decision) return incident.decision.action;
  if (incident.status === 'DISMISSED') return 'DISMISS';
  return null;
}

// ── Qaror variantlari: hodisaga mos kelmagan chora backendda 400 FRAUD_ACTION_NOT_APPLICABLE ──

export type DecisionVariant =
  | 'STOP' | 'WARN_AGAIN' | 'BLOCK' | 'WARN_STEP' | 'STOP_SHORT' | 'BLOCK_SHORT'
  | 'RELEASE' | 'WARN_HOLD' | 'BLOCK_HOLD' | 'REVOKE' | 'HOLD';

export interface DecisionOption {
  action: FraudDecisionAction;
  /** Matn turi: sarlavha va izoh (`fr.opt.{variant}.title|desc`). */
  variant: DecisionVariant;
}

/** Hodisa obyektlari bo'yicha bajarib bo'ladigan chora (backend `need(...)`). */
export function isApplicable(action: FraudDecisionAction, incident: FraudIncident, held: boolean): boolean {
  switch (action) {
    case 'WARN':
    case 'BLOCK_AFFILIATE':
      return Boolean(incident.affiliateId);
    case 'STOP_STREAM':
      return Boolean(incident.streamId && incident.affiliateId);
    case 'HOLD_FEE':
      return Boolean(incident.leadId && incident.affiliateId) && !held;
    case 'RELEASE_FEE':
      return Boolean(incident.leadId) && held;
    case 'REVOKE_BONUS':
      return Boolean(incident.operatorId);
    case 'DISMISS':
      return true;
  }
}

/**
 * Qoidaga mos choralar (dizayn: Sifatsiz trafik — to'xtatish / yana ogohlantirish / bloklash; Spam — ogohlantirish /
 * to'xtatish / bloklash; O'z buyurtmasi — qo'yib yuborish / ogohlantirish / bloklash; Soxta tasdiq — bonus).
 * Dizaynda chizilmagan qoidalar — hodisa obyektlaridan [savol]. «Asossiz» — alohida tugma.
 */
export function decisionOptions(incident: FraudIncident, held: boolean, warnedBefore: boolean): DecisionOption[] {
  const list: DecisionOption[] = (() => {
    switch (incident.rule) {
      case 'QUALITY':
        return incident.proposedAction === 'STOP_STREAM' || warnedBefore
          ? [{ action: 'STOP_STREAM', variant: 'STOP' }, { action: 'WARN', variant: 'WARN_AGAIN' }, { action: 'BLOCK_AFFILIATE', variant: 'BLOCK' }]
          : [{ action: 'WARN', variant: 'WARN_STEP' }, { action: 'STOP_STREAM', variant: 'STOP' }, { action: 'BLOCK_AFFILIATE', variant: 'BLOCK' }];
      case 'SPAM_IP':
        return [{ action: 'WARN', variant: 'WARN_STEP' }, { action: 'STOP_STREAM', variant: 'STOP_SHORT' }, { action: 'BLOCK_AFFILIATE', variant: 'BLOCK_SHORT' }];
      case 'SELF_ORDER':
        return [{ action: 'RELEASE_FEE', variant: 'RELEASE' }, { action: 'HOLD_FEE', variant: 'HOLD' }, { action: 'WARN', variant: 'WARN_HOLD' }, { action: 'BLOCK_AFFILIATE', variant: 'BLOCK_HOLD' }];
      case 'FAKE_CONFIRM':
        return [{ action: 'REVOKE_BONUS', variant: 'REVOKE' }];
      default:
        return [
          { action: 'WARN', variant: 'WARN_STEP' },
          { action: 'STOP_STREAM', variant: 'STOP_SHORT' },
          { action: 'RELEASE_FEE', variant: 'RELEASE' },
          { action: 'HOLD_FEE', variant: 'HOLD' },
          { action: 'BLOCK_AFFILIATE', variant: 'BLOCK_SHORT' },
          { action: 'REVOKE_BONUS', variant: 'REVOKE' },
        ];
    }
  })();
  return list.filter((option) => isApplicable(option.action, incident, held));
}

/** Sukut tanlov: tizim taklifi (QUALITY — `proposedAction`), aks holda birinchi variant. */
export function defaultOption(options: readonly DecisionOption[], incident: FraudIncident): FraudDecisionAction | null {
  // Haq allaqachon ushlangan (zinaning 2-qadami) — dizayn bo'yicha keyingi qadam, bloklash tanlangan turadi.
  // `RELEASE_FEE` varianti faqat faol ushlovda bor (`isApplicable`).
  const held = options.some((option) => option.action === 'RELEASE_FEE');
  if (incident.rule === 'SELF_ORDER' && held && options.some((option) => option.action === 'BLOCK_AFFILIATE')) return 'BLOCK_AFFILIATE';
  const proposed = options.find((option) => option.action === incident.proposedAction);
  return proposed?.action ?? options[0]?.action ?? null;
}

/** Xavfli chora — tasdiq oynasi (BT 2.3 14-qoida): sahifani to'xtatish va bloklash. */
export const needsConfirm = (action: FraudDecisionAction) => action === 'STOP_STREAM' || action === 'BLOCK_AFFILIATE';

/**
 * Jazo zinasi (TZ 7): 1 — ogohlantirish, 2 — haqni ushlab turish, 3 — bloklash. Sotuvchining oldingi choralari
 * (`GET /admin/fraud/actions?affiliateId=`) bo'yicha; yo'q bo'lsa — 0 (birinchi hodisa).
 */
export function ladderStep(actions: readonly FraudAction[], exceptIncidentId?: string): 0 | 1 | 2 | 3 {
  const own = actions.filter((action) => action.actorId !== null || action.action === 'HOLD_FEE');
  if (own.some((action) => action.action === 'BLOCK_AFFILIATE')) return 3;
  if (own.some((action) => action.action === 'HOLD_FEE' && action.incidentId !== exceptIncidentId)) return 2;
  if (own.some((action) => action.action === 'WARN' || action.action === 'STOP_STREAM')) return 1;
  return 0;
}

// ── Dalil o'quvchilari ──

export function readQuality(evidence: Record<string, unknown>): QualityEvidence | null {
  if (typeof evidence.leads !== 'number') return null;
  const thresholds = (evidence.thresholds ?? {}) as Record<string, unknown>;
  return {
    from: text(evidence.from),
    to: text(evidence.to),
    leads: num(evidence.leads),
    valid: num(evidence.valid),
    invalid: num(evidence.invalid),
    duplicate: num(evidence.duplicate),
    confirmed: num(evidence.confirmed),
    rejected: num(evidence.rejected),
    noContact: num(evidence.noContact),
    callback: num(evidence.callback),
    validRate: num(evidence.validRate),
    confirmRate: num(evidence.confirmRate),
    thresholds: { minLeads: num(thresholds.minLeads, 50), validPercent: num(thresholds.validPercent, 60), confirmPercent: num(thresholds.confirmPercent, 25) },
  };
}

export function readSpam(evidence: Record<string, unknown>): SpamEvidence {
  return {
    ip: text(evidence.ip),
    windowMinutes: num(evidence.windowMinutes, 10),
    leadsInWindow: num(evidence.leadsInWindow),
    lastLeadId: text(evidence.lastLeadId),
    firstAt: text(evidence.firstAt),
    lastAt: text(evidence.lastAt),
    devices: typeof evidence.devices === 'number' ? evidence.devices : null,
    queued: typeof evidence.queued === 'number' ? evidence.queued : null,
    confirmed: typeof evidence.confirmed === 'number' ? evidence.confirmed : null,
  };
}

/** Qo'lda ochilgan hodisa dalili — `evidence.note` (backend: sabab shu yerga yoziladi). */
export const readNote = (evidence: Record<string, unknown>): string | null => text(evidence.note);

/** Sahifa kodi: taklif `streamCode`, kelmasa — QUALITY xulosasidan («Sahifa m5t8kd: …»), oxiri — `#id`. */
export function streamCodeOf(incident: Pick<FraudIncident, 'streamCode' | 'summary' | 'streamId'>): string | null {
  if (incident.streamCode) return incident.streamCode;
  const match = /^Sahifa (\S+):/.exec(incident.summary);
  if (match) return match[1];
  return incident.streamId ? `#${incident.streamId}` : null;
}

/** Xulosadagi lid raqami: backend «Lid #1242» → dizayn «Lid L-1242». */
export const summaryText = (summary: string) => summary.replace(/#(\d+)/g, 'L-$1');

/** 409 «Bu qoida bo‘yicha ochiq hodisa bor (#12)» → «12». */
export function conflictIncidentId(message: string | null | undefined): string | null {
  return message ? /#(\d+)/.exec(message)?.[1] ?? null : null;
}

// ── Ushlab turilgan haqlar: taklif endpointi yo'q bo'lsa — choralar tarixidan ──

/**
 * `HOLD_FEE` choralaridan haqlar (backend `activeHolds` mantig'i): keyingi `RELEASE_FEE` — qo'yib yuborildi;
 * sotuvchini bloklash — bekor qilindi. Summa choralarda yo'q — `null`.
 */
export function holdsFromActions(actions: readonly FraudAction[]): FeeHold[] {
  const ordered = [...actions].sort((a, b) => Number(a.id) - Number(b.id) || a.createdAt.localeCompare(b.createdAt));
  const holds = new Map<string, FeeHold>();
  for (const action of ordered) {
    if (action.targetType === 'LEAD' && action.action === 'HOLD_FEE') {
      holds.set(action.target, {
        leadId: action.target, affiliateId: action.affiliateId, affiliateName: action.affiliateName, streamId: null,
        streamCode: action.streamCode, productName: null, rule: null, incidentId: action.incidentId, status: 'HELD',
        reason: action.reason, heldAt: action.createdAt, heldBy: action.actorId, heldByName: action.actorName,
        decidedAt: null, decidedBy: null, decidedByName: null, decidedVia: null, decisionReason: null, amount: null, delivered: false,
      });
      continue;
    }
    if (action.targetType === 'LEAD' && action.action === 'RELEASE_FEE') {
      const hold = holds.get(action.target);
      if (hold?.status === 'HELD') {
        const dismissed = action.reason.startsWith('Asossiz: ');
        Object.assign(hold, { status: 'RELEASED', decidedAt: action.createdAt, decidedBy: action.actorId, decidedByName: action.actorName, decidedVia: dismissed ? 'DISMISS' : 'RELEASE_FEE', decisionReason: action.reason });
      }
      continue;
    }
    if (action.action === 'BLOCK_AFFILIATE') {
      for (const hold of holds.values()) {
        if (hold.status === 'HELD' && hold.affiliateId && hold.affiliateId === action.affiliateId) {
          Object.assign(hold, { status: 'CANCELLED', decidedAt: action.createdAt, decidedBy: action.actorId, decidedByName: action.actorName, decidedVia: 'BLOCK_AFFILIATE', decisionReason: action.reason });
        }
      }
    }
  }
  return [...holds.values()].sort((a, b) => b.heldAt.localeCompare(a.heldAt));
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** KPI: ushlab turilgan, 7 kunda qo'yib yuborilgan, bekor qilingan, 30 kundan oshgan. */
export function holdCounts(items: readonly FeeHold[], now = Date.now()): FeeHoldCounts {
  const sum = (list: readonly FeeHold[]) => {
    const amounts = list.map((item) => item.amount).filter((value): value is number => value !== null);
    return amounts.length ? amounts.reduce((total, value) => total + value, 0) : null;
  };
  const held = items.filter((item) => item.status === 'HELD');
  const cancelled = items.filter((item) => item.status === 'CANCELLED').sort((a, b) => (b.decidedAt ?? '').localeCompare(a.decidedAt ?? ''));
  const last = cancelled[0];
  return {
    held: held.length,
    heldAmount: sum(held),
    releasedWeek: items.filter((item) => item.status === 'RELEASED' && item.decidedAt && now - Date.parse(item.decidedAt) <= WEEK_MS).length,
    cancelled: cancelled.length,
    cancelledAmount: sum(cancelled),
    lastCancelled: last ? { affiliateId: last.affiliateId, affiliateName: last.affiliateName, decidedAt: last.decidedAt, decidedVia: last.decidedVia } : null,
    overdue: held.filter((item) => holdDay(item.heldAt, now) > HOLD_LIMIT_DAYS).length,
  };
}
