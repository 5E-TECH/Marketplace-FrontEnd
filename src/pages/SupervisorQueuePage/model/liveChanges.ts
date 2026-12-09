import { useState } from 'react';

/** Yangi qator ko'k fonda 5 soniya turadi (nazoratchi-navbat «Real vaqt», FE-11 TC1). */
export const FRESH_MS = 5_000;
/** «+1 · 14:39» belgisi navbat oshgandan keyin bir daqiqa ko'rinadi. */
export const DELTA_MS = 60_000;
/** Navbat o'sishi ogohlantirishi [taklif, savol 66 — TZ'da yo'q]: 15 daqiqada +5 ta lid va bo'sh operator yo'q. */
export const GROWTH_WINDOW_MINUTES = 15;
export const GROWTH_MIN_LEADS = 5;
const MINUTE = 60_000;

interface FreshState {
  key: string | null;
  ids: ReadonlySet<string> | null;
  fresh: ReadonlyMap<string, number>;
  delta: { count: number; at: number } | null;
}

/**
 * Navbatga yangi tushgan lidlar: birinchi yuklanishdan keyin paydo bo'lganlari — `FRESH_MS` davomida «yangi».
 * Holat render paytida yangilanadi (oldingi ro'yxat bilan solishtirish) — effekt va qo'shimcha render siz.
 */
export function useFreshLeads(ids: readonly string[] | null, now: number) {
  const key = ids ? [...ids].sort().join(',') : null;
  const [state, setState] = useState<FreshState>({ key: null, ids: null, fresh: new Map(), delta: null });
  if (ids && key !== state.key) {
    const known = state.ids;
    const added = known ? ids.filter((id) => !known.has(id)) : [];
    const fresh = new Map([...state.fresh].filter(([, at]) => now - at < FRESH_MS));
    for (const id of added) fresh.set(id, now);
    const grew = known ? ids.length - known.size : 0;
    setState({ key, ids: new Set(ids), fresh, delta: grew > 0 ? { count: grew, at: now } : state.delta });
  }
  return {
    isFresh: (id: string) => {
      const at = state.fresh.get(id);
      return at !== undefined && now - at < FRESH_MS;
    },
    delta: state.delta && now - state.delta.at < DELTA_MS ? state.delta : null,
  };
}

interface Sample {
  at: number;
  size: number;
}

/**
 * Navbat hajmi tarixi (sahifa ochiq turgan vaqtda): oxirgi 15 daqiqadagi eng kichik qiymatdan `GROWTH_MIN_LEADS` ga
 * oshgan bo'lsa — «Navbat o‘smoqda: 14:37 da 14 ta, hozir 23 ta lid».
 */
export function useQueueGrowth(size: number | null, now: number): { from: number; at: number } | null {
  const [samples, setSamples] = useState<Sample[]>([]);
  const last = samples[samples.length - 1];
  if (size !== null && (!last || last.size !== size)) {
    const start = now - GROWTH_WINDOW_MINUTES * MINUTE;
    // Oyna boshidagi qiymat (undan oldingi oxirgi namuna) saqlanadi — qolgan eskilari tashlanadi.
    const keep = samples.filter((sample, index) => sample.at >= start || samples[index + 1]?.at > start);
    setSamples([...keep, { at: now, size }]);
  }
  if (size === null || !samples.length) return null;
  const start = now - GROWTH_WINDOW_MINUTES * MINUTE;
  const window = samples.filter((sample, index) => sample.at >= start || samples[index + 1]?.at > start || index === samples.length - 1);
  const lowest = window.reduce((min, sample) => (sample.size < min.size ? sample : min), window[0]);
  return size - lowest.size >= GROWTH_MIN_LEADS ? { from: lowest.size, at: Math.max(lowest.at, start) } : null;
}
