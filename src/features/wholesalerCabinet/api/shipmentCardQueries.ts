import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLiveQuery } from '../../../shared/api/liveQuery';
import { cabinetKeys } from './cabinetQueries';
import { getShipmentCard, sendShipmentDispute } from './shipmentCardApi';

/**
 * Postavka kartasi: `cabinetKeys.shipments` ostida — «Jo'natdim», bekor qilish va tahrir mutatsiyalari kartani ham
 * yangilaydi. 60 soniyada so'raladi: omborchi qabulni yakunlasa «Farq akti keldi» xabari chiqadi.
 */
export const shipmentCardKey = (id: string) => [...cabinetKeys.shipments, 'view', id] as const;

export function useShipmentCardQuery(id: string) {
  return useLiveQuery({ queryKey: shipmentCardKey(id), queryFn: ({ signal }) => getShipmentCard(id, signal), enabled: Boolean(id), intervalMs: 60_000 });
}

export function useShipmentDisputeMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: sendShipmentDispute,
    onSuccess: (_dispute, request) => client.invalidateQueries({ queryKey: shipmentCardKey(request.id) }),
  });
}
