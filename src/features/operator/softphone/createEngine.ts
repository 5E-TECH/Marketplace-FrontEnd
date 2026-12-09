import type { SoftphoneConfig } from '../model/operatorTypes';
import type { SoftphoneEngine } from './engine';
import { MockSoftphoneEngine } from './mockEngine';

/**
 * Softfon dvigateli manzil bo'yicha: `mock://` — namuna (dev va e2e). Haqiqiy SIP over WSS dvigateli provayder (EQ-02)
 * tanlangach shu yerga qo'shiladi (SIP kutubxonasi — docs/api-taklif/fe-10-operator-softfon.md §4); ungacha `null` —
 * softfon berilmagan deb hisoblanadi, qo'ng'iroq stol telefoniga keladi.
 */
export function createSoftphoneEngine(config: SoftphoneConfig): Promise<SoftphoneEngine | null> {
  return Promise.resolve(config.wssUrl.startsWith('mock:') ? new MockSoftphoneEngine() : null);
}

/** Shu manzil uchun dvigatel bormi (sozlama oynasida «Brauzer softfoni» tanlovi). */
export const engineSupports = (config: SoftphoneConfig | undefined) => Boolean(config?.wssUrl.startsWith('mock:'));
