import axios from 'axios';
import { useQuery, type QueryClient } from '@tanstack/react-query';
import { httpClient } from '../../../shared/api/httpClient';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { SMS_LOGIN_ENV, SMS_LOGIN_OVERRIDE } from '../../../shared/config/features';
import { parseLoginOptions, resolveSmsLogin, type LoginOptions } from '../model/smsLogin';

const LOGIN_OPTIONS_KEY = ['auth', 'login-options'] as const;

/**
 * Kirish sozlamalari (taklif, docs/api-taklif/fe-107-hisob-ochish-parol.md §1) — ochiq yo'l, token kerak emas. Backendda
 * hali yo'q: 404 → `null`, shunda build bayrog'i amal qiladi; boshqa xato ham kirishni to'xtatmaydi.
 */
export async function getLoginOptions(signal?: AbortSignal): Promise<LoginOptions | null> {
  try {
    const response = await httpClient.get<unknown>('/auth/login-options', { signal });
    return parseLoginOptions(unwrapApiData(response.data));
  } catch (error) {
    if (axios.isCancel(error)) throw error;
    return null;
  }
}

/** Sotuvchi va optovik SMS kod bilan kiradimi (`true`) yoki telefon va parol bilan (`false`). */
export function useSmsLogin(): boolean {
  const query = useQuery({
    queryKey: LOGIN_OPTIONS_KEY,
    queryFn: ({ signal }) => getLoginOptions(signal),
    enabled: SMS_LOGIN_OVERRIDE === null,
    retry: false,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  return resolveSmsLogin({ override: SMS_LOGIN_OVERRIDE, server: query.data, env: SMS_LOGIN_ENV });
}

/**
 * Server SMS yo'lini `SMS_LOGIN_DISABLED` bilan yopdi (sozlama kirish sahifasi ochilgandan keyin o'zgardi yoki sozlamalar
 * endpointi hali yo'q) — sahifa darhol parol shakliga o'tadi.
 */
export function markSmsLoginDisabled(client: QueryClient): void {
  const closed: LoginOptions = { smsLogin: false };
  client.setQueryData(LOGIN_OPTIONS_KEY, closed);
}
