import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto, readDtoPage } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { isRouteMissing } from '../../adminSellers/api/sellersApi';
import { isCampaignLive } from '../lib/repeatPurchaseRules';
import type {
  MarketingConsent,
  MarketingConsentRevokeInput,
  Maybe,
  RepeatCampaign,
  RepeatCampaignCreateInput,
  RepeatCampaignInput,
  RepeatCampaignPreview,
  RepeatCampaignSettings,
  RepeatCampaignsPage,
  RepeatCampaignsQuery,
  RepeatSharePeriod,
  RepeatShareRecordsPage,
  RepeatShareRecordsQuery,
  RepeatShareStats,
} from '../model/repeatPurchaseTypes';

/**
 * Takroriy xarid API si (FE-83). Real: BE-110 `GET /affiliate/stats/repeat-share`, BE-108 `admin/marketing-consents`.
 * Taklif (docs/api-taklif/fe-83-takroriy-xarid.md): BE-109 `admin/repeat-campaigns*` va BE-110 yozuvlar ro'yxati
 * `affiliate/stats/repeat-share/orders`. Taklif yo'li yo'q bo'lsa (NestJS 404 «Cannot GET …») — `{ available: false }`:
 * sahifa «server hali bermaydi» holatini ko'rsatadi, soxta raqam chizilmaydi. Boshqa xato (403, 500, tarmoq) — React
 * Query xatosi. Sotuvchi so'rovlarida sotuvchi ID si yo'q — server tokendan oladi.
 */
async function optional<T>(load: () => Promise<T>): Promise<Maybe<T>> {
  try {
    return { available: true, data: await load() };
  } catch (error) {
    if (isRouteMissing(error)) return { available: false };
    throw error;
  }
}

const clean = (params: object) =>
  Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== ''));

const STATS_KEYS = ['orders', 'total', 'hold', 'available', 'reversed', 'lastSharePercent'] as const;
const RECORD_KEYS = ['orderId', 'orderNumber', 'productName', 'deliveredAt', 'sharePercent', 'amount', 'state'] as const;
const CAMPAIGN_KEYS = ['id', 'name', 'status', 'product', 'segment', 'channels', 'offerTtlHours', 'offer', 'sendAt', 'createdAt', 'results'] as const;
const SETTINGS_KEYS = ['sharePercent', 'offerTtlHours', 'sendWindow', 'channels'] as const;
const CONSENT_KEYS = ['phone', 'status', 'textVersion', 'source', 'grantedAt', 'revokedAt', 'history'] as const;

// ── Sotuvchi ──

/** BE-110: `GET /affiliate/stats/repeat-share?from&to` — faqat AFFILIATE, o'z ulushi. */
export async function getRepeatShareStats(period: RepeatSharePeriod, signal?: AbortSignal): Promise<RepeatShareStats> {
  const { data } = await httpClient.get<unknown>('/affiliate/stats/repeat-share', { params: clean(period), signal });
  return readDto<RepeatShareStats>(data, STATS_KEYS);
}

/** Taklif §3: `GET /affiliate/stats/repeat-share/orders?from&to&page&limit` — yozuvlar, yangisi tepada. */
export function getRepeatShareRecords(query: RepeatShareRecordsQuery, signal?: AbortSignal): Promise<Maybe<RepeatShareRecordsPage>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/affiliate/stats/repeat-share/orders', { params: clean(query), signal });
    return readDtoPage<RepeatShareRecordsPage>(data, ['items', 'total', 'page', 'limit', 'totalPages'], RECORD_KEYS);
  });
}

// ── Admin: sozlama va kampaniyalar (taklif §1, §2) ──

export function getRepeatCampaignSettings(signal?: AbortSignal): Promise<Maybe<RepeatCampaignSettings>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/admin/repeat-campaigns/settings', { signal });
    return readDto<RepeatCampaignSettings>(data, SETTINGS_KEYS);
  });
}

export async function updateRepeatSharePercent(sharePercent: number): Promise<RepeatCampaignSettings> {
  const { data } = await httpClient.patch<unknown>('/admin/repeat-campaigns/settings', { sharePercent }, { timeout: REQUEST_TIMEOUT.action });
  return readDto<RepeatCampaignSettings>(data, SETTINGS_KEYS);
}

export function getRepeatCampaigns(query: RepeatCampaignsQuery, signal?: AbortSignal): Promise<Maybe<RepeatCampaignsPage>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/admin/repeat-campaigns', { params: clean(query), signal });
    return readDtoPage<RepeatCampaignsPage>(data, ['items', 'total', 'page', 'limit', 'totalPages', 'counts'], CAMPAIGN_KEYS);
  });
}

export async function getRepeatCampaign(id: string, signal?: AbortSignal): Promise<RepeatCampaign> {
  const { data } = await httpClient.get<unknown>(`/admin/repeat-campaigns/${encodeURIComponent(id)}`, { signal });
  return readDto<RepeatCampaign>(data, CAMPAIGN_KEYS);
}

export async function previewRepeatCampaign(input: RepeatCampaignInput): Promise<RepeatCampaignPreview> {
  const { data } = await httpClient.post<unknown>('/admin/repeat-campaigns/preview', input, { timeout: REQUEST_TIMEOUT.action });
  return readDto<RepeatCampaignPreview>(data, ['candidates', 'recipients', 'excluded', 'byChannel', 'offer', 'smsText', 'sendAt', 'previewToken']);
}

export async function createRepeatCampaign(input: RepeatCampaignCreateInput): Promise<RepeatCampaign> {
  const { data } = await httpClient.post<unknown>('/admin/repeat-campaigns', input, { timeout: REQUEST_TIMEOUT.action });
  return readDto<RepeatCampaign>(data, CAMPAIGN_KEYS);
}

export async function cancelRepeatCampaign(id: string): Promise<RepeatCampaign> {
  const { data } = await httpClient.post<unknown>(`/admin/repeat-campaigns/${encodeURIComponent(id)}/cancel`, undefined, { timeout: REQUEST_TIMEOUT.action });
  return readDto<RepeatCampaign>(data, CAMPAIGN_KEYS);
}

// ── Admin: mijoz roziligi (BE-108, real) ──

export async function getMarketingConsent(phone: string, signal?: AbortSignal): Promise<MarketingConsent> {
  const { data } = await httpClient.get<unknown>('/admin/marketing-consents', { params: { phone }, signal });
  return readDto<MarketingConsent>(data, CONSENT_KEYS);
}

export async function revokeMarketingConsent(input: MarketingConsentRevokeInput): Promise<MarketingConsent> {
  const { data } = await httpClient.post<unknown>('/admin/marketing-consents/revoke', input, { timeout: REQUEST_TIMEOUT.action });
  return readDto<MarketingConsent>(data, CONSENT_KEYS);
}

// ── React Query ──

export const repeatKeys = {
  shareStats: (period: RepeatSharePeriod) => ['affiliate', 'repeat-share', 'stats', period.from ?? '', period.to ?? ''] as const,
  shareRecords: (query: RepeatShareRecordsQuery) => ['affiliate', 'repeat-share', 'records', query] as const,
  admin: ['admin', 'repeat-campaigns'] as const,
  settings: ['admin', 'repeat-campaigns', 'settings'] as const,
  campaigns: (query: RepeatCampaignsQuery) => ['admin', 'repeat-campaigns', 'list', query] as const,
  campaign: (id: string) => ['admin', 'repeat-campaigns', 'item', id] as const,
  consent: (phone: string) => ['admin', 'marketing-consents', phone] as const,
};

export function useRepeatShareStatsQuery(period: RepeatSharePeriod) {
  return useQuery({ queryKey: repeatKeys.shareStats(period), queryFn: ({ signal }) => getRepeatShareStats(period, signal), placeholderData: keepPreviousData, retry: 1 });
}

export function useRepeatShareRecordsQuery(query: RepeatShareRecordsQuery) {
  return useQuery({ queryKey: repeatKeys.shareRecords(query), queryFn: ({ signal }) => getRepeatShareRecords(query, signal), placeholderData: keepPreviousData, retry: 1 });
}

export function useRepeatSettingsQuery() {
  return useQuery({ queryKey: repeatKeys.settings, queryFn: ({ signal }) => getRepeatCampaignSettings(signal), staleTime: 60_000, retry: 1 });
}

/** Sukut: 60 s; rejalashtirilgan yoki yuborilayotgan kampaniya bo'lsa — har 10 s (natijalar jonli o'zgaradi). */
export function useRepeatCampaignsQuery(query: RepeatCampaignsQuery) {
  return useQuery({
    queryKey: repeatKeys.campaigns(query),
    queryFn: ({ signal }) => getRepeatCampaigns(query, signal),
    placeholderData: keepPreviousData,
    refetchInterval: (state) => {
      const data = state.state.data;
      return data?.available && data.data.items.some((item) => isCampaignLive(item.status)) ? 10_000 : 60_000;
    },
    retry: 1,
  });
}

export function useRepeatCampaignQuery(id: string | null) {
  return useQuery({ queryKey: repeatKeys.campaign(id ?? ''), queryFn: ({ signal }) => getRepeatCampaign(id ?? '', signal), enabled: Boolean(id), retry: 1 });
}

export const usePreviewRepeatCampaignMutation = () => useMutation({ mutationFn: previewRepeatCampaign });

/** Yaratildi yoki bekor qilindi — ro'yxat va sonlar qayta so'raladi (oyna yopilishini kutmaydi). */
export function useCreateRepeatCampaignMutation() {
  const client = useQueryClient();
  return useMutation({ mutationFn: createRepeatCampaign, onSuccess: () => { void client.invalidateQueries({ queryKey: repeatKeys.admin }); } });
}

export function useCancelRepeatCampaignMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: cancelRepeatCampaign,
    onSuccess: (campaign) => {
      client.setQueryData(repeatKeys.campaign(campaign.id), campaign);
      void client.invalidateQueries({ queryKey: repeatKeys.admin });
    },
  });
}

export function useUpdateSharePercentMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: updateRepeatSharePercent,
    onSuccess: (settings) => {
      const next: Maybe<RepeatCampaignSettings> = { available: true, data: settings };
      client.setQueryData(repeatKeys.settings, next);
    },
  });
}

/** Raqam kiritilib «Tekshirish» bosilgach so'raladi; `phone` null — so'rov yo'q. */
export function useMarketingConsentQuery(phone: string | null) {
  return useQuery({ queryKey: repeatKeys.consent(phone ?? ''), queryFn: ({ signal }) => getMarketingConsent(phone ?? '', signal), enabled: Boolean(phone), retry: false });
}

export function useRevokeConsentMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: revokeMarketingConsent,
    onSuccess: (consent) => { client.setQueryData(repeatKeys.consent(consent.phone), consent); },
  });
}
