import { useEffect, useRef, useState, type RefObject } from 'react';
import { diffRedList, waitGrowth, type RedChange } from '../../../features/supervisor/lib/redList';
import type { RedList } from '../../../features/supervisor/model/supervisorTypes';

/** O'zgarish qatori bir daqiqa ko'rinadi (keyingi «har daqiqada» yangilanishgacha). */
const SHOW_MS = 60_000;

/**
 * «14:38 · L-1255 ro‘yxatdan chiqdi — Umida S. navbatdan oldi. Qolganlarining kutish vaqti 1 daqiqaga oshdi.»
 * Tarkib oldingi so'rovga nisbatan, kutish o'sishi — oldingi o'zgarishdan beri. O'zi o'tkazgan lidlar (`ignore`) —
 * aytilmaydi (toast chiqqan).
 */
export function useRedChanges(list: RedList | undefined, ignore: RefObject<Set<string>>, now: number): RedChange | null {
  const previous = useRef<RedList | null>(null);
  const baseline = useRef<RedList | null>(null);
  const [change, setChange] = useState<(RedChange & { until: number }) | null>(null);

  useEffect(() => {
    if (!list) return;
    const before = previous.current;
    previous.current = list;
    if (!baseline.current) baseline.current = list;
    if (!before || before.generatedAt === list.generatedAt) return;
    const diff = diffRedList(before, list, ignore.current);
    if (!diff) return;
    const minutes = waitGrowth(baseline.current, list);
    baseline.current = list;
    setChange({ ...diff, minutes, until: Date.now() + SHOW_MS });
  }, [list, ignore]);

  return change && now < change.until ? change : null;
}
