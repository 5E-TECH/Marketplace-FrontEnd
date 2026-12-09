import { useEffect, useState } from 'react';

/** Daqiqalik soat: «bugun, 14:20», ushlov kuni — sahifani har soniyada qayta chizmaslik uchun. */
export function useMinuteNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}
