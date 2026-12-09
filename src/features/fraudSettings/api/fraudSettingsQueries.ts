import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { cancelFraudSettings, getFraudSettings, saveFraudSettings } from './fraudSettingsApi';

export const fraudSettingsKey = ['admin', 'settings', 'fraud'] as const;

/** Qoidalar kamdan-kam o'zgaradi — oynaga qaytganda yangilanadi; 404 (`code`) qayta so'ralmaydi. */
export function useFraudSettingsQuery() {
  return useQuery({ queryKey: fraudSettingsKey, queryFn: ({ signal }) => getFraudSettings(signal), retry: 1, staleTime: 30_000 });
}

/** Saqlash: muvaffaqiyat yoki qisman xatoda ham ro'yxat qayta so'raladi (qaysi kalit saqlangani ko'rinadi). */
export function useSaveFraudSettingsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: saveFraudSettings,
    onSettled: () => queryClient.invalidateQueries({ queryKey: fraudSettingsKey }),
  });
}

export function useCancelFraudSettingsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: cancelFraudSettings,
    onSettled: () => queryClient.invalidateQueries({ queryKey: fraudSettingsKey }),
  });
}
