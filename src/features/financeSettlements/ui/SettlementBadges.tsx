import { CircleCheck, CircleMinus, Clock, Reply } from 'lucide-react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { ACT_BADGE } from '../../wholesalerCabinet/lib/settlementView';
import { responseOf } from '../lib/settlementResponse';
import type { FinanceAct, FinanceSettlement } from '../model/financeSettlementTypes';
import styles from './settlementBadges.module.css';

/**
 * Akt pul holati (BE-33): nomi va rangi optovik kabinetidagi bilan bir xil (`wp.act.state.*`, `ACT_BADGE`) — moliya
 * «Bank faylida» deganda optovik ham «Bank faylida» ko'radi.
 */
export function SettlementStateBadge({ status }: { status: FinanceSettlement['status'] }) {
  const { t } = useTranslation();
  const badge = ACT_BADGE[status];
  return <Badge tone={badge.tone} icon={badge.icon} testId="fws-state">{t(`wp.act.state.${status}`)}</Badge>;
}

const RESPONSE_BADGE = {
  open: { tone: 'warning', icon: Clock },
  accepted: { tone: 'success', icon: CircleCheck },
  answered: { tone: 'info', icon: Reply },
  none: { tone: 'muted', icon: CircleMinus },
} as const;

/** «Optovik javobi» belgisi: so'z va vaqt (e'tiroz bo'lsa — matnning boshi, to'liq matn `title` da). */
export function ResponseBadge({ act, compact = false }: { act: Pick<FinanceAct, 'acceptedAt' | 'disputes'> | null | undefined; compact?: boolean }) {
  const { t } = useTranslation();
  if (!act) return <span className={styles.pending} aria-busy>…</span>;
  const response = responseOf(act);
  const badge = RESPONSE_BADGE[response.kind];
  const comment = response.comment && response.comment.length > 80 ? `${response.comment.slice(0, 79)}…` : response.comment;
  return (
    <span className={styles.response} data-testid="fws-response" data-kind={response.kind}>
      <Badge tone={badge.tone} icon={badge.icon}>{t(`fws.response.${response.kind}`)}</Badge>
      {!compact && (response.when || comment) ? (
        <span className={styles.responseSub} title={response.comment ?? undefined}>
          {[response.when ? tashkentDateTime(response.when) : null, comment ? `«${comment}»` : null].filter(Boolean).join(' · ')}
        </span>
      ) : null}
    </span>
  );
}
