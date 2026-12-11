import { useMemo } from 'react';
import { useRedListQuery } from '../../supervisor/api/supervisorQueries';
import { useLiveSummaryQuery } from '../api/metricsQueries';
import { nowView, type NowView } from './nowView';

/** «Hozir» so'rovlari (davrga bog'liq emas): `queue-summary` + `red-list` — faqat jamlanmalar. */
export function useNowView(): { view: NowView | null; updatedAt: number; failed: boolean; stale: boolean } {
  const live = useLiveSummaryQuery();
  const red = useRedListQuery();
  const view = useMemo(() => (live.data ? nowView(live.data, red.data) : null), [live.data, red.data]);
  return {
    view,
    updatedAt: live.dataUpdatedAt,
    failed: live.isError && !live.data,
    stale: live.isError && Boolean(live.data),
  };
}
