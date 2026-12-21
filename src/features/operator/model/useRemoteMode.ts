import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useAppSelector } from '../../../app/store/hooks';
import { selectAuthUser } from '../../auth/model/authSlice';
import { getApiErrorCode } from '../../../shared/api/apiError';
import { useClientDevice, type ClientDevice } from '../../../shared/lib/clientDevice';
import { operatorKeys, useOperatorStateQuery } from '../api/operatorQueries';
import { REMOTE_WORK_ENDING, REMOTE_WORK_REQUIRED, remoteGate, type RemoteGate, type RemoteWork } from '../lib/remoteWork';

export interface RemoteMode {
  device: ClientDevice;
  gate: RemoteGate;
  remote: RemoteWork | null;
}

/**
 * Operator ish joyi shu qurilmada qanday ochiladi (FE-50): kompyuter — o'zgarmaydi; telefon va planshet — admin ruxsati
 * (`GET /operator/state.remoteWork`, taklif) bo'yicha. Holat so'rovi xato bersa — ruxsat yo'q deb hisoblanadi.
 *
 * Nazoratchi (FE-32): masofaviy ruxsat faqat operatorga (taklif §1, §3 — `OPERATOR_LEAD`), shuning uchun nazoratchi ish
 * joyi planshetda kompyuterdagidek ochiladi (nazoratchi-ish-joyi.planshet), telefonda — «Faqat kompyuterda» (.mobil).
 */
export function useRemoteMode(): RemoteMode {
  const device = useClientDevice();
  const state = useOperatorStateQuery();
  const supervisor = useAppSelector(selectAuthUser)?.role === 'SUPERVISOR';
  if (supervisor) return { device, gate: device === 'PHONE' ? 'blocked' : 'desktop', remote: null };
  // Bir marta xato bergan bo'lsa ham «ruxsat yo'q»: xatodan keyingi qayta so'rov (yangi kuzatuvchi ulanganda) holatni
  // `pending` ga qaytaradi — busiz sahifa «yuklanmoqda» va «Faqat kompyuterda» orasida aylanib qoladi.
  const data = state.data ?? (state.isError || state.errorUpdateCount > 0 ? {} : undefined);
  // «Bugun yopildi» — javob kelgan kun bilan solishtiriladi (holat 10–30 s da yangilanadi).
  return { device, gate: remoteGate(device, data, state.dataUpdatedAt || state.errorUpdatedAt), remote: state.data?.remoteWork ?? null };
}

const isRemoteRefusal = (error: unknown) => {
  const code = getApiErrorCode(error);
  return code === REMOTE_WORK_REQUIRED || code === REMOTE_WORK_ENDING;
};

/**
 * Admin ruxsatni o'chirsa (taklif §3): server telefon/planshetdagi keyingi so'rovni 403 `REMOTE_WORK_REQUIRED` bilan
 * rad etadi — holat darhol qayta so'raladi va sahifa yopiladi (qo'ng'iroq bosqichi har soniyada so'raladi). SSE yo'q.
 */
export function useRemoteRefusalWatcher(active: boolean): void {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!active) return;
    const refresh = () => void queryClient.invalidateQueries({ queryKey: operatorKeys.state });
    const offQueries = queryClient.getQueryCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'error' && isRemoteRefusal(event.action.error)) refresh();
    });
    const offMutations = queryClient.getMutationCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'error' && isRemoteRefusal(event.action.error)) refresh();
    });
    return () => {
      offQueries();
      offMutations();
    };
  }, [active, queryClient]);
}
