import type { CabinetGate, WholesalerProfile } from '../model/cabinetTypes';

/**
 * Kabinet darvozasi (karkas-E §2.8, optovik-royxat/imzo/yopiq): profil yozuviga qarab menyuli kabinet yoki karkassiz
 * sahifa. Yozuv yo'q (backend 404) — ro'yxatni yakunlash; tekshiruvda, rad etilgan, to'xtatilgan — yopiq sahifa;
 * admin kiritgan va shartnomasi qog'ozda (`contractVersion` null) — elektron imzo taklifi.
 *
 * `paperAccepted` — optovik imzo sahifasida «qog'oz shartnoma amal qiladi» bilan kabinetga o'tgan (elektron imzo
 * backendda hali yo'q yoki shartnoma matni kuchga kirmagan — taklif §3): shu qurilmada qayta so'ralmaydi.
 */
export function cabinetGate(profile: WholesalerProfile | null, paperAccepted = false): CabinetGate {
  if (!profile) return { kind: 'register' };
  if (profile.status === 'PENDING') return { kind: 'pending', profile };
  if (profile.status === 'REJECTED') return { kind: 'rejected', profile };
  if (profile.status === 'SUSPENDED') return { kind: 'suspended', profile };
  if (!profile.contractVersion && !paperAccepted) return { kind: 'sign', profile };
  return { kind: 'open', profile };
}

/**
 * Mahsulot taklifi ochiqmi (BE-30, TC1): shartnoma raqami va sanasi bor, optovik rad etilmagan va to'xtatilmagan.
 * O'zi ro'yxatdan o'tganda backend raqamni o'zi beradi (`OPT-E-<id>`) — tekshiruvdagi ariza ham taklif tayyorlaydi.
 */
export function canProposeProducts(profile: WholesalerProfile | null | undefined): boolean {
  if (!profile || profile.status === 'REJECTED' || profile.status === 'SUSPENDED') return false;
  return Boolean(profile.contractNumber && profile.contractDate);
}

/** Postavka arizasi faqat tasdiqlangan (faol) optovikka (BE-30: aks holda 403). */
export function canDeclareShipments(profile: WholesalerProfile | null | undefined): boolean {
  return profile?.status === 'ACTIVE';
}

const PAPER_KEY = 'elchi.wholesaler.paperContract';

/** Imzo sahifasidagi «qog'oz shartnoma bilan davom etish» — optovik ID si bo'yicha (boshqa akkauntga o'tmaydi). */
export function readPaperAccepted(profileId: string | undefined): boolean {
  if (!profileId) return false;
  try {
    return window.localStorage.getItem(PAPER_KEY) === profileId;
  } catch {
    return false;
  }
}

export function rememberPaperAccepted(profileId: string): void {
  try {
    window.localStorage.setItem(PAPER_KEY, profileId);
  } catch {
    // Saqlab bo'lmasa (maxfiy rejim) — keyingi kirishda sahifa yana so'raydi.
  }
}

/** Kabinet yopiq bo'lganda karkassiz sahifa (FE-23): ro'yxatni yakunlash, imzo yoki holat sahifasi. */
export const GATE_PATHS: Record<Exclude<CabinetGate['kind'], 'open'>, string> = {
  register: '/wholesaler/register',
  sign: '/wholesaler/contract',
  pending: '/wholesaler/status',
  rejected: '/wholesaler/status',
  suspended: '/wholesaler/status',
};

/**
 * Tekshiruvdagi optovik mahsulot taklif qila oladi (BE-30: shartnomali PENDING) — optovik-yopiq «Kutayotganda mahsulot
 * taklifini tayyorlang»: mahsulotlar bo'limi ochiq, qolgani (postavka, qoldiq, to'lov) tasdiqdan keyin.
 */
export const PENDING_OPEN_PATHS = ['/wholesaler/products'] as const;
