/**
 * Tab va filtrlardagi son. So'rov xato bergan yoki hali kelmagan bo'lsa son noma'lum — «0» emas, «—»:
 * foydalanuvchi «navbat bo'sh» deb o'ylamasin (umumiy-xato-yuklanish: sonlar faqat kelgan javobdan).
 */
export const UNKNOWN_COUNT = '—';

export const countText = (value: number | null | undefined): number | string => value ?? UNKNOWN_COUNT;

/** Son hali kelmagan — «…»; so'rov xato bergan — «—» (cheksiz «…» emas). */
export const loadingCountText = (value: number | null | undefined, failed: boolean): number | string => value ?? (failed ? UNKNOWN_COUNT : '…');
