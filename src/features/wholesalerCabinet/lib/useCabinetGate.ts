import { useCabinetProfileQuery } from '../api/cabinetQueries';
import { cabinetGate, readPaperAccepted } from './cabinetGate';

/** Profil va darvoza holati: `null` — profil hali yuklanmoqda yoki yuklanmadi (sahifa o'z xatosini ko'rsatadi). */
export function useCabinetGate(enabled = true) {
  const profile = useCabinetProfileQuery(enabled);
  const gate = profile.isSuccess ? cabinetGate(profile.data, readPaperAccepted(profile.data?.id)) : null;
  return { profile, gate };
}
