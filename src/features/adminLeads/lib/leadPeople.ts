import { shortOptionalName as shortName } from '../../../shared/lib/personName';
import type { AdminLeadCard, AdminLeadsPage } from '../model/adminLeadTypes';

/**
 * Operator va sotuvchi ismlari — dizayndagidek qisqa («Dilnoza Rahimova» → «Dilnoza R.»; admin-lidlar, admin-lid-karta).
 * Backend to'liq ism beradi. Mijoz ismi va «Tizim» o'zgarmaydi.
 */
export function shortLeadPageNames(page: AdminLeadsPage): AdminLeadsPage {
  return {
    ...page,
    items: page.items.map((item) => ({ ...item, affiliateName: shortName(item.affiliateName), operatorName: shortName(item.operatorName) })),
    review: page.review ? { ...page.review, affiliateName: shortName(page.review.affiliateName) } : page.review,
  };
}

export function shortLeadCardNames(card: AdminLeadCard): AdminLeadCard {
  return {
    ...card,
    history: Array.isArray(card.history) ? card.history.map((entry) => ({ ...entry, actor: shortName(entry.actor) })) : card.history,
    attempts: Array.isArray(card.attempts) ? card.attempts.map((attempt) => ({ ...attempt, operatorName: shortName(attempt.operatorName) })) : card.attempts,
    attemptLog: card.attemptLog?.map((attempt) => ({ ...attempt, operatorName: shortName(attempt.operatorName) })),
    operator: card.operator ? { ...card.operator, name: shortName(card.operator.name) } : card.operator,
    stream: card.stream ? { ...card.stream, affiliateName: shortName(card.stream.affiliateName) } : card.stream,
    mergedInto: card.mergedInto ? { ...card.mergedInto, affiliateName: shortName(card.mergedInto.affiliateName), operatorName: shortName(card.mergedInto.operatorName) } : card.mergedInto,
    reopened: card.reopened ? { ...card.reopened, by: shortName(card.reopened.by) } : card.reopened,
    affiliateName: shortName(card.affiliateName),
    closedBy: card.closedBy ? { ...card.closedBy, name: shortName(card.closedBy.name) } : card.closedBy,
  };
}
