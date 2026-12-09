import { dayClock, fullDayClock, holdDay, HOLD_LIMIT_DAYS, HOLD_NEAR_DAYS } from '../../../features/adminFraud/lib/fraudTime';
import type { FeeHold } from '../../../features/adminFraud/model/fraudTypes';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { tashkentClock, tashkentDate } from '../../../shared/lib/tashkentTime';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import { userCode, type Translate } from '../../AdminFraudPage/model/incidentText';

/** Ushlab turilgan haqlar jadvali, kartasi va tafsiloti uchun matnlar (admin-ushlangan-haqlar). */

/** «Hodisani ochish» — Firibgarlik markazida shu hodisa (yopilgan bo'lsa ham ko'rinadi). */
export const incidentHref = (incidentId: string) => `/admin/fraud?state=ALL&period=all&incident=${encodeURIComponent(incidentId)}`;

/** «Sotuvchi kartasi» — foydalanuvchi kartasi (FE-15); sotuvchilar sahifasi hali yo'q [savol]. */
export const sellerHref = (hold: Pick<FeeHold, 'affiliateId'>) => (hold.affiliateId ? `/admin/users/${encodeURIComponent(hold.affiliateId)}` : null);

export const holdLead = (hold: Pick<FeeHold, 'leadId'>) => leadNumber(hold.leadId);

export const sellerName = (hold: FeeHold) => hold.affiliateName ?? userCode(hold.affiliateId);

/** «Ilhom B. · b6n3xs»; sahifasiz (sotuvchi darajasidagi qoida) — «Bobur Y. · U-1932». */
export const sellerLine = (hold: FeeHold) => `${sellerName(hold)} · ${hold.streamCode ?? userCode(hold.affiliateId)}`;

/** Ushlagan: `heldBy = null` — tizim qoidasi. */
export const heldByName = (hold: FeeHold, t: Translate) => (hold.heldBy ? hold.heldByName ?? userCode(hold.heldBy) : t('fh.row.system'));

export const decidedByName = (hold: FeeHold, t: Translate) => (hold.decidedBy ? hold.decidedByName ?? userCode(hold.decidedBy) : t('fh.row.system'));

/** «Sotuvchining o‘z buyurtmasi»; qoida noma'lum (choralardan yig'ilgan) — ushlash sababi. */
export const ruleText = (hold: FeeHold, t: Translate) => (hold.rule ? t(`fr.rule.${hold.rule}`) : hold.reason);

export type Tone = 'danger' | null;

export interface Cell {
  main: string;
  sub: string;
  tone?: Tone;
}

/** «Muddat»: ushlab turilgan — kun va 30 kungacha qolgani; qaror qilingan — «—» va qaror vaqti. */
export function termCell(hold: FeeHold, now: number, t: Translate): Cell {
  if (hold.status !== 'HELD') {
    if (hold.decidedVia === 'BLOCK_AFFILIATE') return { main: '—', sub: t('fh.term.blocked') };
    const at = hold.decidedAt ? Date.parse(hold.decidedAt) : Number.NaN;
    const time = Number.isNaN(at) ? '—' : tashkentDate(at) === tashkentDate(now) ? tashkentClock(at) : dayClock(at);
    return { main: '—', sub: t('fh.term.decided', { time }) };
  }
  const day = holdDay(hold.heldAt, now);
  const main = t('fh.term.day', { day });
  if (day > HOLD_LIMIT_DAYS) return { main, sub: t('fh.term.over'), tone: 'danger' };
  if (day >= HOLD_NEAR_DAYS) return { main, sub: t('fh.term.near', { left: HOLD_LIMIT_DAYS - day }) };
  return { main, sub: t('fh.term.normal') };
}

/** 28-kundan — «Qaror» tugmasi; 31-kundan — ogohlantirish. */
export const holdUrgent = (hold: FeeHold, now: number) => hold.status === 'HELD' && holdDay(hold.heldAt, now) >= HOLD_NEAR_DAYS;

export const amountText = (hold: Pick<FeeHold, 'amount'>, t: Translate) => (hold.amount === null ? t('fh.amount.none') : t('fh.amount.value', { amount: formatMoney(hold.amount) }));

/** «Summa»: buyurtma yetkazilmaguncha yozilmagan; holatga qarab haq taqdiri. */
export function amountCell(hold: FeeHold, t: Translate): Cell {
  const main = amountText(hold, t);
  if (hold.status === 'CANCELLED') return { main, sub: t('fh.amount.lost') };
  if (hold.status === 'RELEASED') return { main, sub: hold.delivered ? t('fh.amount.available') : t('fh.amount.toAvailable') };
  return { main, sub: hold.delivered ? t('fh.amount.held') : t('fh.amount.notDelivered') };
}

/** Planshet «Sabab» ostidagi qisqa izoh: «mijoz raqami = sotuvchi raqami», «sotuvchi bloklandi». */
export function reasonShort(hold: FeeHold, t: Translate): string {
  if (hold.decidedVia === 'BLOCK_AFFILIATE') return t('fh.row.blocked');
  if (hold.rule === 'SELF_ORDER') return t('fh.row.selfOrder');
  return t('fh.row.by', { who: heldByName(hold, t), time: dayClock(hold.heldAt) });
}

export const heldLine = (hold: FeeHold, t: Translate) => t('fh.row.by', { who: heldByName(hold, t), time: dayClock(hold.heldAt) });

export const heldFull = (hold: FeeHold, t: Translate) => t('fh.row.by', { who: heldByName(hold, t), time: fullDayClock(hold.heldAt) });
