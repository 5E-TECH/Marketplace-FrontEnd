/**
 * Server kodi bo'yicha jadvaldan ko'rinish (rang, ikonka) olish. Jadvalda yo'q kod — eski yoki keyin qo'shilgan
 * backend qiymati — zaxira qiymatni oladi: `undefined.tone` bilan butun sahifa yiqilmaydi.
 */
export function lookupOr<V>(map: Readonly<Record<string, V>>, key: unknown, fallback: V): V {
  return typeof key === 'string' && Object.hasOwn(map, key) ? map[key] : fallback;
}
