import { useMutation, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { getAllPaidWithdrawals as getMyPaidWithdrawals } from '../../sellerFinance/api/sellerFinanceApi';
import { revealPinfl } from '../../selfEmployedReview/api/selfEmployedApi';
import { buildTaxRegistry } from '../lib/taxRegistry';
import type { MonthKey, StatementPeriod } from '../model/taxTypes';
import { downloadIncomeStatement, downloadTaxRegistryXlsx, getAllPaidWithdrawals, getFullSellerDirectory } from './taxApi';

/**
 * To'langan so'rovlar va JShShIR ma'lumotnomasi bir marta o'qiladi — oy almashganda qayta so'ralmaydi (reestr shu
 * ro'yxatdan `useMemo` bilan yig'iladi). «To‘landi» va JShShIR qarori `finance-withdrawals` / `self-employed` ni
 * yangilaydi — shu kalitlar ostida turadi.
 */
export const taxKeys = {
  paid: ['finance-withdrawals', 'tax', 'paid'] as const,
  directory: ['self-employed', 'directory', 'all'] as const,
  myPaid: ['seller-finance', 'tax', 'paid'] as const,
};

const STALE_MS = 60_000;

export function useTaxRegistryQuery(month: MonthKey) {
  const paid = useQuery({ queryKey: taxKeys.paid, queryFn: ({ signal }) => getAllPaidWithdrawals(signal), staleTime: STALE_MS, retry: 1 });
  const directory = useQuery({ queryKey: taxKeys.directory, queryFn: ({ signal }) => getFullSellerDirectory(signal), staleTime: STALE_MS, retry: 1 });
  const registry = useMemo(
    () => (paid.data && directory.data ? buildTaxRegistry(paid.data, directory.data, month) : null),
    [paid.data, directory.data, month],
  );
  const error = paid.error ?? directory.error ?? null;
  return {
    registry,
    /** Ikkala so'rov oxirgi marta muvaffaqiyatli kelgan vaqt (eskisi). */
    updatedAt: Math.min(paid.dataUpdatedAt || Infinity, directory.dataUpdatedAt || Infinity),
    isError: Boolean(error) && !registry,
    error,
    isFetching: paid.isFetching || directory.isFetching,
    refetch: () => Promise.all([paid.refetch(), directory.refetch()]),
  };
}

/** To'liq JShShIR — `POST …/self-employed/{id}/reveal`, har ochish audit jurnaliga yoziladi (FINANCE, SUPERADMIN). */
export function useRevealPinflMutation() {
  return useMutation({ mutationFn: revealPinfl });
}

export function useRegistryXlsxMutation() {
  return useMutation({ mutationFn: ({ month, fallbackName }: { month: MonthKey; fallbackName: string }) => downloadTaxRegistryXlsx(month, fallbackName) });
}

/** Sotuvchining o'z to'langan so'rovlari (FE-07 `GET /affiliate/withdrawals?status=PAID`). */
export function useMyPaidWithdrawalsQuery() {
  return useQuery({ queryKey: taxKeys.myPaid, queryFn: ({ signal }) => getMyPaidWithdrawals(signal), staleTime: STALE_MS, retry: 1 });
}

export function useIncomeStatementMutation() {
  return useMutation({ mutationFn: ({ period, fallbackName }: { period: StatementPeriod; fallbackName: string }) => downloadIncomeStatement(period, fallbackName) });
}
