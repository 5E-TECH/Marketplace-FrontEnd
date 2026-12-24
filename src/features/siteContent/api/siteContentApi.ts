import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto, readDtoList } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { getAdminProducts } from '../../adminProducts/api/adminProductsApi';
import type { AdminProductListItem } from '../../adminProducts/model/adminProductTypes';
import { isRouteMissing } from '../../callEvaluation/api/evaluationApi';
import type {
  CreateBannerBody,
  CreateCollectionBody,
  DeletedContent,
  ReorderBody,
  SiteBanner,
  SiteCollection,
  SiteContentMaybe,
  UpdateBannerBody,
  UpdateCollectionBody,
  UploadedImage,
} from '../model/siteContentTypes';

/**
 * «Sayt kontenti» (FE-55) — backend `admin-content.controller.ts` (C6.9 bannerlar) va BE-136
 * `admin-collections.controller.ts` (to‘plamlar); ikkalasi ADMIN, SUPERADMIN (boshqaga 403).
 * Ro‘yxat yo‘li yo‘q bo‘lsa (eski backend, 404 «Cannot GET») — `{ available: false }`: sahifa soxta ma’lumot
 * ko‘rsatmaydi, «server hali bermaydi» izohi chiqadi.
 * Banner rasmi — `POST /admin/content/banners/image` (multipart `file`, JPEG/PNG/WEBP, 5 MB); fayl xizmati javob
 * bermasa backend 10 s dan keyin 504 beradi — so‘rov `REQUEST_TIMEOUT.file` kutadi, halol server xabari chiqadi.
 */

const BANNER_KEYS = ['id', 'title', 'imageUrl', 'linkUrl', 'sortOrder', 'isActive', 'startsAt', 'endsAt', 'isVisible', 'createdAt', 'updatedAt'] as const;
const COLLECTION_KEYS = ['id', 'title', 'sortOrder', 'isActive', 'products', 'isVisible', 'createdAt', 'updatedAt'] as const;
const COLLECTION_PRODUCT_KEYS = ['id', 'name', 'imageUrl', 'onSite'] as const;

export const siteContentKeys = {
  all: ['siteContent'] as const,
  banners: ['siteContent', 'banners'] as const,
  collections: ['siteContent', 'collections'] as const,
  products: (search: string) => ['siteContent', 'products', search] as const,
};

async function optional<T>(load: () => Promise<T>): Promise<SiteContentMaybe<T>> {
  try {
    return { available: true, data: await load() };
  } catch (error) {
    if (isRouteMissing(error)) return { available: false };
    throw error;
  }
}

const readBanner = (value: unknown) => readDto<SiteBanner>(value, BANNER_KEYS);

function readCollection(value: unknown): SiteCollection {
  const collection = readDto<SiteCollection>(value, COLLECTION_KEYS);
  readDtoList(collection.products, COLLECTION_PRODUCT_KEYS);
  return collection;
}

// ───────────── Bannerlar ─────────────

/** `GET /admin/content/banners` — hammasi (nofaol va muddati o‘tganlari ham), `sortOrder` bo‘yicha. */
export async function getSiteBanners(signal?: AbortSignal): Promise<SiteContentMaybe<SiteBanner[]>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/admin/content/banners', { signal });
    return readDtoList<SiteBanner>(data, BANNER_KEYS);
  });
}

export async function createSiteBanner(body: CreateBannerBody): Promise<SiteBanner> {
  const { data } = await httpClient.post<unknown>('/admin/content/banners', body);
  return readBanner(data);
}

export async function updateSiteBanner(id: string, body: UpdateBannerBody): Promise<SiteBanner> {
  const { data } = await httpClient.patch<unknown>(`/admin/content/banners/${encodeURIComponent(id)}`, body);
  return readBanner(data);
}

/** Butun ro‘yxat yangi `sortOrder` bilan; biri topilmasa (boshqa admin o‘chirgan) — 404, hech biri saqlanmaydi. */
export async function reorderSiteBanners(body: ReorderBody): Promise<SiteBanner[]> {
  const { data } = await httpClient.patch<unknown>('/admin/content/banners/order', body);
  return readDtoList<SiteBanner>(data, BANNER_KEYS);
}

export async function deleteSiteBanner(id: string): Promise<DeletedContent> {
  const { data } = await httpClient.delete<unknown>(`/admin/content/banners/${encodeURIComponent(id)}`);
  return readDto<DeletedContent>(data, ['id', 'deleted']);
}

export async function uploadBannerImage(file: File, onProgress?: (percent: number) => void, signal?: AbortSignal): Promise<UploadedImage> {
  const form = new FormData();
  form.append('file', file);
  const { data } = await httpClient.post<unknown>('/admin/content/banners/image', form, {
    timeout: REQUEST_TIMEOUT.file,
    signal,
    onUploadProgress: (event) => onProgress?.(event.total ? Math.min(99, Math.round((event.loaded / event.total) * 100)) : 0),
  });
  return readDto<UploadedImage>(data, ['url']);
}

// ───────────── To‘plamlar (BE-136) ─────────────

/** `GET /admin/content/collections` — hamma to‘plam tartibda; mahsulotda `onSite`. */
export async function getSiteCollections(signal?: AbortSignal): Promise<SiteContentMaybe<SiteCollection[]>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/admin/content/collections', { signal });
    const list = readDtoList<SiteCollection>(data, COLLECTION_KEYS);
    list.forEach((item) => readDtoList(item.products, COLLECTION_PRODUCT_KEYS));
    return list;
  });
}

export async function createSiteCollection(body: CreateCollectionBody): Promise<SiteCollection> {
  const { data } = await httpClient.post<unknown>('/admin/content/collections', body);
  return readCollection(data);
}

export async function updateSiteCollection(id: string, body: UpdateCollectionBody): Promise<SiteCollection> {
  const { data } = await httpClient.patch<unknown>(`/admin/content/collections/${encodeURIComponent(id)}`, body);
  return readCollection(data);
}

export async function reorderSiteCollections(body: ReorderBody): Promise<SiteCollection[]> {
  const { data } = await httpClient.patch<unknown>('/admin/content/collections/order', body);
  return readDtoList<SiteCollection>(data, COLLECTION_KEYS);
}

export async function deleteSiteCollection(id: string): Promise<DeletedContent> {
  const { data } = await httpClient.delete<unknown>(`/admin/content/collections/${encodeURIComponent(id)}`);
  return readDto<DeletedContent>(data, ['id', 'deleted']);
}

// ───────────── Hooklar ─────────────

export function useSiteBannersQuery() {
  return useQuery({ queryKey: siteContentKeys.banners, queryFn: ({ signal }) => getSiteBanners(signal) });
}

export function useSiteCollectionsQuery() {
  return useQuery({ queryKey: siteContentKeys.collections, queryFn: ({ signal }) => getSiteCollections(signal) });
}

/**
 * Mutatsiyadan keyin ro‘yxat qayta olinadi; kutilmaydi (React Query v5: oyna yopilib panel qayta chiziladi).
 * Tartiblash javobi — yangi ro‘yxat, keshga darhol yoziladi.
 */
export function useBannerMutations() {
  const client = useQueryClient();
  const refresh = () => { void client.invalidateQueries({ queryKey: siteContentKeys.banners }); };
  const setList = (list: SiteBanner[]) => {
    const value: SiteContentMaybe<SiteBanner[]> = { available: true, data: list };
    client.setQueryData(siteContentKeys.banners, value);
  };
  return {
    create: useMutation({ mutationFn: createSiteBanner, onSettled: refresh }),
    update: useMutation({ mutationFn: ({ id, body }: { id: string; body: UpdateBannerBody }) => updateSiteBanner(id, body), onSettled: refresh }),
    reorder: useMutation({ mutationFn: reorderSiteBanners, onSuccess: setList, onError: refresh }),
    remove: useMutation({ mutationFn: deleteSiteBanner, onSettled: refresh }),
  };
}

export function useCollectionMutations() {
  const client = useQueryClient();
  const refresh = () => { void client.invalidateQueries({ queryKey: siteContentKeys.collections }); };
  const setList = (list: SiteCollection[]) => {
    const value: SiteContentMaybe<SiteCollection[]> = { available: true, data: list };
    client.setQueryData(siteContentKeys.collections, value);
  };
  return {
    create: useMutation({ mutationFn: createSiteCollection, onSettled: refresh }),
    update: useMutation({ mutationFn: ({ id, body }: { id: string; body: UpdateCollectionBody }) => updateSiteCollection(id, body), onSettled: refresh }),
    reorder: useMutation({ mutationFn: reorderSiteCollections, onSuccess: setList, onError: refresh }),
    remove: useMutation({ mutationFn: deleteSiteCollection, onSettled: refresh }),
  };
}

const PRODUCT_PAGE = 20;

/**
 * To‘plamga mahsulot qidirish — admin «Mahsulotlar» ro‘yxati (`GET /admin/products`, BE-07: `search` nom va slug
 * bo‘yicha). Hamma holatdagi mahsulot chiqadi: sotuvda bo‘lmagani saqlanadi, saytda esa ko‘rinmaydi (BE-136).
 */
export function useCollectionProductSearch(search: string, enabled: boolean) {
  return useQuery<AdminProductListItem[]>({
    queryKey: siteContentKeys.products(search),
    queryFn: async ({ signal }) => (await getAdminProducts({ tab: 'ALL', search, page: 1, limit: PRODUCT_PAGE }, signal)).items,
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
}
