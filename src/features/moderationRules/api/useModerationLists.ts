import { useMemo } from 'react';
import { useAdminCategoriesQuery } from '../../categories/api/categoryQueries';
import type { Category } from '../../categories/model/categoryTypes';
import { BUILT_IN_AD_RULES } from '../lib/moderationRules';
import type { AdRule, BannedGoods } from '../model/moderationRulesTypes';
import { useAdRulesQuery, useBannedGoodsQuery } from './moderationRulesQueries';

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

/**
 * Moderatsiyadagi «Tekshiruv» bandlari uchun ro'yxatlar: reklama qoidalari (server bermasa yoki xato bo'lsa — asosiy
 * qoidalar) va taqiqlangan tovarlar (server bermasa — bo'sh, band moderator qo'lida).
 */
export function useModerationLists(): { adRules: readonly AdRule[]; banned: readonly BannedGoods[]; parents: ReadonlyMap<string, string | null> } {
  const adRules = useAdRulesQuery();
  const banned = useBannedGoodsQuery();
  const { parents } = useCategoryTree();
  return useMemo(() => ({
    adRules: adRules.data?.items.length ? adRules.data.items : BUILT_IN_AD_RULES,
    banned: banned.data?.items ?? [],
    parents,
  }), [adRules.data, banned.data, parents]);
}
