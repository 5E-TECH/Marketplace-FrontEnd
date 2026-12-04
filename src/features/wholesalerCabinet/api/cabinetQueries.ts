import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLiveQuery } from '../../../shared/api/liveQuery';
import {
  cancelCabinetShipment,
  completeCabinetProfile,
  declareCabinetShipment,
  getAllCabinetProducts,
  getAllCabinetShipments,
  getCabinetDashboard,
  getCabinetDocuments,
  getCabinetPricing,
  getCabinetProduct,
  getCabinetProfile,
  getCabinetSettlement,
  getCabinetSettlements,
  getCabinetShipment,
  getCabinetShipments,
  getContractLink,
  getDocumentLink,
  getProductReturns,
  getProductSales,
  getStockLots,
  markCabinetShipmentSent,
  previewCabinetPricing,
  proposeProduct,
  registerWholesaler,
  signCabinetContract,
  updateCabinetShipment,
  uploadCabinetDocument,
  uploadProductImage,
  type CabinetShipmentParams,
} from './cabinetApi';

/** Kabinet so'rovlari — optovik JWT dan; boshqa rolga o'tganda `cabinet` kaliti bilan birga tozalanadi. */
export const cabinetKeys = {
  all: ['cabinet'] as const,
  profile: ['cabinet', 'profile'] as const,
  dashboard: ['cabinet', 'dashboard'] as const,
  products: ['cabinet', 'products'] as const,
  product: (id: string) => ['cabinet', 'products', id] as const,
  pricing: (id: string, price?: number) => ['cabinet', 'pricing', id, price ?? null] as const,
  preview: (basePrice: number, weightGrams: number, categoryId?: string) => ['cabinet', 'pricing-preview', basePrice, weightGrams, categoryId ?? null] as const,
  shipments: ['cabinet', 'shipments'] as const,
  shipmentList: (params: CabinetShipmentParams) => ['cabinet', 'shipments', 'list', params] as const,
  shipmentAll: ['cabinet', 'shipments', 'all'] as const,
  shipment: (id: string) => ['cabinet', 'shipments', 'card', id] as const,
  documents: ['cabinet', 'documents'] as const,
  sales: (id: string, from: string, to: string) => ['cabinet', 'sales', id, from, to] as const,
  returns: (id: string) => ['cabinet', 'returns', id] as const,
  lots: (productId?: string) => ['cabinet', 'lots', productId ?? null] as const,
  settlements: ['cabinet', 'settlements'] as const,
  settlement: (id: string) => ['cabinet', 'settlements', id] as const,
};

/** Profil — kabinet darvozasi shundan (holat va shartnoma admin tomonda o'zgaradi: 60 s da yangilanadi). */
export function useCabinetProfileQuery(enabled = true) {
  return useQuery({ queryKey: cabinetKeys.profile, queryFn: ({ signal }) => getCabinetProfile(signal), enabled, refetchInterval: 60_000, staleTime: 30_000 });
}

export function useCompleteProfileMutation() {
  const client = useQueryClient();
  return useMutation({ mutationFn: completeCabinetProfile, onSuccess: (profile) => client.setQueryData(cabinetKeys.profile, profile) });
}

export function useRegisterWholesalerMutation() {
  return useMutation({ mutationFn: registerWholesaler });
}

export function useSignContractMutation() {
  const client = useQueryClient();
  return useMutation({ mutationFn: signCabinetContract, onSuccess: (profile) => client.setQueryData(cabinetKeys.profile, profile) });
}

export function useContractLinkMutation() {
  return useMutation({ mutationFn: getContractLink });
}

/** Panel (OPT-3): ombor va pul — jonli, har 60 s (umumiy «ma’lumot yangilanmayapti» banneri bilan). */
export function useCabinetDashboardQuery(enabled = true) {
  return useLiveQuery({ queryKey: cabinetKeys.dashboard, queryFn: ({ signal }) => getCabinetDashboard(signal), enabled, intervalMs: 60_000 });
}

export function useCabinetProductsQuery(enabled = true) {
  return useLiveQuery({ queryKey: cabinetKeys.products, queryFn: ({ signal }) => getAllCabinetProducts(signal), enabled, intervalMs: 60_000 });
}

export function useCabinetProductQuery(id: string) {
  return useQuery({ queryKey: cabinetKeys.product(id), queryFn: ({ signal }) => getCabinetProduct(id, signal), enabled: Boolean(id) });
}

/** Taklif §7 — 404 bo'lsa qayta urinilmaydi (karta panel raqamlari bilan qoladi). */
export function useProductSalesQuery(id: string, period: { from: string; to: string }, enabled = true) {
  return useQuery({
    queryKey: cabinetKeys.sales(id, period.from, period.to),
    queryFn: ({ signal }) => getProductSales(id, period, signal),
    enabled: enabled && Boolean(id),
    placeholderData: keepPreviousData,
    retry: false,
  });
}

export function useProductReturnsQuery(id: string, enabled = true) {
  return useQuery({ queryKey: cabinetKeys.returns(id), queryFn: ({ signal }) => getProductReturns(id, signal), enabled: enabled && Boolean(id), retry: false });
}

/** Taklif §8 — partiyalar; 404 bo'lsa qatorlar ko'rsatilmaydi. */
export function useStockLotsQuery(productId?: string, enabled = true) {
  return useQuery({ queryKey: cabinetKeys.lots(productId), queryFn: ({ signal }) => getStockLots(productId, signal), enabled, retry: false, staleTime: 30_000 });
}

export function useProposeProductMutation() {
  const client = useQueryClient();
  return useMutation({ mutationFn: proposeProduct, onSuccess: () => client.invalidateQueries({ queryKey: cabinetKeys.products }) });
}

export function useUploadProductImageMutation() {
  return useMutation({ mutationFn: ({ file, onProgress, signal }: { file: File; onProgress?: (percent: number) => void; signal?: AbortSignal }) => uploadProductImage(file, onProgress, signal) });
}

/** Narx hisobi (NRX-2) — `price` o'zgarsa oldingi jadval qoladi (so'rov tugaguncha). */
export function useCabinetPricingQuery(id: string, price?: number, enabled = true) {
  return useQuery({
    queryKey: cabinetKeys.pricing(id, price),
    queryFn: ({ signal }) => getCabinetPricing(id, price, signal),
    enabled: enabled && Boolean(id),
    placeholderData: keepPreviousData,
    retry: false,
  });
}

/** Taklif formasidagi tizim hisobi (taklif §5) — backendda yo'q bo'lsa (404) qayta urinilmaydi. */
export function usePricingPreviewQuery(input: { basePrice: number; weightGrams: number; categoryId?: string } | null) {
  return useQuery({
    queryKey: input ? cabinetKeys.preview(input.basePrice, input.weightGrams, input.categoryId) : ['cabinet', 'pricing-preview', 'off'],
    queryFn: ({ signal }) => previewCabinetPricing(input as NonNullable<typeof input>, signal),
    enabled: Boolean(input),
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: 60_000,
  });
}

export function useCabinetShipmentsQuery(params: CabinetShipmentParams) {
  return useLiveQuery({ queryKey: cabinetKeys.shipmentList(params), queryFn: ({ signal }) => getCabinetShipments(params, signal), intervalMs: 60_000, placeholderData: keepPreviousData });
}

/** Hamma postavkalar — bosh sahifa, mahsulotlar («P-0113 bilan 60 dona kelmoqda») va ariza formasi uchun. */
export function useAllCabinetShipmentsQuery(enabled = true) {
  return useLiveQuery({ queryKey: cabinetKeys.shipmentAll, queryFn: ({ signal }) => getAllCabinetShipments(signal), enabled, intervalMs: 60_000 });
}

export function useCabinetShipmentQuery(id: string) {
  return useLiveQuery({ queryKey: cabinetKeys.shipment(id), queryFn: ({ signal }) => getCabinetShipment(id, signal), enabled: Boolean(id), intervalMs: 60_000 });
}

/** Postavka o'zgarsa ro'yxat, karta va panel («Omborga kelmoqda») yangilanadi. */
function useInvalidateShipments() {
  const client = useQueryClient();
  return () => Promise.all([
    client.invalidateQueries({ queryKey: cabinetKeys.shipments }),
    client.invalidateQueries({ queryKey: cabinetKeys.dashboard }),
  ]);
}

export function useDeclareShipmentMutation() {
  const invalidate = useInvalidateShipments();
  return useMutation({ mutationFn: declareCabinetShipment, onSuccess: invalidate });
}

export function useMarkShipmentSentMutation() {
  const invalidate = useInvalidateShipments();
  return useMutation({ mutationFn: markCabinetShipmentSent, onSuccess: invalidate });
}

export function useCancelShipmentMutation() {
  const invalidate = useInvalidateShipments();
  return useMutation({ mutationFn: cancelCabinetShipment, onSuccess: invalidate });
}

export function useUpdateShipmentMutation() {
  const invalidate = useInvalidateShipments();
  return useMutation({ mutationFn: updateCabinetShipment, onSuccess: invalidate });
}

export function useCabinetDocumentsQuery(enabled = true) {
  return useQuery({ queryKey: cabinetKeys.documents, queryFn: ({ signal }) => getCabinetDocuments(signal), enabled });
}

export function useUploadDocumentMutation() {
  const client = useQueryClient();
  return useMutation({ mutationFn: uploadCabinetDocument, onSuccess: () => client.invalidateQueries({ queryKey: cabinetKeys.documents }) });
}

export function useDocumentLinkMutation() {
  return useMutation({ mutationFn: getDocumentLink });
}

/** Oxirgi tayyor akt-sverkalar (bosh sahifa banneri; to'liq ro'yxat — FE-24). */
export function useCabinetSettlementsQuery(enabled = true) {
  return useQuery({ queryKey: cabinetKeys.settlements, queryFn: ({ signal }) => getCabinetSettlements({ limit: 5 }, signal), enabled, staleTime: 60_000 });
}

export function useCabinetSettlementQuery(id: string | undefined) {
  return useQuery({ queryKey: cabinetKeys.settlement(id ?? ''), queryFn: ({ signal }) => getCabinetSettlement(id as string, signal), enabled: Boolean(id), staleTime: 60_000 });
}
