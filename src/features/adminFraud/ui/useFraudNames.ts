import { useCallback, useMemo } from 'react';
import { usePersonNames } from '../api/fraudQueries';

/**
 * Ism yechuvchi: taklif ism maydoni kelsa — shu, kelmasa `GET /admin/users/{id}` (faqat ismi yo'q id lar so'raladi).
 * Topilmasa — `null` (ekranda «—»).
 */
export function useFraudNames(pairs: ReadonlyArray<readonly [string | null | undefined, string | null | undefined]>) {
  const key = [...new Set(pairs.filter(([id, name]) => id && !name).map(([id]) => String(id)))].sort().join(',');
  const missing = useMemo(() => (key ? key.split(',') : []), [key]);
  const names = usePersonNames(missing);
  return useCallback(
    (id: string | null | undefined, given?: string | null): string | null => given || (id ? names.get(id) ?? null : null),
    [names],
  );
}
