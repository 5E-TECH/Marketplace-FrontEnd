import type { CallDevice } from '../lib/callRules';

/**
 * «Ovoz sozlamasi» (operator-softfon 24): qo'ng'iroq qurilmasi, mikrofon, karnay va ovoz balandligi — «Sozlama shu
 * kompyuterda saqlanadi». Qurilma ID lari brauzerniki (`enumerateDevices`), boshqa kompyuterga o'tmaydi.
 */
export interface SoftphonePrefs {
  device: CallDevice;
  micId: string | null;
  speakerId: string | null;
  /** 0–100 */
  volume: number;
}

const KEY = 'elchi.operator.audio';
export const DEFAULT_PREFS: SoftphonePrefs = { device: 'BROWSER', micId: null, speakerId: null, volume: 80 };

export function readSoftphonePrefs(): SoftphonePrefs {
  try {
    const raw = window.localStorage.getItem(KEY);
    const stored = raw ? (JSON.parse(raw) as Partial<SoftphonePrefs>) : {};
    return {
      device: stored.device === 'DESK' ? 'DESK' : 'BROWSER',
      micId: typeof stored.micId === 'string' ? stored.micId : null,
      speakerId: typeof stored.speakerId === 'string' ? stored.speakerId : null,
      volume: typeof stored.volume === 'number' && stored.volume >= 0 && stored.volume <= 100 ? stored.volume : DEFAULT_PREFS.volume,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function writeSoftphonePrefs(prefs: SoftphonePrefs): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch { /* xususiy oyna — faqat shu sessiyada */ }
}
