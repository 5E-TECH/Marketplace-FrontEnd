import { useEffect, useState } from 'react';

const SEARCH_DELAY_MS = 300;

/**
 * Qidiruv maydoni: yozilgani URL ga 300 ms dan keyin yoziladi (`onCommit` barqaror bo'lishi kerak); URL tashqaridan
 * o'zgarsa (orqaga tugmasi, «Tozalash») maydon ham yangilanadi.
 */
export function useSearchDraft(value: string, onCommit: (search: string) => void): [string, (next: string) => void] {
  const [search, setSearch] = useState(value);
  const [synced, setSynced] = useState(value);
  if (synced !== value) {
    setSynced(value);
    setSearch(value);
  }
  useEffect(() => {
    if (search.trim() === value.trim()) return undefined;
    const timer = window.setTimeout(() => onCommit(search), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [search, value, onCommit]);
  return [search, setSearch];
}
