import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { sellerProfileKey } from '../../sellerProfile/api/sellerProfileApi';
import { getLegalDocument } from '../../sellerAuth/api/sellerAuthApi';
import { LEGAL_TYPES, type LegalAcceptanceQuery, type LegalType, type PublishLegalInput } from '../model/legalTypes';
import { getLegalAcceptances, getLegalPublishEntries, getLegalVersions, publishLegalDocument } from './legalDocumentsApi';

/**
 * Ofertalar sahifasi so'rovlari. Joriy hujjat kaliti — sotuvchi ekranlari bilan umumiy (`['legal', 'documents', type]`):
 * e'londan keyin shu sessiyadagi ro'yxat va kabinet ham yangi versiyani ko'radi.
 */
export const legalKeys = {
  document: (type: LegalType) => ['legal', 'documents', type] as const,
  publishes: ['legal', 'admin', 'publishes'] as const,
  versions: (type: LegalType) => ['legal', 'admin', 'versions', type] as const,
  acceptances: (type: LegalType, query?: LegalAcceptanceQuery) => (query ? ['legal', 'admin', 'acceptances', type, query] as const : ['legal', 'admin', 'acceptances', type] as const),
};

/** Uchala hujjatning joriy versiyasi (chap ro'yxatdagi versiya raqami). Sahifada — har safar yangisi (staleTime 0). */
export function useLegalDocumentsQueries() {
  return useQueries({
    queries: LEGAL_TYPES.map((type) => ({
      queryKey: legalKeys.document(type),
      queryFn: ({ signal }: { signal: AbortSignal }) => getLegalDocument(type, signal),
      staleTime: 0,
    })),
  });
}

export function useLegalPublishesQuery() {
  return useQuery({ queryKey: legalKeys.publishes, queryFn: ({ signal }) => getLegalPublishEntries(signal), staleTime: 30_000 });
}

export function useLegalVersionsQuery(type: LegalType) {
  return useQuery({ queryKey: legalKeys.versions(type), queryFn: ({ signal }) => getLegalVersions(type, signal), staleTime: 30_000 });
}

export function useLegalAcceptancesQuery(type: LegalType, query: LegalAcceptanceQuery, enabled = true) {
  return useQuery({
    queryKey: legalKeys.acceptances(type, query),
    queryFn: ({ signal }) => getLegalAcceptances(type, query, signal),
    staleTime: 30_000,
    placeholderData: (previous) => previous,
    enabled,
  });
}

/** Chap ro'yxatdagi «qayta qabul kerak» belgisi — har hujjatning sonlari (taklif jurnali bo'lsa). */
export function useLegalCountsQueries() {
  return useQueries({
    queries: LEGAL_TYPES.map((type) => ({
      queryKey: legalKeys.acceptances(type, { page: 1, limit: 1 }),
      queryFn: ({ signal }: { signal: AbortSignal }) => getLegalAcceptances(type, { page: 1, limit: 1 }, signal),
      staleTime: 30_000,
    })),
  });
}

export function usePublishLegalMutation(type: LegalType) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: PublishLegalInput) => publishLegalDocument(type, input),
    onSuccess: (document) => {
      client.setQueryData(legalKeys.document(type), document);
      // Sahifa yopilmaydi — kutish shart emas; profil (qayta qabul) ham yangilansin.
      void client.invalidateQueries({ queryKey: ['legal'] });
      void client.invalidateQueries({ queryKey: sellerProfileKey });
    },
  });
}

/** Bitta hujjatning joriy versiyasi — ofertalar sahifasida har safar yangisi (sotuvchi ekranlari bilan umumiy kalit). */
export function useLegalCurrentQuery(type: LegalType, enabled = true) {
  return useQuery({ queryKey: legalKeys.document(type), queryFn: ({ signal }) => getLegalDocument(type, signal), staleTime: 0, enabled });
}
