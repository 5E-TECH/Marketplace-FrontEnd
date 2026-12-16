import { CALLBACK_GRACE_MINUTES, type QueueOperator, type RedListItem } from '../../../features/supervisor/model/supervisorTypes';
import type { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortTime } from '../../../shared/lib/dayTime';
import { tashkentClock } from '../../../shared/lib/tashkentTime';

type Translate = ReturnType<typeof useTranslation>['t'];

// Bugungi vaqt — «13:58», oldingi kun — «11.12, 13:58» (ko'p kun kutgan lid faqat soat bilan chiqmasin).
const clock = (value: string | null | undefined) => (value ? shortTime(value) : '—');

/** Lid egasining ismi: taklif `operatorName`, aks holda `queue-summary` dan. */
export const ownerName = (item: RedListItem, operators: ReadonlyMap<string, QueueOperator>) =>
  item.operatorName ?? (item.operatorId ? operators.get(item.operatorId)?.name ?? null : null);

/** «Nega qizil» ostidagi qator: «ariza 13:58» yoki «14:21 · Feruza Y., tanaffusda». */
export function whySub(t: Translate, item: RedListItem, operators: ReadonlyMap<string, QueueOperator>): string {
  if (item.reason === 'NEW_WAITING') return t('rl.why.applied', { time: clock(item.createdAt ?? item.since) });
  const name = ownerName(item, operators);
  if (!name) return clock(item.since);
  const live = item.operatorId ? operators.get(item.operatorId) : undefined;
  const state = item.operatorState ?? live?.state ?? null;
  const talking = state === 'ONLINE' && live?.activity?.kind === 'IN_CALL';
  const stateText = talking ? t('rl.state.IN_CALL') : state ? t(`rl.state.${state}`) : null;
  return stateText ? t('rl.why.owner', { time: clock(item.since), name, state: stateText }) : `${clock(item.since)} · ${name}`;
}

/** «Hozir» ustuni: navbatdagi o'rni yoki kimda va qachon navbatga qaytadi. */
export function nowCell(t: Translate, item: RedListItem, operators: ReadonlyMap<string, QueueOperator>): { main: string; sub: string | null } {
  const position = item.queuePosition;
  if (position !== null) {
    const main = position === 1 ? t('rl.now.next') : t('rl.now.queue', { position });
    if (item.reason === 'NEW_WAITING') return { main, sub: position > 1 ? t('rl.now.ahead', { count: position - 1 }) : null };
    // Navbatga qaytgan rejalashtirilgan qo'ng'iroq: vaqti + 15 daqiqa (4-qoida).
    const returned = Date.parse(item.since) + CALLBACK_GRACE_MINUTES * 60_000;
    return { main, sub: Number.isNaN(returned) ? null : t('rl.now.returned', { time: tashkentClock(returned) }) };
  }
  const name = ownerName(item, operators);
  return {
    main: name ? t('rl.now.owner', { name }) : t('rl.now.outside'),
    sub: item.returnsToQueueAt ? t('rl.now.returns', { time: clock(item.returnsToQueueAt) }) : null,
  };
}

/** Telefon kartasining pastki qatori: «Navbatda, 14-o‘rin · ariza 13:58» yoki egasi. */
export function cardSub(t: Translate, item: RedListItem, operators: ReadonlyMap<string, QueueOperator>): string {
  if (item.reason === 'NEW_WAITING' && item.queuePosition !== null) {
    return t('rl.card.queue', { position: item.queuePosition, time: clock(item.createdAt ?? item.since) });
  }
  return whySub(t, item, operators);
}
