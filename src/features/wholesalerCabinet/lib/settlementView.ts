import { CircleCheck, CircleDot, CircleMinus, Clock, Landmark, Reply, type LucideIcon } from 'lucide-react';
import type { BadgeTone } from '../../../shared/ui/Badge/Badge';
import type { CabinetSettlement, CabinetSettlementAct } from '../model/cabinetTypes';
import type { ActView, SettlementDispute } from '../model/paymentTypes';

/**
 * Akt-sverka ko'rinishi (optovik-tolovlar holatlar 3): BE-33 holati (READY · EXPORTED · PAID · NETTED · VOID) va
 * optovik javobi (BE-46: `acceptedAt`, e'tiroz OPEN · ANSWERED) bitta belgiga yig'iladi.
 */

/**
 * O'tkaziladigan summa — backend `PAYOUT` (`payoutAmount`) bilan bir xil: bank fayliga muzlatilgan summa, bo'lmasa
 * qarz, saqlash xizmati (BE-118) va erta to'lov (BE-120) ayirilgandan keyingi qoldiq. Qabul shu summaga bog'liq
 * (`accepted_total = PAYOUT`).
 */
export const payoutOf = (settlement: Pick<CabinetSettlement, 'exportedTotal' | 'totalAmount' | 'debtDeducted' | 'storageAmount' | 'earlyPaymentAmount'>) =>
  settlement.exportedTotal ?? Math.max(0, settlement.totalAmount - settlement.debtDeducted - settlement.storageAmount - settlement.earlyPaymentAmount);

export const openDispute = (act: Pick<CabinetSettlementAct, 'disputes'>): SettlementDispute | null => act.disputes.find((item) => item.status === 'OPEN') ?? null;
export const lastDispute = (act: Pick<CabinetSettlementAct, 'disputes'>): SettlementDispute | null => act.disputes.at(-1) ?? null;

/**
 * Bitta belgi: yakuniy holatlar (to'landi, qarzga, qaytdi) ustun; keyin ochiq e'tiroz (moliya javobi kutilmoqda),
 * bank fayli, qabul, moliya javobi; qolgani — «Tayyor». Javob holati yuklanmagan bo'lsa — akt holatidan.
 */
export function actView(settlement: Pick<CabinetSettlement, 'status'>, act?: Pick<CabinetSettlementAct, 'acceptedAt' | 'disputes'> | null): ActView {
  if (settlement.status === 'VOID' || settlement.status === 'NETTED' || settlement.status === 'PAID') return settlement.status;
  if (act && openDispute(act)) return 'DISPUTED';
  if (settlement.status === 'EXPORTED') return 'EXPORTED';
  if (act?.acceptedAt) return 'ACCEPTED';
  if (act && lastDispute(act)?.status === 'ANSWERED') return 'ANSWERED';
  return 'READY';
}

/**
 * Optovik javob bera oladimi (dizayn: «Tayyor», «Javob keldi», «Bank faylida» da qabul / e'tiroz). Backend qoidasi:
 * qabul qilingan aktga e'tiroz yo'q, ochiq e'tirozda qabul yo'q, VOID — hech biri.
 */
export function canRespond(settlement: Pick<CabinetSettlement, 'status'>, act: Pick<CabinetSettlementAct, 'acceptedAt' | 'disputes'> | null | undefined): boolean {
  if (!act || act.acceptedAt || openDispute(act)) return false;
  return settlement.status === 'READY' || settlement.status === 'EXPORTED';
}

/** Holat rangi va ikonka (komponentlar-E §1): bir holat — bir rang. */
export const ACT_BADGE: Record<ActView, { tone: BadgeTone; icon: LucideIcon }> = {
  READY: { tone: 'info', icon: CircleDot },
  ACCEPTED: { tone: 'success', icon: CircleCheck },
  DISPUTED: { tone: 'warning', icon: Clock },
  ANSWERED: { tone: 'info', icon: Reply },
  EXPORTED: { tone: 'info', icon: Landmark },
  PAID: { tone: 'success', icon: CircleCheck },
  NETTED: { tone: 'neutral', icon: CircleMinus },
  VOID: { tone: 'neutral', icon: CircleMinus },
};

/** «Bank o'tkazmalari»: bank fayliga tushgan aktlar (EXPORTED — yo'lda, PAID — o'tkazildi). */
export const isTransfer = (settlement: Pick<CabinetSettlement, 'status'>) => settlement.status === 'EXPORTED' || settlement.status === 'PAID';
