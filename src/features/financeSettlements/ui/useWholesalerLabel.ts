import { useQuery } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { useCurrentUserQuery } from '../../auth/api/useCurrentUserQuery';
import { getAllWholesalers } from '../../wholesalers/api/wholesalersApi';
import { useTranslation } from '../../../shared/i18n/useTranslation';

/**
 * Optovik nomi: taklif `wholesalerName` (backend hozir bermaydi) → superadmin uchun optoviklar ro'yxati
 * (`GET /admin/wholesalers` — ADMIN, WAREHOUSE, SUPERADMIN; moliyaga yopiq) → «Optovik #7». Soxta nom yo'q.
 */
export function useWholesalerLabel() {
  const { t } = useTranslation();
  const role = useCurrentUserQuery().data?.role;
  const directory = useQuery({
    queryKey: ['wholesalers', 'list'],
    queryFn: ({ signal }) => getAllWholesalers(signal),
    enabled: role === 'SUPERADMIN',
    staleTime: 5 * 60_000,
    retry: false,
  });
  const names = useMemo(() => new Map((directory.data ?? []).map((item) => [String(item.id), item.name])), [directory.data]);
  return useCallback(
    (id: string, name?: string | null) => name || names.get(String(id)) || t('fws.wholesaler.unknown', { id: String(id) }),
    [names, t],
  );
}
