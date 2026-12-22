import { App } from 'antd';
import { useState } from 'react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { useDistributionOperatorsQuery, useSaveDistributionMutation, useStreamDistributionQuery } from '../api/distributionQueries';
import {
  activeIdsOf,
  distributionBody,
  draftOf,
  draftProblem,
  inactiveOperators,
  sameDraft,
  type DistributionDraftValue,
  type DraftProblem,
} from '../lib/distributionRules';
import { modeKey } from './distributionView';

/**
 * Sahifa sozlamasidagi «Lid taqsimoti» holati (FE-56, BE-82): server qiymati, kiritilgan tanlov, o'zgarganmi va saqlash.
 * Rejim almashsa SELECTED tanlovi esda qoladi (qaytsa — yo'qolmaydi). Sahifa formasi (narx, shablon, sub, postback) bilan
 * bitta «Saqlash» — sahifa avval o'zi saqlanadi, keyin taqsimot (`PUT …/distribution`, alohida yo'l). Server yo'lni bermasa
 * (`data === null`, BE-82 gacha bo'lgan backend) — o'zgarish yo'q, sahifaning qolgani saqlanadi.
 */
export function useDistributionDraft(streamId: string, streamCode: string, readOnly: boolean, phone: boolean) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const query = useStreamDistributionQuery(streamId);
  const operators = useDistributionOperatorsQuery(query.data !== null);
  const save = useSaveDistributionMutation(streamId);
  const [edited, setEdited] = useState<DistributionDraftValue | null>(null);
  const server = query.data ?? null;
  const base = server ? draftOf(server) : null;
  const draft = edited ?? base;
  const activeIds = activeIdsOf(operators.data);
  const dirty = !readOnly && draft !== null && base !== null && !sameDraft(draft, base);
  const problem: DraftProblem = dirty && draft ? draftProblem(draft, activeIds) : null;
  // TC2: tanlangan, lekin lid ololmaydigan operator — ogohlantirish (saqlangan tanlovda ham).
  const inactive = draft?.mode === 'SELECTED' ? inactiveOperators(draft.selected, activeIds) : [];

  return {
    query,
    operators,
    activeIds,
    missing: query.data === null,
    server,
    draft,
    dirty,
    problem,
    invalid: dirty && problem !== null,
    inactive,
    saving: save.isPending,
    saveError: save.isError ? save.error : null,
    set: (next: Partial<DistributionDraftValue>) => {
      save.reset();
      setEdited((current) => ({ ...(current ?? base ?? { mode: 'ALL', selected: [] }), ...next }));
    },
    reset: () => {
      save.reset();
      setEdited(null);
    },
    save: (after?: () => void) => {
      if (!dirty || !draft) {
        after?.();
        return;
      }
      save.mutate(distributionBody(draft), {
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
