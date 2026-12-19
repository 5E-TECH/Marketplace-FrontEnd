import { keepPreviousData, useInfiniteQuery, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLiveQuery } from '../../../shared/api/liveQuery';
import { orderKeys } from '../../orders/api/ordersQueries';
import { PAGE_SIZE } from '../lib/integrationView';
import type { DeliveryQuery, ShipmentQuery, WebhookQuery } from '../model/integrationTypes';
import {
  exportDeliveries,
  getCardPayouts,
  getChannels,
  getDeliveries,
  getDelivery,
  getDlq,
  getOrderParcel,
  getRecentActs,
  getShipments,
  getShipmentTotal,
  getSummary,
  getWebhook,
  getWebhooks,
  refreshParcel,
  resendParcel,
  retryDelivery,
  retryDlq,
  syncGeo,
} from './integrationApi';

export const integrationKeys = {
  all: ['admin-integrations'] as const,
  shipments: (query: ShipmentQuery) => ['admin-integrations', 'shipments', query] as const,
  shipmentPages: (query: Omit<ShipmentQuery, 'page' | 'limit'>) => ['admin-integrations', 'shipment-pages', query] as const,
  total: (state: string) => ['admin-integrations', 'total', state] as const,
  webhooks: (query: WebhookQuery) => ['admin-integrations', 'webhooks', query] as const,
  webhookPages: (query: Omit<WebhookQuery, 'page' | 'limit'>) => ['admin-integrations', 'webhook-pages', query] as const,
  webhook: (eventId: string, rowId: string | null) => ['admin-integrations', 'webhook', eventId, rowId] as const,
  parcel: (orderId: string) => ['admin-integrations', 'parcel', orderId] as const,
  acts: ['admin-integrations', 'acts'] as const,
  summary: ['admin-integrations', 'summary'] as const,
  channels: ['admin-integrations', 'channels'] as const,
  deliveries: (query: DeliveryQuery) => ['admin-integrations', 'deliveries', query] as const,
  deliveryPages: (query: Omit<DeliveryQuery, 'page' | 'limit'>) => ['admin-integrations', 'delivery-pages', query] as const,
  delivery: (id: string) => ['admin-integrations', 'delivery', id] as const,
  payouts: ['admin-integrations', 'card-payouts'] as const,
  dlq: ['admin-integrations', 'dlq'] as const,
};

/** «Real vaqtda yangilanadi»: ro'yxatlar 30 soniyada (jonli so'rov, uzilsa — umumiy ogohlantirish). */
export function useShipmentsQuery(query: ShipmentQuery, enabled = true) {
  return useLiveQuery({ queryKey: integrationKeys.shipments(query), queryFn: ({ signal }) => getShipments(query, signal), enabled, placeholderData: keepPreviousData });
}

/** Telefon «Yana 10 ta posilka»: `limit` doim 10, keyingi sahifa qo'shiladi. */
export function useShipmentPages(query: Omit<ShipmentQuery, 'page' | 'limit'>, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: integrationKeys.shipmentPages(query),
    queryFn: ({ pageParam, signal }) => getShipments({ ...query, page: pageParam, limit: PAGE_SIZE }, signal),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (pages.length * PAGE_SIZE < last.page.total ? pages.length + 1 : undefined),
    enabled,
    refetchInterval: 30_000,
  });
}

export function useShipmentTotalQuery(state: 'missing' | 'created' | 'all') {
  return useLiveQuery({ queryKey: integrationKeys.total(state), queryFn: ({ signal }) => getShipmentTotal(state, signal) });
}

export function useWebhooksQuery(query: WebhookQuery, enabled = true) {
  return useLiveQuery({ queryKey: integrationKeys.webhooks(query), queryFn: ({ signal }) => getWebhooks(query, signal), enabled, placeholderData: keepPreviousData });
}

export function useWebhookPages(query: Omit<WebhookQuery, 'page' | 'limit'>, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: integrationKeys.webhookPages(query),
    queryFn: ({ pageParam, signal }) => getWebhooks({ ...query, page: pageParam, limit: PAGE_SIZE }, signal),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (pages.length * PAGE_SIZE < last.total ? pages.length + 1 : undefined),
    enabled,
    refetchInterval: 30_000,
  });
}

export function useWebhookQuery(eventId: string | null, rowId: string | null) {
  return useQuery({ queryKey: integrationKeys.webhook(eventId ?? '', rowId), queryFn: ({ signal }) => getWebhook(eventId ?? '', rowId, signal), enabled: Boolean(eventId) });
}

/** Navbat qatorlari: xato matni buyurtma kartasidan (ro'yxat hali bermaydi) — faqat sahifadagi qatorlar. */
export function useOrderParcels(orderIds: readonly string[], enabled: boolean) {
  return useQueries({
    queries: orderIds.map((orderId) => ({
      queryKey: integrationKeys.parcel(orderId),
      queryFn: ({ signal }: { signal: AbortSignal }) => getOrderParcel(orderId, signal),
      enabled,
      staleTime: 20_000,
      refetchInterval: 30_000,
    })),
  });
}

export function useOrderParcelQuery(orderId: string | null) {
  return useQuery({ queryKey: integrationKeys.parcel(orderId ?? ''), queryFn: ({ signal }) => getOrderParcel(orderId ?? '', signal), enabled: Boolean(orderId) });
}

export function useRecentActsQuery() {
  return useLiveQuery({ queryKey: integrationKeys.acts, queryFn: ({ signal }) => getRecentActs(signal), intervalMs: 60_000 });
}

export function useSummaryQuery() {
  return useLiveQuery({ queryKey: integrationKeys.summary, queryFn: ({ signal }) => getSummary(signal) });
}

/** Amaldan keyin: integratsiya ro'yxatlari va buyurtma kartalari yangilanadi. */
function useIntegrationAction<V, R>(mutationFn: (variables: V) => Promise<R>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: () => Promise.all([client.invalidateQueries({ queryKey: integrationKeys.all }), client.invalidateQueries({ queryKey: orderKeys.all })]),
  });
}

export const useRefreshParcelMutation = () => useIntegrationAction(refreshParcel);
export const useResendParcelMutation = () => useIntegrationAction(resendParcel);
export const useGeoSyncMutation = () => useMutation({ mutationFn: syncGeo });

// ── Jurnal (taklif §4) ──

export function useChannelsQuery() {
  return useLiveQuery({ queryKey: integrationKeys.channels, queryFn: ({ signal }) => getChannels(signal) });
}

export function useDeliveriesQuery(query: DeliveryQuery, enabled = true) {
  return useLiveQuery({ queryKey: integrationKeys.deliveries(query), queryFn: ({ signal }) => getDeliveries(query, signal), enabled, placeholderData: keepPreviousData });
}

export function useDeliveryPages(query: Omit<DeliveryQuery, 'page' | 'limit'>, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: integrationKeys.deliveryPages(query),
    queryFn: ({ pageParam, signal }) => getDeliveries({ ...query, page: pageParam, limit: PAGE_SIZE }, signal),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (last && pages.length * PAGE_SIZE < last.total ? pages.length + 1 : undefined),
    enabled,
    refetchInterval: 30_000,
  });
}

export function useDeliveryQuery(id: string | null) {
  return useQuery({ queryKey: integrationKeys.delivery(id ?? ''), queryFn: ({ signal }) => getDelivery(id ?? '', signal), enabled: Boolean(id) });
}

export function useCardPayoutsQuery() {
  return useLiveQuery({ queryKey: integrationKeys.payouts, queryFn: ({ signal }) => getCardPayouts(signal), intervalMs: 60_000 });
}

export function useDlqQuery() {
  return useLiveQuery({ queryKey: integrationKeys.dlq, queryFn: ({ signal }) => getDlq(signal) });
}

export const useRetryDeliveryMutation = () => useIntegrationAction(retryDelivery);
export const useRetryDlqMutation = () => useIntegrationAction(retryDlq);
export const useExportDeliveriesMutation = () => useMutation({ mutationFn: exportDeliveries });
