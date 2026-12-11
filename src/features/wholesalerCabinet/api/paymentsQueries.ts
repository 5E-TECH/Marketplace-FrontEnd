import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CabinetSettlementAct } from '../model/cabinetTypes';
import type { MoneyMovementParams } from '../model/paymentTypes';
import { getCabinetSettlement } from './cabinetApi';
import { cabinetKeys } from './cabinetQueries';
import { acceptCabinetSettlement, disputeCabinetSettlement, getAllCabinetSettlements, getMoneyMovements } from './paymentsApi';

/** «To'lovlar va aktlar» kalitlari — `cabinet` ostida (rol almashganda birga tozalanadi). */
export const paymentKeys = {
  movements: ['cabinet', 'money', 'movements'] as const,
  movementList: (params: MoneyMovementParams) => ['cabinet', 'money', 'movements', params] as const,
  settlementAll: ['cabinet', 'settlements', 'all'] as const,
};

/** Pul harakatlari (taklif §1): filtr almashganda oldingi sahifa qoladi; panel bilan bir vaqtda yangilanadi. */
export function useMoneyMovementsQuery(params: MoneyMovementParams) {
  return useQuery({
    queryKey: paymentKeys.movementList(params),
    queryFn: ({ signal }) => getMoneyMovements(params, signal),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    refetchInterval: 60_000,
  });
}

/** Hamma aktlar (BE-33) — «Akt-sverkalar» va «Bank o'tkazmalari» tablari, panel kartasi. */
export function useAllSettlementsQuery() {
  return useQuery({ queryKey: paymentKeys.settlementAll, queryFn: ({ signal }) => getAllCabinetSettlements(signal), staleTime: 60_000, refetchInterval: 60_000 });
}

/** Ro'yxatdagi aktlarning javob holati (qabul, e'tiroz) — har akt alohida (`GET /wholesaler/settlements/:id`). */
export function useSettlementActsQueries(ids: readonly string[]) {
  return useQueries({
    queries: ids.map((id) => ({ queryKey: cabinetKeys.settlement(id), queryFn: ({ signal }: { signal: AbortSignal }) => getCabinetSettlement(id, signal), staleTime: 60_000 })),
  });
}

/**
 * Javobdan keyin: akt kartasi darhol yangilanadi, ro'yxat va bosh sahifa banneri qayta so'raladi. Xatoda (409 —
 * boshqa oynada javob berilgan, summa o'zgargan) akt qayta so'raladi: tugmalar haqiqiy holatga qaytadi.
 */
function useActResponseCache() {
  const client = useQueryClient();
  return {
    done: (act: CabinetSettlementAct) => {
      client.setQueryData(cabinetKeys.settlement(act.settlement.id), act);
      void client.invalidateQueries({ queryKey: cabinetKeys.settlements, predicate: (query) => query.queryKey[2] !== act.settlement.id });
    },
    failed: () => void client.invalidateQueries({ queryKey: cabinetKeys.settlements }),
  };
}

export function useAcceptSettlementMutation() {
  const cache = useActResponseCache();
  return useMutation({ mutationFn: acceptCabinetSettlement, onSuccess: cache.done, onError: cache.failed });
}

export function useDisputeSettlementMutation() {
  const cache = useActResponseCache();
  return useMutation({ mutationFn: disputeCabinetSettlement, onSuccess: cache.done, onError: cache.failed });
}
