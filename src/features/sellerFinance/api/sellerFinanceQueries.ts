import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { BalanceMovementQuery, WithdrawalQuery } from '../model/sellerFinanceTypes';
import {
  createPayoutCardSession,
  createWithdrawal,
  getAllPaidWithdrawals,
  getBalanceMovements,
  getMyWithdrawals,
  getPayoutCard,
  getSellerBalance,
} from './sellerFinanceApi';

/**
 * Kalitlar `['affiliate', …]` ostida: bosh sahifadagi «Mavjud» kartasi, menyu cho'ntagi va «Balans» bitta keshdan
 * o'qiydi — so'rov yuborilgach hammasi birga yangilanadi.
 */
export const sellerFinanceKeys = {
  balance: ['affiliate', 'balance'] as const,
  withdrawals: ['affiliate', 'withdrawals'] as const,
  withdrawalPage: (query: WithdrawalQuery) => ['affiliate', 'withdrawals', 'page', query] as const,
  paid: ['affiliate', 'withdrawals', 'paid'] as const,
  payoutCard: ['affiliate', 'payout-card'] as const,
  movements: ['affiliate', 'movements'] as const,
  movementPage: (query: BalanceMovementQuery) => ['affiliate', 'movements', query] as const,
};

/** Balans: oynaga qaytganda va daqiqada bir yangilanadi (Elchi o'tkazmasi «ushlab turilgan»ni «mavjud»ga o'tkazadi). */
export function useSellerBalanceQuery() {
  return useQuery({
    queryKey: sellerFinanceKeys.balance,
    queryFn: ({ signal }) => getSellerBalance(signal),
    staleTime: 60_000,
  });
}

/** So'rovlar ro'yxati; ko'rib chiqilayotgan so'rov bo'lsa holati daqiqada bir yangilanadi. */
export function useWithdrawalsQuery(query: WithdrawalQuery, enabled = true) {
  return useQuery({
    queryKey: sellerFinanceKeys.withdrawalPage(query),
    queryFn: ({ signal }) => getMyWithdrawals(query, signal),
    placeholderData: keepPreviousData,
    enabled,
    refetchInterval: (state) => (state.state.data?.items.some((item) => ['REQUESTED', 'APPROVED', 'PAYING'].includes(item.status)) ? 60_000 : false),
  });
}

/** «Kartaga yechilgan» jami — to'langan so'rovlar. */
export function usePaidWithdrawalsQuery() {
  return useQuery({ queryKey: sellerFinanceKeys.paid, queryFn: ({ signal }) => getAllPaidWithdrawals(signal), staleTime: 60_000 });
}

/** To'lov kartasi (BE-32). `poll` — provayderdan qaytgach karta kelguncha har 3 s so'raladi. */
export function usePayoutCardQuery(poll = false) {
  return useQuery({
    queryKey: sellerFinanceKeys.payoutCard,
    queryFn: ({ signal }) => getPayoutCard(signal),
    staleTime: 60_000,
    refetchInterval: poll ? 3_000 : false,
  });
}

/** Taklif §2 — 404 bo'lsa `null` (tab «hali ulanmagan»), qayta urinilmaydi. */
export function useBalanceMovementsQuery(query: BalanceMovementQuery, enabled = true) {
  return useQuery({
    queryKey: sellerFinanceKeys.movementPage(query),
    queryFn: ({ signal }) => getBalanceMovements(query, signal),
    placeholderData: keepPreviousData,
    retry: false,
    enabled,
  });
}

/**
 * Pul yechish so'rovi. Keshni yangilash hook darajasida (React Query v5: `mutate` dagi callback komponent yopilsa
 * ishlamaydi — telefonda varaq yopiladi). Xatoda ham balans qayta so'raladi: server rad etgan bo'lsa blok sababi
 * (masalan, maqom bekor qilingan) darhol ko'rinadi.
 */
export function useCreateWithdrawalMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createWithdrawal,
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: sellerFinanceKeys.balance });
      void queryClient.invalidateQueries({ queryKey: sellerFinanceKeys.withdrawals });
      void queryClient.invalidateQueries({ queryKey: sellerFinanceKeys.movements });
    },
  });
}

/** Karta qo'shish sessiyasi (provayder sahifasi). */
export function useCreatePayoutCardSessionMutation() {
  return useMutation({ mutationFn: createPayoutCardSession });
}
