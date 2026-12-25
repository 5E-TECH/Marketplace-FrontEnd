import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import { tashkentClock, tashkentDate } from '../../../shared/lib/tashkentTime';
import { fullDay, shortDay } from '../../financeReconciliation/lib/reconView';
import type { Withdrawal } from '../../financeWithdrawals/model/withdrawalTypes';
import { useSellerDirectoryQuery } from '../../selfEmployedReview/api/selfEmployedQueries';
import { checkDay } from '../lib/ledgerView';
import { MISSING, type AccountRef, type BalanceCheck, type Missing } from '../model/accountTypes';
import styles from './accounts.module.css';

/** Moliya hisoblari sahifalari uchun umumiy yordamchilar (komponent emas — Fast Refresh uchun alohida fayl). */
export { styles as accountStyles };

/** Skelet 400 ms dan keyin (komponentlar-E §14): tez javobda miltillamaydi. */
export function useDelayed(active: boolean, delay = 400): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!active) return undefined;
    const timer = window.setTimeout(() => setLate(true), delay);
    return () => window.clearTimeout(timer);
  }, [active, delay]);
  return active && late;
}

export const isMissing = (value: unknown): value is Missing => value === MISSING;

/** «14.01, 11:42». */
export function shortMoment(value: string): string {
  const [, month, day] = tashkentDate(Date.parse(value)).split('-');
  return `${day}.${month}, ${tashkentClock(Date.parse(value))}`;
}

/** «12.01». */
export function shortDate(value: string): string {
  const [, month, day] = tashkentDate(Date.parse(value)).split('-');
  return `${day}.${month}`;
}

/** «Humo ···· 6672». Tizim berilmasa — karta boshidan (9860 — Humo, 8600/5614 — Uzcard). */
export function cardLabel(mask: string | null | undefined, system: string | null | undefined): string | null {
  if (!mask) return null;
  const digits = mask.replace(/\D/g, '');
  const last = digits.slice(-4);
  const kind = system ?? (digits.startsWith('9860') ? 'HUMO' : digits.startsWith('8600') || digits.startsWith('5614') ? 'UZCARD' : null);
  const name = kind === 'HUMO' ? 'Humo' : kind === 'UZCARD' ? 'Uzcard' : null;
  return [name, `···· ${last}`].filter(Boolean).join(' ');
}

/**
 * Hisob egasining ismi: sotuvchi — JShShIR arizasidagi F.I.Sh. (FE-20 ma'lumotnomasi; hisob qatori ismni bermaydi),
 * topilmasa «Sotuvchi #42»; optovik — «Optovik #1» (moliya optoviklar ro'yxatini o'qiy olmaydi); tizim hisobi — tur nomi.
 * `short` — sotuvchi ismi qisqa («Kamola N.»).
 */
export function useAccountName() {
  const { t } = useTranslation();
  const directory = useSellerDirectoryQuery().data ?? null;
  return useCallback(
    (ref: AccountRef, short = false): string => {
      if (ref.type === 'AFFILIATE' && ref.ownerId) {
        const name = directory?.get(ref.ownerId)?.fullName ?? null;
        if (name) return short ? shortPersonName(name) : name;
        return t('fac.owner.AFFILIATE', { id: ref.ownerId });
      }
      if (ref.type === 'WHOLESALER' && ref.ownerId) return t('fac.owner.WHOLESALER', { id: ref.ownerId });
      if (ref.type === 'OPERATOR' && ref.ownerId) return t('fac.owner.OPERATOR', { id: ref.ownerId });
      return t(`fac.type.${ref.type}`);
    },
    [t, directory],
  );
}

/** Hisob izohi: «Sotuvchi · Humo ···· 6672» (karta — oxirgi pul yechish so'rovidan) yoki «Platforma xizmati». */
export function useAccountSubtitle() {
  const { t } = useTranslation();
  return (ref: AccountRef, lastWithdrawal?: Withdrawal | null) => {
    const parts = [t(`fac.typeOne.${ref.type}`)];
    if (ref.type === 'AFFILIATE' && ref.ownerId) {
      const card = cardLabel(lastWithdrawal?.cardMask, null);
      parts.push(card ?? `ID ${ref.ownerId}`);
    } else if (ref.type === 'WHOLESALER' && ref.ownerId) {
      parts.push(`ID ${ref.ownerId}`);
    }
    return parts.join(' · ');
  };
}

/** Tekshiruv kuni matni: «13.01.2027, kechasi»; `short` — jadval katagi uchun «13.01, kechasi». */
export function useCheckLabel() {
  const { t } = useTranslation();
  return (check: BalanceCheck, short = false) => {
    const { day, night } = checkDay(check.startedAt);
    const text = short ? shortDay(day) : fullDay(day);
    return night ? t('fac.check.night', { day: text }) : t('fac.check.at', { day: text, time: tashkentClock(Date.parse(check.startedAt)) });
  };
}
