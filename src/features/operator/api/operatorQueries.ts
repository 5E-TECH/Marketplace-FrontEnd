import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { getApiErrorStatus } from '../../../shared/api/apiError';
import { useLiveQuery } from '../../../shared/api/liveQuery';
import type { LeadCard, LeadPrice, LeadResultAccepted, LeadResultInput, WhereDeliver } from '../model/operatorTypes';
import { currentClientDevice } from '../../../shared/lib/clientDevice';
import {
  addLeadItem,
  confirmLeadAddress,
  declineLeadUpsell,
  getLeadUpsell,
  getLeadCard,
  getOperatorAttempts,
  getLeadProduct,
  getOperatorLeads,
  getOperatorState,
  getOperatorStats,
  getQueueSummary,
  submitLeadResult,
  quoteLeadItem,
  quoteLeadPrice,
  removeLeadItem,
  takeNextLead,
  updateLeadItem,
  updateOperatorState,
  type LeadAddressInput,
  type LeadItemQuoteInput,
  type OperatorState,
} from './operatorApi';

export const operatorKeys = {
  all: ['operator'] as const,
  state: ['operator', 'state'] as const,
  leads: ['operator', 'leads'] as const,
  lead: (id: string) => ['operator', 'lead', id] as const,
  product: (id: string) => ['operator', 'lead', id, 'product'] as const,
  /** `lines` — ko'p tovarli lid qatorlari (id:son): qator qo'shilsa yoki o'zgarsa summa qayta so'raladi. */
  quote: (id: string, quantity: number, whereDeliver: WhereDeliver, lines = '') => ['operator', 'lead', id, 'quote', quantity, whereDeliver, lines] as const,
  upsell: (id: string) => ['operator', 'lead', id, 'upsell'] as const,
  itemQuote: (id: string, input: LeadItemQuoteInput, lines: string) => ['operator', 'lead', id, 'item-quote', input.productId, input.quantity, input.leadQuantity, input.whereDeliver, lines] as const,
  queue: ['operator', 'queue-summary'] as const,
  stats: (from: string, to: string) => ['operator', 'stats', from, to] as const,
  attempts: (from: string, to: string) => ['operator', 'attempts', from, to] as const,
  call: (id: string) => ['operator', 'call', id] as const,
  softphone: ['operator', 'softphone'] as const,
};

/** Bron 10 daqiqa — ro'yxat tez-tez yangilanadi. */
const LEADS_INTERVAL_MS = 15_000;
export const DEFAULT_MAX_BOOKINGS = 5;

export function useOperatorLeadsQuery() {
  return useLiveQuery({ queryKey: operatorKeys.leads, queryFn: ({ signal }) => getOperatorLeads(signal), intervalMs: LEADS_INTERVAL_MS });
}

export function useOperatorStatsQuery(from: string, to: string) {
  return useLiveQuery({ queryKey: operatorKeys.stats(from, to), queryFn: ({ signal }) => getOperatorStats(from, to, signal), intervalMs: 60_000 });
}

/** «Bugungi urinishlarim · oxirgi 10 tasi, jami 38» (operator-bosh). */
export function useOperatorAttemptsQuery(from: string, to: string) {
  return useLiveQuery({ queryKey: operatorKeys.attempts(from, to), queryFn: ({ signal }) => getOperatorAttempts(from, to, 10, signal), intervalMs: 60_000 });
}

/**
 * Buyurtma formasi: miqdor yoki yetkazish o'zgarsa — server summasi (BE-09). Xato avtomatik qaytarilmaydi:
 * operator «Qayta hisoblash» ni bosadi; yangi summa kelguncha oldingisi xira ko'rinadi, tasdiqlash yopiq.
 */
export function useLeadQuoteQuery(id: string, quantity: number, whereDeliver: WhereDeliver, enabled: boolean, initial: LeadPrice | null, lines = '') {
  return useQuery({
    queryKey: operatorKeys.quote(id, quantity, whereDeliver, lines),
    queryFn: ({ signal }) => quoteLeadPrice(id, quantity, whereDeliver, signal),
    enabled,
    retry: false,
    staleTime: 30_000,
    // Birinchi o'zgarishda oldingi summa — lid kartasidagi narx.
    placeholderData: (previous) => previous ?? initial ?? undefined,
  });
}

/** «Navbatda: N ta lid» — yangi ariza kelsa «Keyingi lid» o'zi yonadi (sahifani yangilash shart emas). */
export function useQueueSummaryQuery() {
  return useLiveQuery({ queryKey: operatorKeys.queue, queryFn: ({ signal }) => getQueueSummary(signal), intervalMs: LEADS_INTERVAL_MS });
}

/**
 * Joriy holat — taklif qilingan `GET /operator/state` dan (BE-13). Backendda hali yo'q
 * bo'lsa so'rov yiqiladi va holat «Oflayn» deb ko'rinadi: o'zgartirilgan javob
 * (`PUT`) baribir keshga yoziladi.
 */
export function useOperatorStateQuery() {
  return useQuery({
    queryKey: operatorKeys.state,
    queryFn: ({ signal }) => getOperatorState(signal),
    retry: 1,
    // FE-50: telefon yoki planshetda — 10 s (admin ruxsat bersa ish joyi ochiladi, o'chirsa tez yopiladi; SSE yo'q).
    refetchInterval: () => (currentClientDevice() !== 'DESKTOP' ? 10_000 : 30_000),
  });
}

/** Lid kartasi. «Keyingi lid» javobi keshga darhol yoziladi — karta 1 soniyada (OPR-2). */
export function useLeadCardQuery(id: string | null) {
  return useQuery({
    queryKey: operatorKeys.lead(id ?? ''),
    queryFn: ({ signal }) => getLeadCard(id ?? '', signal),
    enabled: Boolean(id),
    retry: false,
  });
}

export function useLeadProductQuery(id: string | null, enabled: boolean) {
  return useQuery({
    queryKey: operatorKeys.product(id ?? ''),
    queryFn: ({ signal }) => getLeadProduct(id ?? '', signal),
    enabled: Boolean(id) && enabled,
    staleTime: 5 * 60_000,
  });
}

/** Navbat, bronlar va holat birga o'zgaradi — bittasi yangilansa hammasi. */
function refreshQueue(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: operatorKeys.leads });
  void queryClient.invalidateQueries({ queryKey: operatorKeys.state });
  void queryClient.invalidateQueries({ queryKey: operatorKeys.queue });
}

export function useOperatorStateMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (state: OperatorState) => updateOperatorState(state),
    onSuccess: (info) => {
      queryClient.setQueryData(operatorKeys.state, info);
      void queryClient.invalidateQueries({ queryKey: operatorKeys.leads });
      void queryClient.invalidateQueries({ queryKey: operatorKeys.queue });
    },
  });
}

export function useTakeNextLeadMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: takeNextLead,
    onSuccess: (card) => {
      queryClient.setQueryData(operatorKeys.lead(card.id), card);
      refreshQueue(queryClient);
    },
  });
}

export function useSubmitLeadResultMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: LeadResultInput }) => submitLeadResult(id, input),
    onSuccess: (_result, { id }) => {
      queryClient.removeQueries({ queryKey: operatorKeys.lead(id), exact: true });
      refreshQueue(queryClient);
      void queryClient.invalidateQueries({ queryKey: ['operator', 'stats'] });
      void queryClient.invalidateQueries({ queryKey: ['operator', 'attempts'] });
    },
  });
}

export interface ConfirmOrderInput {
  card: LeadCard;
  address: LeadAddressInput;
  quantity: number;
  comment?: string;
}

/** Manzil tasdiqlanmagan yoki operator tuzatgan — avval saqlanadi (PATCH tasdiq ham, tuzatish ham). */
export function addressNeedsSave(current: LeadCard['address'], next: LeadAddressInput): boolean {
  return !current?.confirmedAt
    || current.regionSoato !== next.regionSoato
    || current.districtSoato !== next.districtSoato
    || current.addressLine !== next.addressLine
    || current.whereDeliver !== next.whereDeliver;
}

/**
 * «Buyurtmani tasdiqlash» (FE-09): manzil formadagidek saqlanadi — tasdiq, tuzatish lid tarixiga; keyin natija.
 * Server tasdiqsiz manzilni rad etadi (400 ADDRESS_NOT_CONFIRMED). Javob — natija va manzildan keyingi karta:
 * muvaffaqiyat kartasi va lid tarixi shundan (tasdiqlangan lid serverda operatorga endi ko'rinmaydi).
 */
export function useConfirmOrderMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ card, address, quantity, comment }: ConfirmOrderInput): Promise<{ result: LeadResultAccepted; card: LeadCard }> => {
      let saved = card;
      if (addressNeedsSave(card.address, address)) {
        saved = await confirmLeadAddress(card.id, address);
        queryClient.setQueryData(operatorKeys.lead(card.id), saved);
      }
      const result = await submitLeadResult(card.id, { outcome: 'CONFIRMED', quantity, ...(comment ? { comment } : {}) });
      return { result, card: saved };
    },
    onSuccess: () => {
      refreshQueue(queryClient);
      void queryClient.invalidateQueries({ queryKey: ['operator', 'stats'] });
      void queryClient.invalidateQueries({ queryKey: ['operator', 'attempts'] });
    },
  });
}

// ── FE-29: ko'p tovarli buyurtma va qo'shimcha taklif (BE-34, BE-45) ──

/** Taklif endpointi backendda hali yo'q (404/405) — ekran o'sha qismni ko'rsatmaydi yoki sababi bilan yopadi. */
export const isMissingEndpoint = (error: unknown) => {
  const status = getApiErrorStatus(error);
  return status === 404 || status === 405;
};

/**
 * Qo'shimcha taklif (BE-45). 12-qoida oynasi yoqilgan bo'lsa daqiqada bir yangilanadi — 18:00 o'tganda blok o'zi
 * yopiladi. Xato avtomatik qaytarilmaydi.
 */
export function useLeadUpsellQuery(id: string, enabled: boolean) {
  return useQuery({
    queryKey: operatorKeys.upsell(id),
    queryFn: ({ signal }) => getLeadUpsell(id, signal),
    enabled,
    retry: false,
    refetchInterval: (query) => (query.state.data?.window ? 60_000 : false),
  });
}

/**
 * Taklif (fe-29 §1): oynadagi «Buyurtma qayta hisoblanadi» — qo'shimcha tovar bilan posilka summasi (lid
 * o'zgarmaydi). Yangi summa kelguncha oldingisi ko'rinadi; xato avtomatik qaytarilmaydi.
 */
export function useLeadItemQuoteQuery(id: string, input: LeadItemQuoteInput, lines: string, enabled: boolean) {
  return useQuery({
    queryKey: operatorKeys.itemQuote(id, input, lines),
    queryFn: ({ signal }) => quoteLeadItem(id, input, signal),
    enabled,
    retry: false,
    staleTime: 30_000,
    placeholderData: (previous) => previous,
  });
}

/**
 * Qator amallari: javob — yangilangan karta, darhol keshga (forma qatorlari va summa shundan); taklif qayta
 * so'raladi (`IN_LEAD`, qo'shilgan qatorlar). Hook darajasida — oyna yopilsa ham karta yangilanadi.
 */
function useLeadItemsUpdate(id: string) {
  const queryClient = useQueryClient();
  return (card: LeadCard) => {
    queryClient.setQueryData(operatorKeys.lead(id), card);
    void queryClient.invalidateQueries({ queryKey: operatorKeys.upsell(id) });
  };
}

export function useAddLeadItemMutation(id: string) {
  const update = useLeadItemsUpdate(id);
  return useMutation({
    mutationFn: ({ productId, quantity }: { productId: string; quantity: number }) => addLeadItem(id, { productId, quantity }),
    onSuccess: update,
  });
}

export function useRemoveLeadItemMutation(id: string) {
  const update = useLeadItemsUpdate(id);
  return useMutation({
    mutationFn: (itemId: string) => removeLeadItem(id, itemId),
    onSuccess: update,
  });
}

/** Taklif (fe-29 §2): birinchidan boshqa qator soni. */
export function useUpdateLeadItemMutation(id: string) {
  const update = useLeadItemsUpdate(id);
  return useMutation({
    mutationFn: ({ itemId, quantity }: { itemId: string; quantity: number }) => updateLeadItem(id, itemId, quantity),
    onSuccess: update,
  });
}

export function useDeclineUpsellMutation(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => declineLeadUpsell(id),
    onSuccess: (upsell) => queryClient.setQueryData(operatorKeys.upsell(id), upsell),
  });
}
