import type { OperatorCallRow } from '../model/operatorCallsTypes';
import type { OperatorAttemptItem } from '../model/operatorTypes';

/**
 * «Mening qo‘ng‘iroqlarim» qatori (operator-qongiroqlarim): «Javob» ustuni va «Natija» ostidagi izoh. Qoidalar sof —
 * sahifa ularni tarjima qiladi.
 */

/**
 * Backend taklif maydonlarini (mahsulot, natija, sabab, keyingi urinish) bermasa — urinishdan (`call.id` bo'yicha)
 * olinadi. Qo'ng'iroqdagi qiymat bo'lsa o'zgarmaydi. Bir bron davridagi bir nechta qo'ng'iroq bitta urinishga
 * bog'lanadi (`attemptId`), urinishda esa bittasi ko'rinadi (`call.id`) — qolganlari shu urinishni ko'rsatgan
 * qo'ng'iroqning `attemptId` si orqali topiladi («Natija kiritilmagan» deb chiqmaydi).
 */
export function enrichCalls(items: readonly OperatorCallRow[], attempts: readonly OperatorAttemptItem[] | undefined): OperatorCallRow[] {
  if (!attempts?.length) return [...items];
  const byCall = new Map(attempts.filter((item) => item.call?.id).map((item) => [String(item.call?.id), item]));
  const byAttempt = new Map<string, OperatorAttemptItem>();
  for (const call of items) {
    const shown = byCall.get(call.id);
    if (shown && call.attemptId) byAttempt.set(call.attemptId, shown);
  }
  return items.map((call) => {
    const attempt = byCall.get(call.id) ?? (call.attemptId ? byAttempt.get(call.attemptId) : undefined);
    if (!attempt) return call;
    return {
      ...call,
      productName: call.productName ?? attempt.productName ?? null,
      outcome: call.outcome ?? attempt.outcome ?? null,
      rejectReason: call.rejectReason ?? attempt.rejectReason ?? null,
      nextAttemptAt: call.nextAttemptAt ?? attempt.nextAttemptAt ?? null,
      comment: call.comment ?? attempt.comment ?? null,
    };
  });
}

/** «Javob» ustuni: javob berdi; javob bermadi, band, o'chiq (TEL-4 — tizim aniqlagan bo'lsa ostida «tizim aniqladi»). */
export type CallAnswer = 'ANSWERED' | 'NO_ANSWER' | 'BUSY' | 'PHONE_OFF' | 'OPERATOR_NO_ANSWER' | 'FAILED';

export function callAnswerOf(call: Pick<OperatorCallRow, 'answeredAt' | 'endReason' | 'outcome' | 'suggestedOutcome'>): CallAnswer {
  if (call.answeredAt) return 'ANSWERED';
  switch (call.endReason) {
    case 'BUSY': return 'BUSY';
    case 'UNREACHABLE': return 'PHONE_OFF';
    case 'OPERATOR_NO_ANSWER': return 'OPERATOR_NO_ANSWER';
    case 'CANCELLED':
    case 'FAILED': return 'FAILED';
    case 'NO_ANSWER': return 'NO_ANSWER';
    default: break;
  }
  const outcome = call.suggestedOutcome ?? call.outcome;
  if (outcome === 'BUSY') return 'BUSY';
  if (outcome === 'PHONE_OFF') return 'PHONE_OFF';
  return 'NO_ANSWER';
}

/** Natijani tizim aniqlagan (TEL-4: javob bermadi, band, o'chiq — server holatidan). */
export const systemDetected = (call: Pick<OperatorCallRow, 'answeredAt' | 'suggestedOutcome'>) => !call.answeredAt && Boolean(call.suggestedOutcome);

/** «Natija» ostidagi izoh turi; sahifa tarjima qiladi. */
export type ResultDetail =
  | { kind: 'ORDER' }
  | { kind: 'DISPUTED'; until: number }
  | { kind: 'REJECTED'; reason: OperatorCallRow['rejectReason'] }
  | { kind: 'LATER'; outcome: 'CALL_LATER' | 'THINKING'; at: number | null }
  | { kind: 'NEXT'; at: number }
  | { kind: 'OUTCOME'; outcome: NonNullable<OperatorCallRow['outcome']> };

const parse = (value: string | null | undefined) => {
  const time = value ? Date.parse(value) : Number.NaN;
  return Number.isNaN(time) ? null : time;
};

/**
 * Dizayndagi izohlar: «buyurtma yaratildi», «Aniq rad etdi · «Kerak emas»», «Keyinroq qiling · ertaga 14:00»,
 * «keyingi urinish 14:31» (javobsiz), «Noto‘g‘ri raqam / ariza bermagan»; nizoli — «nizoli buyurtma · … gacha saqlanadi».
 */
export function resultDetailOf(call: OperatorCallRow, keptUntil: number | null): ResultDetail | null {
  const outcome = call.outcome ?? call.suggestedOutcome ?? null;
  if (call.retention?.dispute && keptUntil !== null) return { kind: 'DISPUTED', until: keptUntil };
  if (!outcome) return null;
  if (outcome === 'CONFIRMED') return { kind: 'ORDER' };
  if (outcome === 'REJECTED') return { kind: 'REJECTED', reason: call.rejectReason ?? null };
  if (outcome === 'CALL_LATER' || outcome === 'THINKING') return { kind: 'LATER', outcome, at: parse(call.nextAttemptAt) };
  if (outcome === 'NO_ANSWER' || outcome === 'BUSY' || outcome === 'PHONE_OFF') {
    const at = parse(call.nextAttemptAt);
    return at === null ? { kind: 'OUTCOME', outcome } : { kind: 'NEXT', at };
  }
  return { kind: 'OUTCOME', outcome };
}
