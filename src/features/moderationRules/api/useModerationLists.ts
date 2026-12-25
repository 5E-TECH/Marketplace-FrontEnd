import { useMemo } from 'react';
import { useAdminCategoriesQuery } from '../../categories/api/categoryQueries';
import type { Category } from '../../categories/model/categoryTypes';
import type { CheckItem } from '../model/moderationRulesTypes';
import { useCheckItemsQuery } from './moderationRulesQueries';

export interface CategoryOption {
  id: string;
  name: string;
  /** Daraja (0 — yuqori): ro'yxatda chekinish bilan. */
  depth: number;
}

/** Kategoriya daraxti: id → ota id (taqiq ota toifaga qo'yilsa ichki toifaga ham tegadi) va tanlov ro'yxati. */
export function useCategoryTree() {
  const { data } = useAdminCategoriesQuery();
  return useMemo(() => {
    const parents = new Map<string, string | null>();
    const options: CategoryOption[] = [];
    const walk = (items: readonly Category[], parentId: string | null, depth: number) => items.forEach((item) => {
      parents.set(item.id, parentId);
      options.push({ id: item.id, name: item.name, depth });
      walk(item.children ?? [], item.id, depth + 1);
    });
    walk(data ?? [], null, 0);
    return { parents, options, names: new Map(options.map((option) => [option.id, option.name])) };
  }, [data]);
}

const EMPTY: readonly CheckItem[] = [];

/**
 * Moderatsiyadagi «Tekshiruv» uchun server qoidalari (`GET /admin/moderation/ad-rules` — tasdiqdagi `checklist` ID lari
 * shu qoidalarniki). `ready: false` — yuklanmoqda, xato yoki eski backend: tasdiqlash yopiq (backend `checklist` siz
 * tasdiqlamaydi).
 */
export function useModerationChecks(): { checks: readonly CheckItem[]; ready: boolean; loading: boolean; failed: boolean; retrying: boolean; retry: () => void } {
  const query = useCheckItemsQuery();
  return {
    checks: query.data?.items ?? EMPTY,
    ready: Boolean(query.data?.available),
    loading: query.isPending,
    failed: (query.isError && !query.data) || query.data?.available === false,
    retrying: query.isFetching,
    retry: () => void query.refetch(),
  };
}
