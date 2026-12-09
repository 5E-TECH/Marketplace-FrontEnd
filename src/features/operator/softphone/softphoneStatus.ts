import type { SoftphoneModel } from './softphoneContext';

export type SoftphoneStatus = 'connected' | 'connecting' | 'lost' | 'error' | 'off';

/**
 * Yuqori qatordagi «Softfon: …» (operator-softfon, umumiy-qurilma-ruxsatlari 1): faqat brauzer softfonida. Stol
 * telefonida va telefoniya ulanmaganda ko'rinmaydi.
 */
export function softphoneStatus(softphone: SoftphoneModel | null): SoftphoneStatus | null {
  if (!softphone?.enabled || softphone.device !== 'BROWSER') return null;
  if (softphone.micBlocked || softphone.link === 'failed') return 'error';
  if (softphone.link === 'reconnecting') return 'lost';
  if (softphone.link === 'connected') return 'connected';
  if (softphone.link === 'connecting' || softphone.mic.state === 'granted' || softphone.mic.state === 'checking') return 'connecting';
  // Mikrofon ruxsati hali so'ralmagan — softfon ro'yxatdan o'tmagan.
  return 'off';
}
