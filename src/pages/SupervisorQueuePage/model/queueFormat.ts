import { RED_WAIT_MINUTES } from '../../../features/supervisor/model/supervisorTypes';

const MINUTE = 60_000;

/** «Qoldi» sanog'i: «02:18» (manfiy bo'lsa — «00:00»). */
export function countdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/** Bron qoldig'i rangi: 1 daqiqadan kam — qizil, 3 daqiqadan kam — sariq (nazoratchi-navbat «Bronda» tabi). */
export function countdownTone(ms: number): 'danger' | 'warning' | null {
  if (ms < MINUTE) return 'danger';
  if (ms < 3 * MINUTE) return 'warning';
  return null;
}

/** Rejalashtirilgan vaqtgacha: «3 daqiqadan keyin», «1 soat 8 daqiqadan keyin» — yuqoriga yaxlitlangan daqiqa. */
export function untilParts(at: number, now: number): { hours: number; minutes: number } {
  const total = Math.max(1, Math.ceil((at - now) / MINUTE));
  return { hours: Math.floor(total / 60), minutes: total % 60 };
}

/** Necha daqiqa o'tdi (pastga yaxlitlangan): «Vaqti o‘tdi · 7 daq». */
export const minutesSince = (at: number, now: number) => Math.max(0, Math.floor((now - at) / MINUTE));

export interface WaitDot {
  id: string;
  minutes: number;
  /** Shu daqiqadagi nechanchi nuqta (0 dan) — ustma-ust qo'yiladi. */
  stack: number;
  red: boolean;
}

export interface WaitChart {
  /** O'q oxiri, daqiqa: kamida 40, 10 ga karrali (54 daq → 60). */
  max: number;
  ticks: number[];
  dots: WaitDot[];
  /** Eng baland ustun (nuqtalar soni). */
  height: number;
}

/**
 * «Navbatdagi yangi lidlar — qancha kutyapti» nuqtali chizig'i: har lid — o'z daqiqasida nuqta, bir daqiqadagilar
 * ustma-ust; 10 daqiqadan ortig'i qizil.
 */
export function waitChart(leads: ReadonlyArray<{ id: string; minutes: number }>): WaitChart {
  const longest = leads.reduce((max, lead) => Math.max(max, lead.minutes), 0);
  const max = Math.max(40, Math.ceil(longest / 10) * 10);
  const ticks = Array.from({ length: max / 10 + 1 }, (_, index) => index * 10);
  const seen = new Map<number, number>();
  // Bir daqiqadagilar navbat tartibida (eng yangisi pastda) — `sort` barqaror.
  const dots = [...leads]
    .sort((a, b) => a.minutes - b.minutes)
    .map((lead) => {
      const stack = seen.get(lead.minutes) ?? 0;
      seen.set(lead.minutes, stack + 1);
      return { id: lead.id, minutes: lead.minutes, stack, red: lead.minutes >= RED_WAIT_MINUTES };
    });
  return { max, ticks, dots, height: Math.max(0, ...seen.values()) };
}
