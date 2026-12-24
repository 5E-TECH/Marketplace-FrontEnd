import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLiveQuery } from '../../../shared/api/liveQuery';
import type { Complaint, ComplaintQuery } from '../model/complaintTypes';
import { closeComplaint, createComplaint, getComplaint, getComplaints, reviewComplaint, scanComplaints } from './complaintsApi';

export const complaintKeys = {
  all: ['complaints'] as const,
  list: (query: ComplaintQuery) => ['complaints', 'list', query] as const,
  detail: (id: string) => ['complaints', 'detail', id] as const,
  scan: (affiliateId: string | null) => ['complaints', 'scan', affiliateId ?? ''] as const,
  /** Operator shu sessiyada yuborgan shikoyatlar (lid bo'yicha) — operator ro'yxatni o'qiy olmaydi. */
  sent: (leadId: string) => ['complaints', 'sent', leadId] as const,
};

/** Admin ro'yxati — jonli: operatorlar yangi shikoyat yozadi, boshqa admin ko'rib chiqadi. */
export function useComplaintsQuery(query: ComplaintQuery, enabled = true) {
  return useLiveQuery({ queryKey: complaintKeys.list(query), queryFn: ({ signal }) => getComplaints(query, signal), placeholderData: keepPreviousData, enabled });
}

/** Tab soni: shu filtrlar bilan `limit=1` — javobdagi `total` (taklif `counts` yo'q). */
export function useComplaintCountQuery(query: ComplaintQuery, enabled = true) {
  return useQuery({ queryKey: complaintKeys.list({ ...query, page: 1, limit: 1 }), queryFn: ({ signal }) => getComplaints({ ...query, page: 1, limit: 1 }, signal), enabled, placeholderData: keepPreviousData, select: (page) => page.total, retry: 1 });
}

export function useComplaintQuery(id: string | null | undefined) {
  return useQuery({ queryKey: complaintKeys.detail(id ?? ''), queryFn: ({ signal }) => getComplaint(String(id), signal), enabled: Boolean(id), retry: 1 });
}

/** Lid / buyurtma kartasi: sotuvchining shikoyatlari (sahifalab), ajratish — chaqiruvchida. */
export function useComplaintScanQuery(affiliateId: string | null, enabled: boolean) {
  return useQuery({ queryKey: complaintKeys.scan(affiliateId), queryFn: ({ signal }) => scanComplaints(affiliateId, signal), enabled, retry: 1, staleTime: 30_000 });
}

/** Operator: shu lid bo'yicha shu sessiyada yuborilganlar (oxirgisi birinchi). */
export function useSentComplaints(leadId: string): Complaint[] {
  return useQuery<Complaint[]>({ queryKey: complaintKeys.sent(leadId), queryFn: () => [], initialData: [], staleTime: Infinity, gcTime: Infinity }).data;
}

/**
 * Yozish. Javobdan keyin ro'yxatlar qayta so'raladi (kutilmaydi — oyna yopilib, toast chiqadi); operator uchun shikoyat
 * shu lid kartasida belgi va tarix qatori bo'lib qoladi.
 */
export function useCreateComplaintMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: createComplaint,
    onSuccess: (complaint) => {
      // Xodim yozgan shikoyat doim lidga bog'langan (BE-137: lidsizi — faqat sayt formasidan).
      const { leadId } = complaint;
      if (leadId) client.setQueryData<Complaint[]>(complaintKeys.sent(leadId), (current = []) => [complaint, ...current.filter((item) => item.id !== complaint.id)]);
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: complaintKeys.all, predicate: (query) => query.queryKey[1] !== 'sent' });
    },
  });
}

function useInvalidateAfterChange() {
  const client = useQueryClient();
  return (complaint?: Complaint) => {
    if (complaint) client.setQueryData(complaintKeys.detail(complaint.id), complaint);
    void client.invalidateQueries({ queryKey: complaintKeys.all, predicate: (query) => query.queryKey[1] !== 'sent' && query.queryKey[1] !== 'detail' });
    // Chora firibgarlik markazida hodisa va choralar tarixiga yoziladi.
    void client.invalidateQueries({ queryKey: ['admin-fraud'] });
  };
}

export function useReviewComplaintMutation() {
  const invalidate = useInvalidateAfterChange();
  const client = useQueryClient();
  return useMutation({
    mutationFn: reviewComplaint,
    onSuccess: (complaint) => invalidate(complaint),
    onError: (_error, id) => {
      // 409 — boshqa admin olgan yoki yopgan: joriy holat qayta o'qiladi.
      invalidate();
      void client.invalidateQueries({ queryKey: complaintKeys.detail(id) });
    },
  });
}

export function useCloseComplaintMutation() {
  const invalidate = useInvalidateAfterChange();
  const client = useQueryClient();
  return useMutation({
    mutationFn: closeComplaint,
    onSuccess: (complaint) => invalidate(complaint),
    onError: (_error, { id }) => {
      // 502 (akkaunt bloklanmadi) da shikoyat baribir yopilgan bo'lishi mumkin; 409 da boshqa admin yopgan.
      invalidate();
      void client.invalidateQueries({ queryKey: complaintKeys.detail(id) });
    },
  });
}
