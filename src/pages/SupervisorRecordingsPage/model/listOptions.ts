import { CALL_RESULTS, type CallsPage, type CallTab } from '../../../features/supervisor/model/supervisorTypes';
import type { useTranslation } from '../../../shared/i18n/useTranslation';
import { statusKey } from '../../../shared/ui/StatusBadge/statusConfig';
import { CALL_PERIODS, type RecordingsParams } from './recordingsParams';

type Translate = ReturnType<typeof useTranslation>['t'];

/** Tablar soni: «Hammasi» — boshqa tab ochiq bo'lsa alohida so'rovdan. */
export function tabCounts(params: RecordingsParams, page: CallsPage | undefined, allTotal: number | null): Record<CallTab, number | null> {
  return {
    all: params.tab === 'all' ? page?.total ?? null : allTotal,
    missing: page ? page.missingRecordings : null,
    disputed: page?.disputed ?? null,
  };
}

export function periodOptionsOf(t: Translate) {
  return [
    { value: '', label: t('nrec.period.all') },
    ...CALL_PERIODS.filter((value) => value !== 'all').map((value) => ({ value, label: t(`nrec.period.${value}`) })),
  ];
}

export function resultOptionsOf(t: Translate) {
  return [
    { value: '', label: t('nrec.f.all') },
    ...CALL_RESULTS.map((value) => ({ value, label: t(statusKey('lead', value)) })),
  ];
}

