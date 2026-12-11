import type { MetricsRow } from '../../../features/adminMetrics/model/metricsTypes';

/** TZ 7 chegarasi (FE-21 «Sifat» qoidasi): kamida 50 lid bo'lsa yaroqli < 60% yoki tasdiq < 25% — qizil. */
export const QUALITY_MIN_LEADS = 50;
export const lowValid = (row: MetricsRow) => (row.leads ?? 0) >= QUALITY_MIN_LEADS && row.validLeadRate !== null && row.validLeadRate < 60;
export const lowApprove = (row: MetricsRow) => (row.leads ?? 0) >= QUALITY_MIN_LEADS && row.approveRate !== null && row.approveRate < 25;

/** Sarlavha va «Jami» dagi sotuvchilar soni — davrda lidi bor sotuvchilar (sotuvchi.dc: «11 tasida lid bor»). */
export const sellersWithLeads = (rows: readonly MetricsRow[]) => rows.filter((row) => (row.leads ?? 0) > 0).length;
