import { useMemo } from 'react';
import { useCurrentUserQuery } from '../../../features/auth/api/useCurrentUserQuery';
import type { SelfEmployedApplication } from '../../../features/selfEmployedReview/model/selfEmployedTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';

/** Ko'rib chiqish muddati — 24 soat (dizayn taklifi: maqom tasdiqlanmasa pul yechib bo'lmaydi). */
export const REVIEW_LIMIT_MS = 24 * 3_600_000;

export interface ReviewEnv {
  now: number;
  me: { id: string; name: string } | null;
  /** Qaror, to'liq JShShIR va hujjat — moliya va superadmin (backend `@Roles(FINANCE, SUPERADMIN)`). */
  canAct: boolean;
  /** Admin bo'limi yorliqlari va «Sotuvchi kartasi» — admin va superadmin. */
  isAdmin: boolean;
  staff: (id: string | null, name?: string | null) => string;
}

export function useReviewEnv(now: number): ReviewEnv {
  const { t } = useTranslation();
  const user = useCurrentUserQuery().data;
  return useMemo(() => {
    const me = user ? { id: String(user.id), name: user.name } : null;
    return {
      now,
      me,
      canAct: user?.role === 'FINANCE' || user?.role === 'SUPERADMIN',
      isAdmin: user?.role === 'ADMIN' || user?.role === 'SUPERADMIN',
      staff: (id, name) => {
        if (id && me && String(id) === me.id) return shortPersonName(me.name);
        if (name) return shortPersonName(name);
        return t('mwd.staff.unknown', { id: id ?? '—' });
      },
    };
  }, [user, now, t]);
}

export const isLate = (item: SelfEmployedApplication, now: number) => item.status === 'PENDING' && now - Date.parse(item.submittedAt) > REVIEW_LIMIT_MS;
