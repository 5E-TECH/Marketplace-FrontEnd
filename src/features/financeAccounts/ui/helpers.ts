import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDate } from '../../../shared/lib/tashkentTime';
import { fullDay, shortDay } from '../../financeReconciliation/lib/reconView';
import { checkDay } from '../lib/ledgerView';
import { MISSING, type AccountRow, type AccountType, type BalanceCheck, type Missing } from '../model/accountTypes';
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

/** «Humo ···· 6672». */
export function cardLabel(mask: string | null | undefined, system: string | null | undefined): string | null {
  if (!mask) return null;
  const last = mask.replace(/\D/g, '').slice(-4);
  const name = system === 'HUMO' ? 'Humo' : system === 'UZCARD' ? 'Uzcard' : null;
  return [name, `···· ${last}`].filter(Boolean).join(' ');
}

/** Hisob nomi: egasi bo'lsa — qisqa ism («Davron E.»), bo'lmasa — tur nomi. */
export function useAccountName() {
  const { t } = useTranslation();
  return useCallback(
    // Qisqartma faqat odam ismiga (sotuvchi «Kamola N.»); optovik — kompaniya nomi to'liq («Namuna Savdo MChJ»).
    (type: AccountType, ownerName: string | null, short: (name: string) => string = (name) => name) => {
      if (!ownerName) return t(`fac.type.${type}`);
      return type === 'AFFILIATE' ? short(ownerName) : ownerName;
    },
    [t],
  );
}

/** Hisob izohi: «Sotuvchi · Humo ···· 6672» yoki «Sotuvchi · m5t8kd · Elektr choynak». */
export function useAccountSubtitle() {
  const { t } = useTranslation();
  return (account: AccountRow) => {
    const card = cardLabel(account.cardMask, account.cardSystem);
    const parts = [t(`fac.typeOne.${account.type}`)];
    if (account.type === 'AFFILIATE') {
      if (account.entries > 0 && card) parts.push(card);
      else parts.push(...[account.streamCode, account.productName].filter((value): value is string => Boolean(value)));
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
