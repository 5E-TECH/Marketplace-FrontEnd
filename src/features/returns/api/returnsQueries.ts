import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLiveQuery } from '../../../shared/api/liveQuery';
import { fulfillmentKeys } from '../../fulfillment/api/fulfillmentQueries';
import { orderKeys } from '../../orders/api/ordersQueries';
import { loadGraded, saveGraded } from '../model/gradedStore';
import type { GradedReturn, GradeInput, ReturnInspection } from '../model/returnTypes';
import {
  cancelReceipt, cancelWholesalerAct, createWholesalerAct, finishReceipt, getDefectActs, getGradedReturns, getReceipts, getReturnParcels, getWholesalerBoard,
  gradeReturn, handOverWholesalerAct, reportUnknownParcel, scanReceipt, startReceipt, uploadDefectPhotos, uploadSignedWholesalerAct,
} from './returnsApi';

export const returnKeys = {
  all: ['returns'] as const,
  parcels: ['returns', 'parcels'] as const,
  graded: (day: string) => ['returns', 'graded', day] as const,
  acts: ['returns', 'defect-acts'] as const,
  receipts: (day: string) => ['returns', 'receipts', day] as const,
  wholesaler: ['returns', 'wholesaler'] as const,
};

/** «Qaytmoqda» posilkalar — jonli: Elchi olib kelganda ro'yxatga tushadi. */
export function useReturnParcelsQuery() {
  return useLiveQuery({ queryKey: returnKeys.parcels, queryFn: ({ signal }) => getReturnParcels(signal) });
}

/** Shu kuni saralanganlar: taklif endpointi, yo'q bo'lsa — shu qurilmada saqlanganlar (`server: false`). */
export function useGradedReturnsQuery(day: string) {
  return useLiveQuery({
    queryKey: returnKeys.graded(day),
    queryFn: async ({ signal }): Promise<{ rows: GradedReturn[]; server: boolean }> => {
      const rows = await getGradedReturns(day, signal);
      return rows ? { rows, server: true } : { rows: loadGraded(day), server: false };
    },
  });
}

/** Taklif: brak aktlari (404 — `null`, sahifa saralanganlardan yig'adi). */
export function useDefectActsQuery() {
  return useQuery({ queryKey: returnKeys.acts, queryFn: ({ signal }) => getDefectActs(signal), retry: false });
}

/** Taklif: Elchi kuryeri tashriflari (404 — `null`, blok yashiriladi). */
export function useReceiptsQuery(day: string) {
  return useLiveQuery({ queryKey: returnKeys.receipts(day), queryFn: ({ signal }) => getReceipts(day, signal), retry: false });
}

function useReturnsRefresh() {
  const client = useQueryClient();
  return () => Promise.all([
    client.invalidateQueries({ queryKey: returnKeys.all }),
    client.invalidateQueries({ queryKey: fulfillmentKeys.returns }),
    // Saralash qoldiq va buyurtma holatini o'zgartiradi (RETURNING → RETURNED_GRADED).
    client.invalidateQueries({ queryKey: ['admin-inventory'] }),
    client.invalidateQueries({ queryKey: orderKeys.all }),
  ]);
}

/**
 * Saralash. Natija hook darajasida saqlanadi (komponent yopilsa ham): taklif ro'yxati bo'lmasa qator shu qurilmada qoladi.
 * `toRow` — saralash natijasidan jadval qatori (sahifa beradi).
 */
export function useGradeReturnMutation(day: string, toRow: (inspection: ReturnInspection) => GradedReturn | null) {
  const refresh = useReturnsRefresh();
  return useMutation({
    mutationFn: (input: GradeInput) => gradeReturn(input),
    onSuccess: (inspection) => {
      const row = toRow(inspection);
      if (row) saveGraded(day, row);
      return refresh();
    },
  });
}

export function useUploadDefectPhotosMutation() {
  return useMutation({ mutationFn: uploadDefectPhotos });
}

export function useStartReceiptMutation() {
  const refresh = useReturnsRefresh();
  return useMutation({ mutationFn: startReceipt, onSuccess: () => refresh() });
}

export function useScanReceiptMutation() {
  const refresh = useReturnsRefresh();
  return useMutation({ mutationFn: scanReceipt, onSuccess: () => refresh() });
}

export function useFinishReceiptMutation() {
  const refresh = useReturnsRefresh();
  return useMutation({ mutationFn: finishReceipt, onSuccess: () => refresh() });
}

export function useCancelReceiptMutation() {
  const refresh = useReturnsRefresh();
  return useMutation({ mutationFn: cancelReceipt, onSuccess: () => refresh() });
}

export function useReportParcelMutation() {
  return useMutation({ mutationFn: reportUnknownParcel });
}

/** BE-57: optovikka topshirish sahifasi (eski serverda yo'l yo'q — `null`). */
export function useWholesalerBoardQuery() {
  return useLiveQuery({ queryKey: returnKeys.wholesaler, queryFn: ({ signal }) => getWholesalerBoard(signal), retry: false });
}

export function useCreateWholesalerActMutation() {
  const refresh = useReturnsRefresh();
  return useMutation({ mutationFn: createWholesalerAct, onSuccess: () => refresh() });
}

/** Topshirildi — brak qoldiqdan chiqadi: qoldiq va aktlar yangilanadi. */
export function useHandOverWholesalerActMutation() {
  const refresh = useReturnsRefresh();
  return useMutation({ mutationFn: handOverWholesalerAct, onSuccess: () => refresh() });
}

/** Imzo kutayotgan aktni bekor qilish — qatorlar yana «Topshirishga tayyor» ga qaytadi. */
export function useCancelWholesalerActMutation() {
  const refresh = useReturnsRefresh();
  return useMutation({ mutationFn: cancelWholesalerAct, onSuccess: () => refresh() });
}

/** Imzolangan skan — aktda `signedScan` paydo bo'ladi (qayta yuklash tugmasi yashiriladi). */
export function useUploadSignedActMutation() {
  const client = useQueryClient();
  return useMutation({ mutationFn: uploadSignedWholesalerAct, onSuccess: () => client.invalidateQueries({ queryKey: returnKeys.wholesaler }) });
}
