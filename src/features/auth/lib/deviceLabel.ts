/**
 * «Chrome · Windows» — sessiyalar ro'yxati uchun (sotuvchi-profil «Faol sessiyalar»). Backend qurilmani bermasa
 * (hozircha `userAgent` yo'q — taklif) yoki brauzer tanilmasa — `null`: ekranda xom User-Agent satri chiqmaydi,
 * chaqiruvchi o'z matnini beradi («16.12.2026, 17:01 dagi kirish»).
 */
export function deviceLabel(userAgent: string | null): string | null {
  if (!userAgent) return null;
  // Mock va eski javoblarda tayyor yorliq keladi («Chrome · Linux») — o'zini qaytaramiz (haqiqiy UA da «/» bor).
  if (/^[\p{L}\d .·-]{1,40}$/u.test(userAgent)) return userAgent;
  const browser = /Edg\//.test(userAgent)
    ? 'Edge'
    : /OPR\//.test(userAgent)
      ? 'Opera'
      : /Chrome\//.test(userAgent)
        ? 'Chrome'
        : /Firefox\//.test(userAgent)
          ? 'Firefox'
          : /Safari\//.test(userAgent)
            ? 'Safari'
            : null;
  const system = /Android/.test(userAgent)
    ? 'Android'
    : /iPhone|iPad/.test(userAgent)
      ? 'iPhone'
      : /Windows/.test(userAgent)
        ? 'Windows'
        : /Mac OS X/.test(userAgent)
          ? 'macOS'
          : /Linux/.test(userAgent)
            ? 'Linux'
            : null;
  if (!browser && !system) return null;
  return [browser, system].filter(Boolean).join(' · ');
}
