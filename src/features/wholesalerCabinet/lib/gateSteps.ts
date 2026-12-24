import type { TranslationKey } from '../../../shared/i18n/translations';

export interface GateStep {
  title: TranslationKey;
  hint: TranslationKey;
  /** O'tilgan qadam izohi: «tasdiqlandi», «to‘ldirildi», «imzolandi». */
  done: TranslationKey;
}

export const REGISTER_STEPS: readonly GateStep[] = [
  { title: 'wc.reg.step1', hint: 'wc.reg.step1Hint', done: 'wc.reg.stepConfirmed' },
  { title: 'wc.reg.step2', hint: 'wc.reg.step2Hint', done: 'wc.reg.stepFilled' },
  { title: 'wc.reg.step3', hint: 'wc.reg.step3Hint', done: 'wc.reg.stepAccepted' },
  { title: 'wc.reg.step4', hint: 'wc.reg.step4Hint', done: 'wc.reg.step4Hint' },
];

export const SIGN_STEPS: readonly GateStep[] = [
  { title: 'wc.sign.step1', hint: 'wc.reg.stepConfirmed', done: 'wc.reg.stepConfirmed' },
  { title: 'wc.sign.step2', hint: 'wc.sign.step2Hint', done: 'wc.sign.stepSigned' },
  { title: 'wc.sign.step3', hint: 'wc.sign.step3Hint', done: 'wc.sign.stepOpened' },
];

/** SMS o'chiq rejim (FE-107): hisobni admin ochgan, optovik parol bilan kirgan — birinchi qadam «Kirish · parol bilan». */
export const PASSWORD_SIGN_STEPS: readonly GateStep[] = [
  { title: 'pwl.signStep1', hint: 'pwl.signStep1Done', done: 'pwl.signStep1Done' },
  { title: 'wc.sign.step2', hint: 'wc.sign.step2Hint', done: 'wc.sign.stepSigned' },
  { title: 'wc.sign.step3', hint: 'wc.sign.step3Hint', done: 'wc.sign.stepOpened' },
];
