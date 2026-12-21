import { useMemo } from 'react';
import { useLegalCurrentQuery, useLegalPublishesQuery, useLegalVersionsQuery } from '../../../features/legalDocuments/api/legalDocumentsQueries';
import { buildVersionRows, scheduledRow } from '../../../features/legalDocuments/lib/legalRules';
import type { LegalType } from '../../../features/legalDocuments/model/legalTypes';

/**
 * Bitta hujjat: joriy versiya (`GET /legal/documents/{type}`), e'lonlar (audit) va versiyalar ro'yxati (taklif; 404 —
 * `null`) → «Versiyalar» qatorlari, joriy versiyaning e'lon yozuvi va belgilangan vaqtli versiya.
 */
export function useLegalDocData(type: LegalType, now: number) {
  const current = useLegalCurrentQuery(type);
  const publishes = useLegalPublishesQuery();
  const versions = useLegalVersionsQuery(type);
  const entries = useMemo(() => (publishes.data ?? []).filter((entry) => entry.type === type), [publishes.data, type]);
  const rows = useMemo(
    () => (current.data ? buildVersionRows({ current: current.data, entries, versions: versions.data ?? null, now }) : []),
    [current.data, entries, versions.data, now],
  );
  const currentEntry = current.data ? entries.find((entry) => entry.version === current.data.version) ?? null : null;
  return {
    current,
    publishes,
    versions,
    entries,
    rows,
    currentEntry,
    scheduled: scheduledRow(rows),
    /** Versiyalar ro'yxati yo'q (hozirgi backend) — tarix e'lonlar jurnalidan. */
    fromAudit: versions.data === null,
    loading: current.isPending || publishes.isPending || versions.isPending,
    error: current.error ?? publishes.error ?? versions.error,
    fetching: current.isFetching || publishes.isFetching || versions.isFetching,
    refetch: () => {
      void current.refetch();
      void publishes.refetch();
      void versions.refetch();
    },
  };
}
