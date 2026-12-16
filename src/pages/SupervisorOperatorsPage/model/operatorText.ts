import type { QueueOperator } from '../../../features/supervisor/model/supervisorTypes';
import type { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatMinutes } from '../../../shared/lib/duration';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { minutesSince } from '../../SupervisorQueuePage/model/queueFormat';
import { sinceToday } from './nowRows';

type Translate = ReturnType<typeof useTranslation>['t'];

/** Holat qachondan: «13:15 dan», tanaffusda — «14:15 dan · 22 daq», bugun kirmagan oflayn — «bugun kirmagan». */
export function stateSinceText(t: Translate, operator: QueueOperator, now: number): string | null {
  if (operator.state === 'OFFLINE' && !sinceToday(operator, now)) return t('so.notToday');
  const at = operator.since ? Date.parse(operator.since) : Number.NaN;
  if (Number.isNaN(at)) return null;
  return operator.state === 'BREAK'
    ? t('so.sinceBreak', { time: tashkentClock(at), duration: formatMinutes(t, minutesSince(at, now)) })
    : t('so.since', { time: tashkentClock(at) });
}

/** «Tanaffus · 14:15 dan · 22 daq» — holat nomi va qachondan. */
export function stateLine(t: Translate, operator: QueueOperator, now: number): string {
  return [t(`staff.ops.state.${operator.state}`), stateSinceText(t, operator, now)].filter(Boolean).join(' · ');
}
