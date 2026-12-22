import { App } from 'antd';
import { useState } from 'react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { useSaveDistributionMutation, useStreamDistributionQuery } from '../api/distributionQueries';
import { distributionBody, draftProblem, sameDraft, unavailableOperators, type DraftProblem } from '../lib/distributionRules';
import type { DistributionMode, DistributionOperator, StreamDistribution, StreamDistributionInput } from '../model/distributionTypes';
import { modeKey } from './distributionView';

/** Kiritilayotgan tanlov: rejim almashsa, boshqa rejim operatorlari esda qoladi (qaytsa — yo'qolmaydi). */
export interface DistributionDraft {
  mode: DistributionMode;
  selected: DistributionOperator[];
  own: DistributionOperator[];
}

const draftOf = (server: StreamDistribution): DistributionDraft => ({
  mode: server.mode,
  selected: server.mode === 'SELECTED' ? server.operators : [],
  own: server.mode === 'OWN' ? server.operators : [],
});

export const draftOperators = (draft: DistributionDraft): DistributionOperator[] => (draft.mode === 'SELECTED' ? draft.selected : draft.mode === 'OWN' ? draft.own : []);
const inputOf = (draft: DistributionDraft): StreamDistributionInput => ({ mode: draft.mode, operatorIds: draftOperators(draft).map((item) => item.id) });

/**
 * Sahifa sozlamasidagi «Lid taqsimoti» holati (FE-56): server qiymati, kiritilgan tanlov, o'zgarganmi va saqlash.
 * Sahifa formasi (narx, shablon, sub, postback) bilan bitta «Saqlash» — sahifa avval o'zi saqlanadi, keyin taqsimot
 * (`PUT …/distribution`, alohida yo'l: backend `forbidNonWhitelisted` sahifa PATCH ini notanish maydon bilan rad etadi).
 * Server yo'lni hali bermasa (`data === null`) — o'zgarish yo'q, sahifaning qolgani saqlanadi.
 */
export function useDistributionDraft(streamId: string, streamCode: string, readOnly: boolean, phone: boolean) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const query = useStreamDistributionQuery(streamId);
  const save = useSaveDistributionMutation(streamId);
  const [edited, setEdited] = useState<DistributionDraft | null>(null);
  const server = query.data ?? null;
  const base = server ? draftOf(server) : null;
  const draft = edited ?? base;
  const input = draft ? inputOf(draft) : null;
  const dirty = !readOnly && draft !== null && base !== null && input !== null && !sameDraft(input, inputOf(base));
  const problem: DraftProblem = dirty && input ? draftProblem(input) : null;
  const unavailable = draft ? unavailableOperators(draftOperators(draft)) : [];
  // Lid ololmaydigan operator bilan saqlab bo'lmaydi (server ham rad etadi) — ogohlantirishdagi «olib tashlash».
  const invalid = dirty && (problem !== null || unavailable.length > 0);

  return {
    query,
    missing: query.data === null,
    draft,
    dirty,
    problem,
    invalid,
    unavailable,
    saving: save.isPending,
    saveError: save.isError ? save.error : null,
    set: (next: Partial<DistributionDraft>) => {
      save.reset();
      setEdited((current) => ({ ...(current ?? base ?? { mode: 'ALL', selected: [], own: [] }), ...next }));
    },
    reset: () => {
      save.reset();
      setEdited(null);
    },
    save: (after?: () => void) => {
      if (!dirty || !input) {
        after?.();
        return;
      }
      save.mutate(distributionBody(input), {
        onSuccess: (saved) => {
          setEdited(null);
          notification.success({
            title: t('ld.card.savedToast'),
            description: t('ld.card.savedToastText', { code: streamCode, mode: t(modeKey(saved.mode)) }),
            placement: phone ? 'top' : 'bottomRight',
            duration: 4,
          });
          after?.();
        },
      });
    },
  };
}

export type DistributionDraftState = ReturnType<typeof useDistributionDraft>;
