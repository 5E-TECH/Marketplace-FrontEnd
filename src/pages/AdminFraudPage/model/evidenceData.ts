import type { MetricsRow } from '../../../features/adminFraud/api/fraudApi';
import { useMetricsQuery } from '../../../features/adminFraud/api/fraudQueries';
import { readQuality, summaryText } from '../../../features/adminFraud/lib/fraudLogic';
import { periodRange, shortDay } from '../../../features/adminFraud/lib/fraudTime';
import type { FraudIncidentDetail, QualityEvidence } from '../../../features/adminFraud/model/fraudTypes';
import type { NameOf, Translate } from './incidentText';

/** Ulush foizda, butun songacha: 8 / 19 → 42. */
export const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

/** Ogohlantirishdan keyingi o'lchov: dalil `from` — shu sahifaga berilgan ogohlantirish vaqti. */
export function warnAt(detail: FraudIncidentDetail, evidence: QualityEvidence): string | null {
  if (!evidence.from) return null;
  const from = Date.parse(evidence.from);
  const warn = detail.actions.find((action) => action.action === 'WARN' && Math.abs(Date.parse(action.createdAt) - from) < 60_000);
  return warn ? warn.createdAt : null;
}

/** Operator 7 kunlik ko'rsatkichlari (`GET /admin/metrics?groupBy=OPERATOR`) — sarlavha va dalil uchun. */
export function useOperatorWeek(operatorId: string | null | undefined, now: number) {
  const week = periodRange('7', now);
  const metrics = useMetricsQuery(operatorId && week ? { ...week, groupBy: 'OPERATOR' } : null);
  const row: MetricsRow | null = metrics.data?.leads.rows.find((item) => item.key === operatorId) ?? null;
  const totals = metrics.data?.leads.totals ?? null;
  if (!row || !totals) return null;
  const done = row.delivered + row.refused;
  const teamDone = totals.delivered + totals.refused;
  return {
    row,
    totals,
    done,
    teamDone,
    refusedRate: percent(row.refused, done),
    teamRefusedRate: percent(totals.refused, teamDone),
  };
}

/** Sarlavha (h2): sifatsiz trafik va boshqalar — backend xulosasi, soxta tasdiq — operator ko'rsatkichi. */
export function useIncidentHeading(detail: FraudIncidentDetail | undefined, name: NameOf, t: Translate, now: number): string {
  const week = useOperatorWeek(detail?.rule === 'FAKE_CONFIRM' ? detail.operatorId : null, now);
  if (!detail) return '';
  if (detail.rule === 'FAKE_CONFIRM' && week) {
    return t('fr.ev.fake.title', { name: name(detail.operatorId, detail.operatorName) ?? '—', rate: week.refusedRate, team: week.teamRefusedRate });
  }
  return summaryText(detail.summary);
}

/** Qisqa sana («11.01») — qaror loyihasi uchun. */
export const warnDay = (detail: FraudIncidentDetail) => {
  const evidence = readQuality(detail.evidence);
  const warned = evidence ? warnAt(detail, evidence) : null;
  return warned ? shortDay(warned) : null;
};
