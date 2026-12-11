import { useMemo } from 'react';
import { useCurrentUserQuery } from '../../../features/auth/api/useCurrentUserQuery';
import { useWithdrawalMinQuery } from '../../../features/financeWithdrawals/api/withdrawalQueries';
import { MIN_AMOUNT_FALLBACK, sellerFullName, sellerState, staffName } from '../../../features/financeWithdrawals/lib/withdrawalView';
import type { SelfEmployedState, Withdrawal } from '../../../features/financeWithdrawals/model/withdrawalTypes';
import { useSellerDirectoryQuery } from '../../../features/selfEmployedReview/api/selfEmployedQueries';
import type { SellerEntry } from '../../../features/selfEmployedReview/model/selfEmployedTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';

export interface WithdrawalEnv {
  now: number;
  me: { id: string; name: string } | null;
  role: string | null;
  /** Tasdiq, rad, «To‘landi» — moliya va superadmin (backend `@Roles(FINANCE, SUPERADMIN)`). */
  canAct: boolean;
  /** Eng kam so'rov (`withdrawal_min`). */
  min: number;
  directory: ReadonlyMap<string, SellerEntry> | null;
  fullName: (item: Withdrawal) => string;
  shortName: (item: Withdrawal) => string;
  seller: (item: Withdrawal) => SelfEmployedState | null;
  /** Xodim: «Gulnora S.», superadmin bo'lsa «Akmal S., superadmin»; noma'lum — «Xodim #7». */
  staff: (id: string | null, name?: string | null, role?: string | null) => string;
}

/**
 * Sahifa muhiti: joriy xodim, eng kam summa va sotuvchi ma'lumotnomasi (JShShIR arizalari — taklif ism va maqom
 * maydonlari kelmaganda). Ism zanjiri: taklif `affiliateName` → JShShIR arizasi → «Sotuvchi #42».
 */
export function useWithdrawalEnv(now: number): WithdrawalEnv {
  const { t } = useTranslation();
  const user = useCurrentUserQuery().data;
  const min = useWithdrawalMinQuery().data ?? MIN_AMOUNT_FALLBACK;
  const directory = useSellerDirectoryQuery().data ?? null;
  return useMemo(() => {
    const me = user ? { id: String(user.id), name: user.name } : null;
    const fullName = (item: Withdrawal) => sellerFullName(item, directory) ?? t('mwd.seller.unknown', { id: String(item.affiliateId) });
    return {
      now,
      me,
      role: user?.role ?? null,
      canAct: user?.role === 'FINANCE' || user?.role === 'SUPERADMIN',
      min,
      directory,
      fullName,
      shortName: (item) => {
        const name = sellerFullName(item, directory);
        return name ? shortPersonName(name) : t('mwd.seller.unknown', { id: String(item.affiliateId) });
      },
      seller: (item) => sellerState(item, directory),
      staff: (id, name, role) => {
        const short = staffName(id, name, me);
        if (!short) return t('mwd.staff.unknown', { id: id ?? '—' });
        return role === 'SUPERADMIN' ? t('mwd.staff.superadmin', { name: short }) : short;
      },
    };
  }, [user, min, directory, now, t]);
}
