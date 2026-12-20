import { Ban, CircleCheck, CirclePause, ImageOff, Lock, LockOpen, ShieldAlert, ShieldCheck, type LucideIcon } from 'lucide-react';
import type { FraudRule } from '../../../features/adminFraud/model/fraudTypes';
import { ACTION_META } from '../../../features/adminFraud/lib/fraudLabels';
import {
  type BannerState,
  isFinalWarning,
  maskPhones,
  previousWarning,
  qualityEvidence,
  type RowQuality,
} from '../../../features/sellerQuality/lib/sellerQualityLogic';
import type {
  QualityThresholds,
  SellerMeasure,
  SellerMeasureAction,
  SellerMeasureStatus,
  SellerStage,
} from '../../../features/sellerQuality/model/sellerQualityTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { tashkentClock, tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import type { BadgeTone } from '../../../shared/ui/Badge/Badge';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';

/** Matnlar (sotuvchi-sifat-choralar №87 va holatlar): chora va qoida nomlari — FE-21 bilan bir xil (`fr.*`). */
export type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

export type Tone = 'warning' | 'danger' | 'success' | 'neutral';

const lowerFirst = (text: string) => text.charAt(0).toLocaleLowerCase('uz') + text.slice(1);

export const actionLabel = (t: Translate, action: SellerMeasureAction) =>
  action === 'REMOVE_CREATIVE' ? t('sq.action.REMOVE_CREATIVE') : t(`fr.action.${action}`);

export const ruleLabel = (t: Translate, rule: FraudRule | null) => (rule ? t(`fr.rule.${rule}`) : null);

/** Chora belgisi: FE-21 «Choralar tarixi» ranglari; kreativ — qizil, rasm belgisi. */
export function actionBadge(action: SellerMeasureAction): { tone: BadgeTone; icon: LucideIcon } {
  return action === 'REMOVE_CREATIVE' ? { tone: 'danger', icon: ImageOff } : ACTION_META[action];
}

/** Holat belgisi: «Amalda» (ogohlantirish va haq — sariq, to'xtatish va blok — qizil) · «Bajarildi» · «Tugadi». */
export function statusBadge(status: SellerMeasureStatus, action: SellerMeasureAction): { tone: BadgeTone; icon: 'clock' | 'x' | 'minus' | 'check' } {
  if (status === 'ACTIVE') return action === 'WARN' || action === 'HOLD_FEE' ? { tone: 'warning', icon: 'clock' } : { tone: 'danger', icon: 'x' };
  if (status === 'ENDED' && action === 'RELEASE_FEE') return { tone: 'success', icon: 'check' };
  return { tone: 'neutral', icon: 'minus' };
}

/** «m5t8kd» · «b6n3xs · L-1242» · «hisob» · kreativ nomi. */
export function measureTarget(t: Translate, measure: SellerMeasure): string {
  if (measure.leadId) return [measure.streamCode, `L-${measure.leadId}`].filter(Boolean).join(' · ');
  if (measure.action === 'REMOVE_CREATIVE' && measure.creativeName) return measure.creativeName;
  return measure.streamCode ?? t('sq.target.account');
}

/** Oyna sarlavhasidagi obyekt: sahifa kodi, lid yoki «hisob». */
export function dialogTarget(t: Translate, measure: SellerMeasure): string {
  return measure.streamCode ?? (measure.leadId ? `L-${measure.leadId}` : measure.creativeName ?? t('sq.target.account'));
}

/** Muddat: faqat ushlab turilgan haq — «admin qaroriga qadar · 30 kungacha»; boshqa choralarda muddat yo'q («—»). */
export function termText(t: Translate, measure: SellerMeasure, maxDays: number): string {
  // Dizayn (holatlar 5): tugagan ushlovda ham chora muddati ko'rsatiladi.
  return measure.action === 'HOLD_FEE' ? t('sq.term.hold', { days: maxDays }) : '—';
}

/** Sabab — admin qarori matni o'zgarishsiz, faqat telefon raqamlari niqoblanadi (mezon 3). */
export const reasonText = (measure: SellerMeasure) => maskPhones(measure.reason);

/** Banner va oyna ikonkasi. */
export function measureLook(action: SellerMeasureAction): { tone: Tone; icon: LucideIcon } {
  switch (action) {
    case 'WARN':
      return { tone: 'warning', icon: ShieldAlert };
    case 'HOLD_FEE':
      return { tone: 'warning', icon: Lock };
    case 'RELEASE_FEE':
      return { tone: 'success', icon: LockOpen };
    case 'STOP_STREAM':
      return { tone: 'danger', icon: CirclePause };
    case 'BLOCK_AFFILIATE':
      return { tone: 'danger', icon: Ban };
    default:
      return { tone: 'danger', icon: ImageOff };
  }
}

export interface BannerView {
  tone: Tone;
  icon: LucideIcon;
  title: string;
  /** Telefonda qisqa sarlavha (dizayn: «m5t8kd: sifat past — ogohlantirish»). */
  titleShort: string;
  text: string;
  /** Telefonda qisqa matn (oxirgi gapsiz). */
  textShort: string;
  measure: SellerMeasure | null;
  finalWarning: boolean;
}

interface BannerContext {
  items: readonly SellerMeasure[];
  thresholds: QualityThresholds;
  /** Shu sahifa bugungi tekshiruvda ham chegaradan past. */
  stillBelow: (streamId: string | null) => boolean;
  /** Bloklashda bekor qilingan haq summasi (yozilgan bo'lsa). */
  cancelledAmount: number | null;
}

const money = (t: Translate, amount: number) => `${formatMoney(amount)} ${t('sq.fee.currency')}`;
const sentence = (...parts: (string | null | false)[]) => parts.filter(Boolean).join(' ');
const withPeriod = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`);

/** Ogohlantirish yoki to'xtatish sababi — QUALITY dalilidan (yaroqli yoki tasdiq past). */
function qualityWarnText(t: Translate, measure: SellerMeasure, thresholds: QualityThresholds): string | null {
  const evidence = qualityEvidence(measure.evidence);
  if (measure.rule !== 'QUALITY' || !evidence) return null;
  const date = tashkentDay(measure.createdAt);
  const validLow = evidence.validRate !== null && evidence.validRate < thresholds.validPercent;
  if (validLow || evidence.confirmRate === null) {
    if (evidence.validRate === null) return null;
    return t('sq.banner.warnValid', { date, rate: evidence.validRate, leads: evidence.leads, limit: thresholds.validPercent, min: thresholds.minLeads });
  }
  return t('sq.banner.warnConfirm', { date, rate: evidence.confirmRate, leads: evidence.leads, limit: thresholds.confirmPercent, min: thresholds.minLeads });
}

export function bannerView(t: Translate, state: BannerState, context: BannerContext): BannerView {
  if (state.kind === 'none' || state.kind === 'clear') {
    const key = state.kind === 'none' ? 'none' : 'clear';
    const text = t(`sq.banner.${key}.text`);
    // Telefonda (sotuvchi-sifat-choralar.holatlar «Chora yo'q — Jasur T.») — qisqa matn.
    const textShort = key === 'none' ? t('sq.banner.none.short') : text;
    return { tone: 'success', icon: ShieldCheck, title: t(`sq.banner.${key}.title`), titleShort: t(`sq.banner.${key}.title`), text, textShort, measure: null, finalWarning: false };
  }
  const { measure } = state;
  if (state.kind === 'released') {
    const title = t('sq.banner.released.title', { lead: measure.leadId ?? '—' });
    return { tone: 'success', icon: CircleCheck, title, titleShort: title, text: t('sq.banner.released.text'), textShort: t('sq.banner.released.text'), measure: null, finalWarning: false };
  }
  const { tone, icon } = measureLook(measure.action);
  const { thresholds } = context;
  const rule = ruleLabel(t, measure.rule);
  const ruleLower = rule ? lowerFirst(rule) : actionLabel(t, measure.action).toLocaleLowerCase('uz');
  const date = tashkentDay(measure.createdAt);
  const reasonLine = t('sq.banner.reasonLine', { date, reason: reasonText(measure) });
  const base = { tone, icon, measure, finalWarning: false };

  switch (measure.action) {
    case 'WARN': {
      const quality = qualityWarnText(t, measure, thresholds);
      const code = measure.streamCode;
      if (quality && code) {
        const short = sentence(quality, t('sq.banner.warnNext'));
        return {
          ...base,
          title: t('sq.banner.warnQuality.title', { code }),
          titleShort: t('sq.banner.warnQuality.short', { code }),
          text: sentence(short, context.stillBelow(measure.streamId) && t('sq.banner.stillBelow')),
          textShort: short,
        };
      }
      const title = code ? t('sq.banner.warn.title', { code, rule: ruleLower }) : t('sq.banner.warnAccount.title', { rule: ruleLower });
      const text = sentence(withPeriod(reasonLine), t('sq.banner.warnNextOther'));
      return { ...base, title, titleShort: code ? t('sq.banner.warn.short', { code }) : title, text, textShort: text };
    }
    case 'STOP_STREAM': {
      const code = measure.streamCode ?? '—';
      const evidence = qualityEvidence(measure.evidence);
      const warned = previousWarning(context.items, measure);
      const facts = measure.rule === 'QUALITY' && evidence && evidence.validRate !== null && evidence.confirmRate !== null
        ? t('sq.banner.stopQuality', { leads: evidence.leads, valid: evidence.validRate, confirm: evidence.confirmRate, validLimit: thresholds.validPercent, confirmLimit: thresholds.confirmPercent, min: thresholds.minLeads })
        : withPeriod(reasonLine);
      const text = sentence(facts, warned && t('sq.banner.stopWarned', { date: tashkentDay(warned.createdAt) }), t('sq.banner.stopLeads'));
      return { ...base, title: t('sq.banner.stop.title', { code, rule: ruleLower }), titleShort: t('sq.banner.stop.short', { code, rule: ruleLower }), text, textShort: text };
    }
    case 'HOLD_FEE': {
      const title = t('sq.banner.hold.title', { lead: measure.leadId ?? '—' });
      const final = isFinalWarning(measure);
      // Dizayn (holatlar «Oxirgi ogohlantirish»): bannerda faqat «Qarorni admin qiladi.», sabab — choralar ro'yxatida.
      const text = final ? t('sq.banner.holdDecide')
        : measure.rule === 'SELF_ORDER'
          ? t('sq.banner.holdSelf', { days: thresholds.feeHoldMaxDays })
          : sentence(withPeriod(reasonLine), t('sq.banner.holdTerm', { days: thresholds.feeHoldMaxDays }), t('sq.banner.holdDecide'));
      return { ...base, title, titleShort: title, text, textShort: text, finalWarning: final };
    }
    case 'BLOCK_AFFILIATE': {
      const money_ = context.cancelledAmount !== null && context.cancelledAmount > 0
        ? t('sq.banner.blockMoney', { amount: money(t, context.cancelledAmount) })
        : t('sq.banner.blockMoneyNone');
      const text = sentence(t('sq.banner.blockLine', { date: tashkentDateTime(measure.createdAt), rule: ruleLower }), money_);
      return { ...base, title: t('sq.banner.block.title'), titleShort: t('sq.banner.block.title'), text, textShort: text };
    }
    default: {
      const title = t('sq.banner.creative.title', { rule: ruleLower });
      const text = withPeriod(reasonLine);
      return { ...base, title, titleShort: title, text, textShort: text };
    }
  }
}

/** «Hozir: 1-qadam — ogohlantirish»; telefonda «1-qadam». */
export function nowText(t: Translate, stage: SellerStage, measure: SellerMeasure | null, short: boolean): string {
  if (stage === 0) return t('sq.now.0');
  if (short) return t('sq.now.step', { step: stage });
  if (stage === 3) return t('sq.now.3');
  if (stage === 2) return t('sq.now.2');
  if (measure?.action === 'STOP_STREAM') return t('sq.now.stop');
  if (measure?.action === 'REMOVE_CREATIVE') return t('sq.now.creative');
  return t('sq.now.warn');
}

/** Oyna «Dalil:» — QUALITY dalilidan sonlar; boshqasida — sabab matni. */
export function evidenceText(t: Translate, measure: SellerMeasure, thresholds: QualityThresholds): string {
  const evidence = qualityEvidence(measure.evidence);
  if (measure.rule === 'QUALITY' && evidence) {
    const validLow = evidence.validRate !== null && evidence.validRate < thresholds.validPercent;
    if ((validLow || evidence.confirmRate === null) && evidence.valid !== null && evidence.validRate !== null) {
      return t('sq.dlg.evidenceValid', { leads: evidence.leads, valid: evidence.valid, rate: evidence.validRate, limit: thresholds.validPercent, min: thresholds.minLeads });
    }
    if (!validLow && evidence.confirmed !== null && evidence.confirmRate !== null) {
      return t('sq.dlg.evidenceConfirm', { leads: evidence.leads, confirmed: evidence.confirmed, rate: evidence.confirmRate, limit: thresholds.confirmPercent, min: thresholds.minLeads });
    }
  }
  return withPeriod(reasonText(measure));
}

/** Oyna «Nima qilish kerak». */
export function todoText(t: Translate, measure: SellerMeasure, thresholds: QualityThresholds, short: boolean): string {
  switch (measure.action) {
    case 'WARN':
      if (measure.rule === 'QUALITY') return t(short ? 'sq.dlg.todoShort.warnQuality' : 'sq.dlg.todo.warnQuality');
      return t('sq.dlg.todo.warn');
    case 'STOP_STREAM':
      return t('sq.dlg.todo.stop');
    case 'HOLD_FEE':
      return t('sq.dlg.todo.hold', { days: thresholds.feeHoldMaxDays });
    case 'RELEASE_FEE':
      return t('sq.dlg.todo.release');
    case 'BLOCK_AFFILIATE':
      return t('sq.dlg.todo.block');
    default:
      return t('sq.dlg.todo.creative');
  }
}

// ── Sahifa sifati jadvali ──

/** «Chegaradan past» · «To‘xtatilgan» · «50 lidga yetmagan» · «Lid yo‘q» · «Chegaradan yuqori». */
export function rowBadge(t: Translate, quality: RowQuality, thresholds: QualityThresholds): { tone: BadgeTone; icon: LucideIcon | 'x' | 'minus'; text: string } {
  switch (quality.state) {
    case 'below':
      return { tone: 'danger', icon: 'x', text: t('sq.state.below') };
    case 'stopped':
      return { tone: 'danger', icon: CirclePause, text: t('sq.state.stopped') };
    case 'notRated':
      return { tone: 'neutral', icon: 'minus', text: t('sq.state.notRated', { min: thresholds.minLeads }) };
    case 'noLeads':
      return { tone: 'neutral', icon: 'minus', text: t('sq.state.noLeads') };
    default:
      return { tone: 'success', icon: CircleCheck, text: t('sq.state.ok') };
  }
}

/** Lidlar ustuni ostidagi yozuv: «11.01, 16:05 dan» (qarordan keyin) · «bugun ochildi» · «7 kun». */
export function leadsSince(t: Translate, row: { since: 'WINDOW' | 'DECISION'; from: string; createdAt: string; leads: number }, windowDays: number, today: string, todayOf: (iso: string) => string): string {
  if (row.since === 'DECISION') {
    const day = tashkentDay(row.from).slice(0, 5);
    return t('sq.leads.since', { time: `${day}, ${tashkentClock(Date.parse(row.from))}` });
  }
  if (row.leads === 0 && todayOf(row.createdAt) === today) return t('sq.leads.today');
  return t('sq.leads.window', { days: windowDays });
}

