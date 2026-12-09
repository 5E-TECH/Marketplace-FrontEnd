import type { SoftphoneConfig } from '../model/operatorTypes';

/**
 * Brauzer softfoni aloqasi (SIP over WSS, EQ-02): `connecting` — ro'yxatdan o'tmoqda, `connected` — qo'ng'iroq qabul
 * qila oladi, `reconnecting` — aloqa uzildi, o'zi qayta ulanmoqda (16-kadr), `failed` — tiklanmadi (17-kadr),
 * `off` — softfon ishlatilmaydi (stol telefoni yoki telefoniya o'chiq).
 */
export type SoftphoneLink = 'off' | 'connecting' | 'connected' | 'reconnecting' | 'failed';

export interface SoftphoneAudio {
  micId: string | null;
  speakerId: string | null;
  /** 0–1 */
  volume: number;
}

export interface SoftphoneEngineEvents {
  /** Aloqa holati; `at` — o'zgargan vaqt («Uzildi 00:08» shu vaqtdan sanaladi). */
  link: (link: SoftphoneLink, at: number) => void;
  /** Suhbat (media) ulandi yoki tugadi — server bosqichidan oldin ham bo'lishi mumkin. */
  media: (active: boolean) => void;
}

/**
 * Softfon dvigateli. Server qo'ng'irog'i (BE-15) operatorning ichki raqamiga keladi — dvigatel uni o'zi qabul qiladi
 * (`expectCall` dan keyin 30 soniya ichida kelgan chaqiruv), mikrofonni ulaydi va mijoz ovozini karnayga beradi.
 */
export interface SoftphoneEngine {
  start(config: SoftphoneConfig, audio: SoftphoneAudio): void;
  stop(): void;
  /** «Qayta ulanish» (F3, 17-kadr). */
  reconnect(): void;
  /** «Qo'ng'iroq qilish» bosildi — keyingi kiruvchi chaqiruv shu so'rovniki, avtomatik javob beriladi. */
  expectCall(): void;
  /** Softfon tomonidan suhbatni uzish (server «Tugatish» bilan birga). */
  hangup(): void;
  setMuted(muted: boolean): void;
  setAudio(audio: SoftphoneAudio): void;
  on<K extends keyof SoftphoneEngineEvents>(event: K, listener: SoftphoneEngineEvents[K]): () => void;
}

/** Kichik hodisa tarqatuvchi — dvigatellar uchun umumiy. */
export class EngineEvents {
  private readonly listeners: { [K in keyof SoftphoneEngineEvents]: Set<SoftphoneEngineEvents[K]> } = { link: new Set(), media: new Set() };

  on<K extends keyof SoftphoneEngineEvents>(event: K, listener: SoftphoneEngineEvents[K]): () => void {
    this.listeners[event].add(listener);
    return () => {
      this.listeners[event].delete(listener);
    };
  }

  emit<K extends keyof SoftphoneEngineEvents>(event: K, ...args: Parameters<SoftphoneEngineEvents[K]>): void {
    this.listeners[event].forEach((listener) => (listener as (...values: Parameters<SoftphoneEngineEvents[K]>) => void)(...args));
  }
}
