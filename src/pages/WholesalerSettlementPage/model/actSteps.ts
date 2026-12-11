import { lastDispute, openDispute } from '../../../features/wholesalerCabinet/lib/settlementView';
import type { CabinetSettlementAct } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

export type StepState = 'done' | 'current' | 'todo' | 'cancelled';

export interface ActStep {
  key: 'created' | 'response' | 'exported' | 'paid';
  title: string;
  sub: string;
  state: StepState;
}

/**
 * «Akt yo'li» (optovik-akt — chizilmagan, postavka kartasi uslubida): akt tuzildi → javobingiz → bank fayli → to'landi.
 * Javob o'tkazmani to'xtatmaydi (BE-46): bank fayli javobni kutmaydi, shuning uchun «hozir» — birinchi bajarilmagan bosqich.
 */
export function actSteps(t: Translate, act: CabinetSettlementAct): ActStep[] {
  const { settlement } = act;
  const status = settlement.status;
  const closed = status === 'PAID' || status === 'NETTED' || status === 'VOID';
  const open = openDispute(act);
  const answered = lastDispute(act);

  const response = ((): Omit<ActStep, 'key'> => {
    if (act.acceptedAt) return { title: t('wp.card.step.responseAccepted'), sub: tashkentDateTime(act.acceptedAt), state: 'done' };
    if (open) return { title: t('wp.card.step.responseDisputed'), sub: tashkentDateTime(open.createdAt), state: 'current' };
    if (answered?.answeredAt) return { title: t('wp.card.step.response'), sub: t('wp.act.answeredLine', { when: tashkentDateTime(answered.answeredAt) }), state: closed ? 'done' : 'current' };
    if (status === 'VOID' || status === 'NETTED') return { title: t('wp.card.step.response'), sub: t('wp.acts.response.void'), state: 'cancelled' };
    if (closed) return { title: t('wp.card.step.response'), sub: t('wp.card.step.notRequired'), state: 'todo' };
    return { title: t('wp.card.step.response'), sub: t('wp.card.step.waiting'), state: 'current' };
  })();

  const exported = ((): Omit<ActStep, 'key'> => {
    if (status === 'VOID') return { title: t('wp.card.step.void'), sub: t('wp.act.noTransferLine'), state: 'cancelled' };
    if (status === 'NETTED') return { title: t('wp.card.step.netted'), sub: t('wp.act.noTransferLine'), state: 'done' };
    if (settlement.exportedAt) return { title: t('wp.card.step.exported'), sub: tashkentDateTime(settlement.exportedAt), state: 'done' };
    return { title: t('wp.card.step.exported'), sub: t('wp.card.step.mondayFile'), state: 'todo' };
  })();

  const paid = ((): Omit<ActStep, 'key'> => {
    if (settlement.paidAt) return { title: t('wp.card.step.paid'), sub: tashkentDateTime(settlement.paidAt), state: 'done' };
    if (status === 'VOID' || status === 'NETTED') return { title: t('wp.card.step.paid'), sub: t('wp.act.noTransferLine'), state: 'cancelled' };
    return { title: t('wp.card.step.paid'), sub: t('wp.card.step.waiting'), state: 'todo' };
  })();

  const steps: ActStep[] = [
    { key: 'created', title: t('wp.card.step.created'), sub: tashkentDateTime(settlement.createdAt), state: 'done' },
    { key: 'response', ...response },
    { key: 'exported', ...exported },
    { key: 'paid', ...paid },
  ];
  // Javob kutilmasa (qabul qilingan yoki yopilgan) — birinchi «keyin» bosqichi «hozir».
  if (!closed && !steps.some((step) => step.state === 'current')) {
    const next = steps.find((step) => step.state === 'todo');
    if (next) next.state = 'current';
  }
  return steps;
}
