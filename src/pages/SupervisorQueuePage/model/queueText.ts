import type { QueueLead, QueueOperator } from '../../../features/supervisor/model/supervisorTypes';
import type { useTranslation } from '../../../shared/i18n/useTranslation';
import { countdown, untilParts } from './queueFormat';

type Translate = ReturnType<typeof useTranslation>['t'];

/** Operator holati qisqa: «tanaffusda», «suhbatda», «qo‘ng‘iroqda», «natija kiritmoqda». */
export function presence(t: Translate, operator: QueueOperator | undefined): string | null {
  if (!operator) return null;
  if (operator.state !== 'ONLINE') return t(`staff.block.state.${operator.state}`);
  switch (operator.activity?.kind) {
    case 'IN_CALL': return t('nq.activity.IN_CALL');
    case 'RINGING':
    case 'CONNECTING': return t('nq.activity.calling');
    case 'WRAP_UP': return t('nq.activity.WRAP_UP');
    default: return t('nq.activity.idle');
  }
}

/** Bronda: operator shu lid bilan hozir nima qilyapti («suhbatda 03:05», «jiringlamoqda»); hali qilmagan — kulrang. */
export function bookedActivity(t: Translate, lead: QueueLead, operator: QueueOperator | undefined, now: number): { text: string; muted: boolean } {
  const activity = operator?.activity && operator.activity.leadId === lead.id ? operator.activity : null;
  if (activity?.kind === 'IN_CALL') {
    const since = activity.since ? Date.parse(activity.since) : Number.NaN;
    return { text: Number.isNaN(since) ? t('nq.activity.IN_CALL') : t('nq.activity.IN_CALL_TIME', { time: countdown(now - since) }), muted: false };
  }
  if (activity && activity.kind !== 'IDLE') return { text: t(`nq.activity.${activity.kind}`), muted: false };
  return { text: t('nq.activity.notCalled'), muted: true };
}

/** «3 daqiqadan keyin», «1 soat 8 daqiqadan keyin». */
export function untilText(t: Translate, at: number, now: number): string {
  const { hours, minutes } = untilParts(at, now);
  if (!hours) return t('nq.sched.inMinutes', { minutes });
  return minutes ? t('nq.sched.inHoursMinutes', { hours, minutes }) : t('nq.sched.inHours', { hours });
}
