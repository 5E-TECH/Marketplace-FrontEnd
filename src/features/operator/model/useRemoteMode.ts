import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useAppSelector } from '../../../app/store/hooks';
import { selectAuthUser } from '../../auth/model/authSlice';
import { getApiErrorCode } from '../../../shared/api/apiError';
import { useClientDevice, type ClientDevice } from '../../../shared/lib/clientDevice';
import { operatorKeys, useOperatorStateQuery } from '../api/operatorQueries';
import { REMOTE_ACCESS_DENIED, remoteGate, type RemoteGate } from '../lib/remoteWork';

export interface RemoteMode {
  device: ClientDevice;
  gate: RemoteGate;
}

/**
 * Operator ish joyi shu qurilmada qanday ochiladi (FE-50, BE-78): kompyuter — o'zgarmaydi; telefon va planshet — server
 * javobi bo'yicha: `GET /operator/state` (`X-Client-Platform: mobile` bilan) keldi — ruxsat bor; 403
 * `REMOTE_ACCESS_DENIED` yoki xato — «Faqat kompyuterda».
 *
 * Nazoratchi (FE-32): masofaviy ruxsat faqat operatorga (BE-78 `REMOTE_GATED_ROLES` — `OPERATOR_LEAD`), shuning uchun
 * nazoratchi ish joyi planshetda kompyuterdagidek ochiladi (nazoratchi-ish-joyi.planshet), telefonda — «Faqat
 * kompyuterda» (.mobil).
 */
export function useRemoteMode(): RemoteMode {
  const device = useClientDevice();
  const state = useOperatorStateQuery();
  const supervisor = useAppSelector(selectAuthUser)?.role === 'SUPERVISOR';
  if (supervisor) return { device, gate: device === 'PHONE' ? 'blocked' : 'desktop' };
  const hasData = state.data !== undefined;
  // Bir marta xato bergan bo'lsa ham «ruxsat yo'q»: xatodan keyingi qayta so'rov (yangi kuzatuvchi ulanganda) holatni
  // `pending` ga qaytaradi — busiz sahifa «yuklanmoqda» va «Faqat kompyuterda» orasida aylanib qoladi.
  const error = state.isError ? { code: getApiErrorCode(state.error) } : state.errorUpdateCount > 0 && !hasData ? { code: null } : null;
  return { device, gate: remoteGate(device, { hasData, error }) };
}

const isRemoteRefusal = (error: unknown) => getApiErrorCode(error) === REMOTE_ACCESS_DENIED;
/** Holat so'rovining o'zi rad etilsa qayta so'ralmaydi — aks holda 403 → qayta so'rov → 403 aylanib qoladi. */
const isStateKey = (key: unknown) => Array.isArray(key) && key.length === operatorKeys.state.length && operatorKeys.state.every((part, index) => key[index] === part);

/**
 * Telefon yoki planshetda (BE-78): ish joyi so'rovlaridan biri 403 `REMOTE_ACCESS_DENIED` olsa — holat darhol qayta
 * so'raladi va sahifa «Faqat kompyuterda» ga o'tadi. Qurilma turi almashsa (oyna torayib telefon bo'ldi) — holat shu
 * qurilma sarlavhasi bilan qayta so'raladi. Ruxsat olinganda server sessiyani tugatadi (401) — buni umumiy «Sessiya
 * tugadi» oynasi ko'rsatadi.
 */
export function useRemoteRefusalWatcher(device: ClientDevice): void {
  const queryClient = useQueryClient();
  const active = device !== 'DESKTOP';
  const previous = useRef(device);
  useEffect(() => {
    if (previous.current === device) return;
    previous.current = device;
    void queryClient.invalidateQueries({ queryKey: operatorKeys.state });
  }, [device, queryClient]);
  useEffect(() => {
    if (!active) return;
    const refresh = () => void queryClient.invalidateQueries({ queryKey: operatorKeys.state });
    const offQueries = queryClient.getQueryCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'error' && isRemoteRefusal(event.action.error) && !isStateKey(event.query.queryKey)) refresh();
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
