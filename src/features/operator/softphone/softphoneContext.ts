import { createContext, use } from 'react';
import type { CallDevice } from '../lib/callRules';
import type { SoftphoneLink } from './engine';
import type { SoftphonePrefs } from './softphonePrefs';
import type { MicrophoneModel } from './useMicrophone';

/** Qaysi oyna ochiq: «Ovoz sozlamasi» (24–27), mikrofon yo'riqnomasi (28), oldindan tushuntirish (umumiy-qurilma 1). */
export type SoftphoneDialog = 'settings' | 'micGuide' | 'micAsk' | null;

export interface SoftphoneModel {
  /** Telefoniya ulangan (BE-15 `callEnabled`): yo'q bo'lsa qo'ng'iroq tugmasi yo'q, natija qo'lda. */
  enabled: boolean;
  /** Shu kompyuterdagi sozlama. */
  prefs: SoftphonePrefs;
  /** Amaldagi qurilma: brauzer softfoni berilmagan bo'lsa (taklif `GET /operator/softphone` 404) — stol telefoni. */
  device: CallDevice;
  /** Brauzer softfoni berilganmi (EQ-02). */
  softphoneAvailable: boolean;
  mic: MicrophoneModel;
  /** Mikrofon ishlamaydi — brauzer softfonida qo'ng'iroq va «Keyingi lid» yopiq. */
  micBlocked: boolean;
  link: SoftphoneLink;
  /** Aloqa uzilgan vaqt — «Uzildi 00:08». */
  linkChangedAt: number;
  muted: boolean;
  dialog: SoftphoneDialog;
  setPrefs: (prefs: SoftphonePrefs) => void;
  setMuted: (muted: boolean) => void;
  openDialog: (dialog: SoftphoneDialog) => void;
  reconnect: () => void;
  /** «Qo'ng'iroq qilish» bosilganda: softfon keyingi kiruvchi chaqiruvga o'zi javob beradi. */
  expectCall: () => void;
  hangupMedia: () => void;
}

export const SoftphoneContext = createContext<SoftphoneModel | null>(null);

/** Softfon holati — operator panelining hamma sahifasida (yuqori qatordagi «Softfon: ulangan» ham shundan). */
export function useSoftphone(): SoftphoneModel {
  const value = use(SoftphoneContext);
  if (!value) throw new Error('useSoftphone — SoftphoneProvider ichida ishlatiladi');
  return value;
}

/** Provayder bo'lmagan joyda (test sahifalari) — null. */
export const useOptionalSoftphone = () => use(SoftphoneContext);
