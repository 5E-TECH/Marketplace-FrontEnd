import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isMissing } from '../../adminMetrics/model/metricsTypes';
import { getStreams } from '../../adminSellers/api/sellersApi';
import { levelKeys, saveLevel } from '../../priceLevels/api/priceLevelsApi';
import type { DeliveryMode } from '../../adminProducts/model/adminProductTypes';
import type { CreateDeliveryTestInput } from '../model/deliveryTestTypes';
import { createDeliveryTest, getDeliveryTestReport, getDeliveryTests, stopDeliveryTest } from './deliveryTestsApi';

export const deliveryTestKeys = {
  all: ['admin', 'delivery-tests'] as const,
  list: ['admin', 'delivery-tests', 'list'] as const,
  report: (id: string) => ['admin', 'delivery-tests', 'report', id] as const,
};

/** Sinovlar ro'yxati — ishlayotgan sinov holati vaqtdan hisoblanadi, sahifaga qaytganda yangilanadi. */
export function useDeliveryTestsQuery() {
  return useQuery({ queryKey: deliveryTestKeys.list, queryFn: ({ signal }) => getDeliveryTests(undefined, signal), staleTime: 30_000, retry: 1 });
}

/** Hisobot: lidlar yozilib turadi — har ochilganda yangi (minutlik kesh). */
export function useDeliveryTestReportQuery(id: string | null) {
  return useQuery({
    queryKey: deliveryTestKeys.report(id ?? ''),
    queryFn: ({ signal }) => getDeliveryTestReport(id ?? '', signal),
    enabled: Boolean(id),
    staleTime: 60_000,
    retry: 1,
  });
}

/**
 * Boshlash oynasidagi oldindan ko'rish: mahsulotning faol sahifalari soni (`GET /admin/streams?status=ACTIVE`, `total`).
 * Server bo'linishni shu sahifalar bo'yicha qiladi; ro'yxat yo'li yo'q yoki xato — `null` («noma'lum»).
 */
export function useActivePagesQuery(productId: string | null) {
  return useQuery({
    queryKey: ['admin', 'delivery-tests', 'active-pages', productId ?? ''] as const,
    queryFn: async ({ signal }) => {
      const page = await getStreams({ productId: productId ?? '', status: 'ACTIVE', page: 1, limit: 1 }, signal);
      return isMissing(page) ? null : page.total;
    },
    enabled: Boolean(productId),
    staleTime: 30_000,
    retry: false,
  });
}

export function useCreateDeliveryTestMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateDeliveryTestInput) => createDeliveryTest(input),
    onSuccess: () => client.invalidateQueries({ queryKey: deliveryTestKeys.all }),
  });
}

export function useStopDeliveryTestMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => stopDeliveryTest(id),
    // To'xtatish 409 (allaqachon tugagan) bo'lsa ham ro'yxat yangilansin — holat serverdagidek ko'rinsin.
    onSettled: () => client.invalidateQueries({ queryKey: deliveryTestKeys.all }),
  });
}

/**
 * «Qo'llash»: g'olib rejim mahsulot darajasiga yoziladi — FE-48 yo'li `PUT /admin/products/{id}/price-policy`
 * (`ProductPricePolicyDto`: faqat `deliveryMode` va izoh; izohsiz — 400). Audit: `pricing.policy.update`.
 */
export function useApplyDeliveryModeMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ productId, mode, comment }: { productId: string; mode: DeliveryMode; comment: string }) =>
      saveLevel({ kind: 'PRODUCT', id: productId, body: { deliveryMode: mode, comment } }),
    onSuccess: () => client.invalidateQueries({ queryKey: levelKeys.all }),
  });
}
