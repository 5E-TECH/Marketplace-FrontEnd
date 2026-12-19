import type { LevelSource } from '../../../../features/priceLevels/lib/levelRules';
import type { useTranslation } from '../../../../shared/i18n/useTranslation';
import type { LevelRow } from './levelTree';

type Translate = ReturnType<typeof useTranslation>['t'];

/** Qator nomi: global — «Global sukut», guruh — «Kategoriyasiz». */
export function rowName(t: Translate, row: LevelRow): string {
  if (row.kind === 'GLOBAL') return t('pst.dv.global');
  if (row.kind === 'GROUP') return t('plv.uncategorized');
  return row.name;
}

/** «global sukutdan» yoki «Uy-ro‘zg‘or kategoriyasidan». */
export function sourceText(t: Translate, source: LevelSource, categoryName: string | null): string {
  if (source === 'own') return t('plv.src.own');
  if (source === 'category') return t('plv.src.categoryLong', { name: categoryName ?? '—' });
  return t('plv.src.globalLong');
}
