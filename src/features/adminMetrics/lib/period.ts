import { addDays } from '../../../shared/lib/tashkentTime';

/**
 * Davr (komponentlar-E §9; admin-panel «Oynalar»): tayyor davrlar va «Boshqa davr» (kalendar). Chegaralar — Toshkent
 * sanasi, ikkala uchi ham kiradi; kelajak kunlar yopiq; ko'pi bilan 366 kun (BE-46). URL: `?davr=last7` yoki
 * `?davr=custom&dan=2027-01-08&gacha=2027-01-14` — KPI havolasi hisobotni shu davr bilan ochadi.
 */

export const PERIOD_PRESETS = ['today', 'yesterday', 'last7', 'last30', 'thisMonth'] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number];
export type PeriodKind = PeriodPreset | 'custom';

/** BE-46: bir so'rovda ko'pi bilan 366 kun. */
export const MAX_PERIOD_DAYS = 366;

export interface Period {
  kind: PeriodKind;
  from: string;
  to: string;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDay(value: string | null | undefined): value is string {
  if (!value || !DAY.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Davrdagi kunlar soni (ikkala uchi bilan). */
export const periodLength = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;

export function presetRange(preset: PeriodPreset, today: string): { from: string; to: string } {
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'yesterday': {
      const day = addDays(today, -1);
      return { from: day, to: day };
    }
    case 'last30':
      return { from: addDays(today, -29), to: today };
    case 'thisMonth':
      return { from: `${today.slice(0, 8)}01`, to: today };
    case 'last7':
    default:
      return { from: addDays(today, -6), to: today };
  }
}

/**
 * URL dan davr: noto'g'ri, kelajak yoki `maxDays` (sukut — 366) kundan uzun «Boshqa davr» — sukut davriga qaytadi.
 * Sotuvchilar ro'yxati (BE-55) — ko'pi bilan 92 kun.
 */
export function readPeriod(params: URLSearchParams, today: string, fallback: PeriodPreset, maxDays: number = MAX_PERIOD_DAYS): Period {
  const kind = params.get('davr');
  if (kind === 'custom') {
    const from = params.get('dan');
    const to = params.get('gacha');
    if (isIsoDay(from) && isIsoDay(to) && from <= to && to <= today && periodLength(from, to) <= maxDays) {
      return { kind: 'custom', from, to };
    }
  }
  const preset = (PERIOD_PRESETS as readonly string[]).includes(kind ?? '') ? (kind as PeriodPreset) : fallback;
  return { kind: preset, ...presetRange(preset, today) };
}

/** Davrni URL ga yozadi (boshqa parametrlar saqlanadi). */
export function writePeriod(params: URLSearchParams, period: Pick<Period, 'kind' | 'from' | 'to'>): URLSearchParams {
  const next = new URLSearchParams(params);
  next.set('davr', period.kind);
  if (period.kind === 'custom') {
    next.set('dan', period.from);
    next.set('gacha', period.to);
  } else {
    next.delete('dan');
    next.delete('gacha');
  }
  return next;
}

/** Shu davr bilan boshqa sahifa havolasi (KPI → hisobot): `?davr=today` yoki `?davr=custom&dan=…&gacha=…`. */
export function periodSearch(period: Period): string {
  return `?${writePeriod(new URLSearchParams(), period).toString()}`;
}

const ddmm = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
export const ddmmyyyy = (iso: string) => `${ddmm(iso)}.${iso.slice(0, 4)}`;

/** «14.01.2027», «08.01–14.01.2027», yil har xil bo'lsa — «28.12.2026–03.01.2027». */
export function rangeText(from: string, to: string): string {
  if (from === to) return ddmmyyyy(to);
  return from.slice(0, 4) === to.slice(0, 4) ? `${ddmm(from)}–${ddmmyyyy(to)}` : `${ddmmyyyy(from)}–${ddmmyyyy(to)}`;
}

/** Oyna pastidagi «08.01 – 14.01.2027» (tire atrofida bo'shliq). */
export function rangeTextSpaced(from: string, to: string): string {
  return rangeText(from, to).replace('–', ' – ');
}

/** Davr bitta kunmi — sarlavhalar «Bugun …» / «7 kunda …». */
export const isSingleDay = (period: Pick<Period, 'from' | 'to'>) => period.from === period.to;

/** Oy katagi: oldingi/keyingi oy kunlari ham ko'rinadi (kulrang), hafta dushanbadan. */
export function calendarDays(year: number, month: number): Array<{ iso: string; inMonth: boolean }> {
  const first = new Date(Date.UTC(year, month, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const total = Math.ceil((offset + last) / 7) * 7;
  return Array.from({ length: total }, (_, index) => {
    const date = new Date(Date.UTC(year, month, 1 - offset + index));
    return { iso: date.toISOString().slice(0, 10), inMonth: date.getUTCMonth() === month };
  });
}
