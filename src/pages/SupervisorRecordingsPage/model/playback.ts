import { isAxiosError } from 'axios';
import { createContext, useContext } from 'react';
import type { CallView } from './callView';
import type { StereoWave } from './waveform';

/** Ijro holati: pleyer kartasi va telefondagi pastki mini-pleyer bir xil `audio` ni boshqaradi. */
export interface Playback {
  view: CallView;
  /** Havola so'ralgan (tinglash audit jurnaliga yozildi yoki yozilmoqda). */
  requested: boolean;
  loading: boolean;
  ready: boolean;
  failed: boolean;
  /** Xato havola berilgandan keyin (fayl yoki ijro) — backend tinglashni havola berilganda auditga yozadi. */
  failedAfterLink: boolean;
  error: unknown;
  wave: StereoWave | null;
  waveFailed: boolean;
  current: number;
  duration: number;
  playing: boolean;
  speed: string;
  setSpeed: (speed: string) => void;
  toggle: () => void;
  seek: (seconds: number) => void;
  retry: () => void;
  /** Havola berilgan vaqt — «Tinglash audit jurnaliga yozildi · 14:37». */
  auditAt: number | null;
}

/**
 * Xato `POST /calls/{id}/recording-link` ning o'zidanmi: shunda havola berilmagan va audit yozilmagan. Fayl
 * (`/call-recordings/<token>`), bo'sh javob yoki havola javobini o'qishdagi xato — havola berilgan, audit yozilgan.
 */
export function failedBeforeLink(error: unknown): boolean {
  return isAxiosError(error) && String(error.config?.url ?? '').endsWith('/recording-link');
}

export const PlaybackContext = createContext<Playback | null>(null);

/** Tanlangan tayyor yozuv ijrosi (PlaybackScope ichida); boshqa holatlarda (jonli, yozuv yo'q, o'chirilgan) — null. */
export function usePlayback(): Playback | null {
  return useContext(PlaybackContext);
}
