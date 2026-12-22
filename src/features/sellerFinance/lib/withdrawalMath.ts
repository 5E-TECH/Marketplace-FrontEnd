import { addDays, tashkentDate } from '../../../shared/lib/tashkentTime';
import type { PayoutCard, PayoutCardSystem, SellerBalance, Withdrawal, WithdrawalBlockReason } from '../model/sellerFinanceTypes';

/**
 * Pul yechish qoidalari (TZ 2.5, 5-qoida; SOT-7; BE-23 `withdrawal.service.ts` bilan bir xil):
 * kuniga 1 ta so'rov, kamida 50 000 so'm, ko'pi bilan yechsa bo'ladigan summa, 1% soliq (butun so'm, yuqoriga).
 * Server ham tekshiradi — bu yerdagisi tugmani oldindan yopish va xatoni darhol ko'rsatish uchun.
 */

/** Sukut qiymatlari — balans hali kelmaganda matnlarda ishlatiladi; server qiymati kelsa o'sha olinadi. */
export const DEFAULT_MIN_AMOUNT = 50_000;
export const DEFAULT_TAX_PERCENT = 1;
export const DEFAULT_TWO_APPROVAL_ABOVE = 5_000_000;
/** So'rov 24 soat ichida to'lanadi (TZ 2.5; MOL-6). */
export const PAYOUT_DEADLINE_MS = 24 * 60 * 60_000;

/** Soliq: `ceil(summa × foiz / 100)` — backend `withdrawalTax` bilan bir xil (1 000 000 → 10 000). */
export function withdrawalTax(amount: number, taxPercent = DEFAULT_TAX_PERCENT): number {
  return Math.ceil((amount * taxPercent) / 100);
}

/** Kartaga tushadigan summa: so'ralgan − soliq (1 000 000 → 990 000). */
export function withdrawalNet(amount: number, taxPercent = DEFAULT_TAX_PERCENT): number {
  return amount - withdrawalTax(amount, taxPercent);
}

export type AmountProblem = 'EMPTY' | 'BELOW_MIN' | 'OVER_AVAILABLE';

/** Kiritilgan summa xatosi: bo'sh, eng kamidan kam yoki yechsa bo'ladiganidan ko'p. `null` — summa to'g'ri. */
export function amountProblem(amount: number | null, balance: Pick<SellerBalance, 'minAmount' | 'withdrawable'>): AmountProblem | null {
  if (amount === null || amount <= 0) return 'EMPTY';
  if (amount < balance.minAmount) return 'BELOW_MIN';
  if (amount > balance.withdrawable) return 'OVER_AVAILABLE';
  return null;
}

/**
 * Formadagi blok sababi: avval server aytgani (`blockReason`), keyin manfiy balans (server buni `BELOW_MIN` deydi —
 * dizaynda alohida matn). `null` — summa kiritsa bo'ladi.
 */
export type WithdrawBlock = WithdrawalBlockReason | 'NEGATIVE';

export function withdrawBlock(balance: Pick<SellerBalance, 'available' | 'blockReason' | 'withdrawable' | 'minAmount' | 'selfEmployed'>): WithdrawBlock | null {
  if (balance.blockReason === 'NOT_SELF_EMPLOYED' || !balance.selfEmployed) return 'NOT_SELF_EMPLOYED';
  if (balance.blockReason === 'DAILY_LIMIT') return 'DAILY_LIMIT';
  if (balance.available < 0) return 'NEGATIVE';
  if (balance.blockReason === 'BELOW_MIN' || balance.withdrawable < balance.minAmount) return 'BELOW_MIN';
  return null;
}

// ── Karta ──

const DIGITS = /\d/g;

/** Niqobdagi oxirgi 4 raqam: `8600 **** **** 7731` → `7731`. */
export function cardLast4(mask: string): string {
  const digits = mask.match(DIGITS) ?? [];
  return digits.slice(-4).join('');
}

/** Karta tizimi: server bergani, bo'lmasa BIN bo'yicha (8600, 5614 — Uzcard; 9860 — Humo). */
export function cardSystem(card: Pick<PayoutCard, 'mask' | 'system'>): PayoutCardSystem | null {
  if (card.system) return card.system;
  const bin = (card.mask.match(DIGITS) ?? []).slice(0, 4).join('');
  if (bin === '9860') return 'HUMO';
  if (bin === '8600' || bin === '5614') return 'UZCARD';
  return null;
}

const SYSTEM_NAME: Record<PayoutCardSystem, string> = { UZCARD: 'Uzcard', HUMO: 'Humo' };

/** «Uzcard ···· 7731» — to'liq raqam ekranga hech qachon chiqmaydi (BE-32 TC3). */
export function cardLabel(card: Pick<PayoutCard, 'mask' | 'system'>): string {
  const system = cardSystem(card);
  return `${system ? SYSTEM_NAME[system] : 'Karta'} ···· ${cardLast4(card.mask)}`;
}

export function cardSystemName(card: Pick<PayoutCard, 'mask' | 'system'>): string | null {
  const system = cardSystem(card);
  return system ? SYSTEM_NAME[system] : null;
}

/** So'rovdagi karta niqobidan yorliq; niqob yo'q (qo'lda to'lov) — `null`. */
export const withdrawalCardLabel = (withdrawal: Pick<Withdrawal, 'cardMask'>): string | null =>
  withdrawal.cardMask ? cardLabel({ mask: withdrawal.cardMask, system: null }) : null;

// ── Muddat va bosqichlar ──

const IN_PROGRESS: ReadonlySet<Withdrawal['status']> = new Set(['REQUESTED', 'APPROVED', 'PAYING']);

export const isInProgress = (withdrawal: Pick<Withdrawal, 'status'>) => IN_PROGRESS.has(withdrawal.status);

/** To'lash muddati — so'rovdan 24 soat. */
export function withdrawalDeadline(withdrawal: Pick<Withdrawal, 'createdAt'>): number {
  return Date.parse(withdrawal.createdAt) + PAYOUT_DEADLINE_MS;
}

/** 24 soatdan oshgan, hali to'lanmagan so'rov; `now` — test va sahifa soati. */
export function isOverdue(withdrawal: Pick<Withdrawal, 'status' | 'createdAt'>, now: number): boolean {
  return isInProgress(withdrawal) && now > withdrawalDeadline(withdrawal);
}

/**
 * Keyingi so'rov kuni: oxirgi so'rov yuborilgan Toshkent kunidan keyingi kun. Server ham shunday sanaydi
 * (rad etilgan va o'tmagan so'rov kunni band qilmaydi).
 */
export function nextRequestDay(createdAt: string): string {
  return addDays(tashkentDate(Date.parse(createdAt)), 1);
}

/** Bugun (Toshkent kuni) yuborilgan va kunni band qilgan so'rov. */
export function todaysRequest<T extends Pick<Withdrawal, 'status' | 'createdAt'>>(items: readonly T[], now: number): T | null {
  const today = tashkentDate(now);
  return items.find((item) => item.status !== 'REJECTED' && item.status !== 'FAILED' && tashkentDate(Date.parse(item.createdAt)) === today) ?? null;
}

/** Davomiylik soat va daqiqada (pastga yaxlitlab) — «5 soat 7 daqiqada», «15 daqiqa kechikdi». */
export function durationParts(fromMs: number, toMs: number): { hours: number; minutes: number } {
  const total = Math.max(0, Math.floor((toMs - fromMs) / 60_000));
  return { hours: Math.floor(total / 60), minutes: total % 60 };
}

/** Kartaga yechilgan: to'langan so'rovlar summasi (soliq bilan — balansdan shuncha chiqdi). */
export function paidTotal(items: readonly Pick<Withdrawal, 'status' | 'amount'>[]): number {
  return items.reduce((sum, item) => (item.status === 'PAID' ? sum + item.amount : sum), 0);
}

/** Ro'yxat va kartadagi holat: ikki tasdiqli so'rovda bitta tasdiq bo'lsa — «Ikkinchi tasdiq kutilmoqda». */
export type WithdrawalStage = 'REQUESTED' | 'SECOND_APPROVAL' | 'APPROVED' | 'PAYING' | 'PAID' | 'REJECTED' | 'FAILED';

export function withdrawalStage(withdrawal: Pick<Withdrawal, 'status' | 'approvals' | 'requiredApprovals'>): WithdrawalStage {
  if (withdrawal.status === 'REQUESTED' && withdrawal.requiredApprovals > 1 && withdrawal.approvals.length > 0) return 'SECOND_APPROVAL';
  return withdrawal.status;
}

export type StageTone = 'warning' | 'info' | 'success' | 'danger';

/** Belgi rangi (komponentlar-E §1): so'raldi va 2-tasdiq — sariq, tasdiqlandi — ko'k, to'landi — yashil, xato — qizil. */
export const STAGE_TONE: Record<WithdrawalStage, StageTone> = {
  REQUESTED: 'warning', SECOND_APPROVAL: 'warning', APPROVED: 'info', PAYING: 'info', PAID: 'success', REJECTED: 'danger', FAILED: 'danger',
};

/** Rad etish sababi JShShIR (maqom) haqidami — kartada «JShShIR kiritish» tugmasi chiqadi. */
export const isSelfEmployedReason = (reason: string | null | undefined) => Boolean(reason && /jshshir|band qilganlik|maqom/i.test(reason));

/**
 * Bosqichlar (komponentlar-E §16): bajarildi — navy nuqta, joriy — navy halqa, keyingisi — kulrang, xato — qizil.
 * Matnlari komponentda; bu yerda faqat qaysi qadam qaysi holatda va qaysi vaqt bilan.
 */
export type StepKey = 'requested' | 'approved' | 'approval1' | 'approval2' | 'paying' | 'paid' | 'rejected' | 'failed';
export type StepState = 'done' | 'current' | 'todo' | 'error';

export interface WithdrawalStep {
  key: StepKey;
  state: StepState;
  /** Qadam vaqti (ISO), bo'lsa. */
  at: string | null;
}

export function withdrawalSteps(withdrawal: Withdrawal): WithdrawalStep[] {
  const { status, approvals, requiredApprovals } = withdrawal;
  const lastApproval = approvals.length ? approvals[approvals.length - 1].approvedAt : null;
  const steps: WithdrawalStep[] = [{ key: 'requested', state: 'done', at: withdrawal.createdAt }];

  if (status === 'REJECTED') {
    // Taklif §4: `rejectedAt` — hozir backendda yo'q, vaqt yozilmaydi.
    steps.push({ key: 'rejected', state: 'error', at: null });
    return steps;
  }

  const approvedDone = status !== 'REQUESTED';
  if (requiredApprovals > 1) {
    steps.push({ key: 'approval1', state: approvals.length >= 1 ? 'done' : 'current', at: approvals[0]?.approvedAt ?? null });
    steps.push({
      key: 'approval2',
      state: approvedDone || approvals.length >= 2 ? 'done' : approvals.length === 1 ? 'current' : 'todo',
      at: approvals[1]?.approvedAt ?? null,
    });
  } else {
    steps.push({ key: 'approved', state: approvedDone ? 'done' : 'current', at: approvedDone ? lastApproval : null });
  }

  if (status === 'FAILED') {
    steps.push({ key: 'paying', state: 'done', at: withdrawal.payoutSentAt });
    steps.push({ key: 'failed', state: 'error', at: withdrawal.failedAt });
    return steps;
  }
  const paying: StepState = status === 'PAID' ? 'done' : status === 'APPROVED' || status === 'PAYING' ? 'current' : 'todo';
  steps.push({ key: 'paying', state: paying, at: withdrawal.payoutSentAt });
  steps.push({ key: 'paid', state: status === 'PAID' ? 'done' : 'todo', at: withdrawal.paidAt });
  return steps;
}
