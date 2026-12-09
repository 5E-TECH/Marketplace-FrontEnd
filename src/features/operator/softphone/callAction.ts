import type { LeadCallModel } from '../model/useLeadCall';
import type { SoftphoneModel } from './softphoneContext';

/** F3 nima qiladi: joriy holatga qarab. Sahifa (OperatorHomePage) va tugmalar bir xil qoidani ishlatadi. */
export function callAction(model: LeadCallModel, softphone: SoftphoneModel): 'hangup' | 'reconnect' | 'start' | null {
  const live = model.phase === 'connecting' || model.phase === 'ringing' || model.phase === 'talk' || model.phase === 'deskRinging';
  if (live) return model.starting ? null : 'hangup';
  const browser = softphone.device === 'BROWSER';
  if (browser && softphone.link === 'failed') return 'reconnect';
  if (browser && (softphone.micBlocked || softphone.link === 'reconnecting' || softphone.link === 'connecting')) return null;
  return 'start';
}
