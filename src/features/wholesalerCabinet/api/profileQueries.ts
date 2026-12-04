import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getCabinetProfile } from './cabinetApi';
import { cabinetKeys } from './cabinetQueries';
import {
  cancelBankChange,
  cancelRequisitesChange,
  confirmBankChange,
  confirmPhoneChange,
  requestBankChange,
  requestPhoneChange,
  requestRequisitesChange,
} from './profileApi';

/**
 * Profil sahifasi uchun profil so'rovi (kabinet darvozasi bilan bitta kesh). Xatodan keyin sahifa ochilganda bir marta
 * qayta so'raladi — darvoza loaderi faqat birinchi yuklanishda (`errorUpdateCount`), shuning uchun aylanma yo'q.
 * Qayta urinish — «Qayta urinish» tugmasi yoki 60 s dagi avtomatik so'rov.
 */
export function useProfileViewQuery() {
  return useQuery({ queryKey: cabinetKeys.profile, queryFn: ({ signal }) => getCabinetProfile(signal), refetchInterval: 60_000, staleTime: 30_000 });
}

/** Profil o'zgarishlari (taklif): so'rov yuborilgach yoki bekor qilingach profil qayta so'raladi (banner holati). */
function useProfileMutation<TInput, TResult>(mutationFn: (input: TInput) => Promise<TResult>, refresh = true) {
  const client = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => (refresh ? client.invalidateQueries({ queryKey: cabinetKeys.profile }) : undefined),
  });
}

export const useRequisitesChangeMutation = () => useProfileMutation(requestRequisitesChange);
export const useCancelRequisitesChangeMutation = () => useProfileMutation(cancelRequisitesChange);
export const useBankChangeMutation = () => useProfileMutation(requestBankChange, false);
export const useConfirmBankChangeMutation = () => useProfileMutation(confirmBankChange);
export const useCancelBankChangeMutation = () => useProfileMutation(cancelBankChange);
export const usePhoneChangeMutation = () => useProfileMutation(requestPhoneChange, false);
export const useConfirmPhoneChangeMutation = () => useProfileMutation(confirmPhoneChange, false);
