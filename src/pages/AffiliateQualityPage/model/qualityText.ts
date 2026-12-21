import { Ban, CircleCheck, CirclePause, Lock, LockOpen, ShieldAlert, ShieldCheck, type LucideIcon } from 'lucide-react';
import { ACTION_META } from '../../../features/adminFraud/lib/fraudLabels';
import {
  type BannerState,
  isFinalWarning,
  maskPhones,
  type MeasureView,
  previousWarning,
  type RowQuality,
} from '../../../features/sellerQuality/lib/sellerQualityLogic';
import type {
  QualityRules,
  QualityThresholds,
  SellerMeasure,
  SellerMeasureAction,
  SellerMeasureStatus,
  SellerStage,
  SellerStreamQuality,
} from '../../../features/sellerQuality/model/sellerQualityTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { tashkentClock, tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import type { BadgeTone } from '../../../shared/ui/Badge/Badge';

/** Matnlar (sotuvchi-sifat-choralar №87 va holatlar): chora nomlari — FE-21 bilan bir xil (`fr.action.*`). */
export type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

export type Tone = 'warning' | 'danger' | 'success' | 'neutral';

export const actionLabel = (t: Translate, action: SellerMeasureAction) => t(`fr.action.${action}`);

/** Chora belgisi: FE-21 «Choralar tarixi» ranglari. */
export function actionBadge(action: SellerMeasureAction): { tone: BadgeTone; icon: LucideIcon } {
  return ACTION_META[action];
}

/**
 * Holat belgisi: «Amalda» (ogohlantirish va haq — sariq, to'xtatish va blok — qizil) · «Bajarildi» · «Tugadi»
 * (qo'yib yuborish va qayta ochish — yashil).
 */
export function statusBadge(status: SellerMeasureStatus, action: SellerMeasureAction): { tone: BadgeTone; icon: 'clock' | 'x' | 'minus' | 'check' } {
  if (status === 'ACTIVE') return action === 'WARN' || action === 'HOLD_FEE' ? { tone: 'warning', icon: 'clock' } : { tone: 'danger', icon: 'x' };
  if (status === 'ENDED' && (action === 'RELEASE_FEE' || action === 'RESUME_STREAM')) return { tone: 'success', icon: 'check' };
  return { tone: 'neutral', icon: 'minus' };
}

/** «m5t8kd» · «b6n3xs · L-1242» · «hisob». */
export function measureTarget(t: Translate, measure: SellerMeasure): string {
  if (measure.leadId) return [measure.streamCode, `L-${measure.leadId}`].filter(Boolean).join(' · ');
  return measure.streamCode ?? t('sq.target.account');
}

/** Oyna sarlavhasidagi obyekt: sahifa kodi, lid yoki «hisob». */
export function dialogTarget(t: Translate, measure: SellerMeasure): string {
  return measure.streamCode ?? (measure.leadId ? `L-${measure.leadId}` : t('sq.target.account'));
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
    case 'RESUME_STREAM':
      return { tone: 'success', icon: CircleCheck };
    case 'STOP_STREAM':
      return { tone: 'danger', icon: CirclePause };
    default:
      return { tone: 'danger', icon: Ban };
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
  measure: MeasureView | null;
  finalWarning: boolean;
}

interface BannerContext {
  items: readonly MeasureView[];
  thresholds: QualityThresholds;
  /** Sahifaning hozirgi sifati (server `streams`); sahifa yo'q — `null`. */
  streamOf: (streamId: string | null) => SellerStreamQuality | null;
}

const sentence = (...parts: (string | null | false)[]) => parts.filter(Boolean).join(' ');
const withPeriod = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`);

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
  const date = tashkentDay(measure.createdAt);
  const reasonLine = withPeriod(t('sq.banner.reasonLine', { date, reason: reasonText(measure) }));
  const base = { tone, icon, measure, finalWarning: false };

  switch (measure.action) {
    case 'WARN': {
      const code = measure.streamCode;
      if (!code) {
        const text = sentence(reasonLine, t('sq.banner.warnNextOther'));
        return { ...base, title: t('sq.banner.warnAccount.title'), titleShort: t('sq.banner.warnAccount.title'), text, textShort: text };
      }
      // Sahifa hozir ham chegaradan past (server bahosi LOW) — dizayndagi «sifat past» sarlavhasi va eslatmasi.
      const low = context.streamOf(measure.streamId)?.quality === 'LOW';
      const short = sentence(reasonLine, t(low ? 'sq.banner.warnNext' : 'sq.banner.warnNextOther'));
      return {
        ...base,
        title: t(low ? 'sq.banner.warnQuality.title' : 'sq.banner.warn.title', { code }),
        titleShort: t(low ? 'sq.banner.warnQuality.short' : 'sq.banner.warn.short', { code }),
        text: sentence(short, low && t('sq.banner.stillBelow')),
        textShort: short,
      };
    }
    case 'STOP_STREAM': {
      const code = measure.streamCode ?? '—';
      const warned = previousWarning(context.items, measure);
      const text = sentence(reasonLine, warned && t('sq.banner.stopWarned', { date: tashkentDay(warned.createdAt) }), t('sq.banner.stopLeads'));
      return { ...base, title: t('sq.banner.stop.title', { code }), titleShort: t('sq.banner.stop.short', { code }), text, textShort: text };
    }
    case 'HOLD_FEE': {
      const title = t('sq.banner.hold.title', { lead: measure.leadId ?? '—' });
      const final = isFinalWarning(measure, context.items);
      // Dizayn (holatlar «Oxirgi ogohlantirish»): bannerda faqat «Qarorni admin qiladi.», sabab — choralar ro'yxatida.
      const text = final ? t('sq.banner.holdDecide')
        : sentence(reasonLine, t('sq.banner.holdTerm', { days: thresholds.feeHoldMaxDays }), t('sq.banner.holdDecide'));
      return { ...base, title, titleShort: title, text, textShort: text, finalWarning: final };
    }
    default: {
      // Bloklash: ushlab turilgan haq bo'lgan bo'lsa — bekor qilingan (summasi sotuvchiga berilmaydi).
      const held = context.items.some((item) => item.action === 'HOLD_FEE' && Number(item.id) < Number(measure.id));
      const text = sentence(withPeriod(t('sq.banner.blockLine', { date: tashkentDateTime(measure.createdAt), reason: reasonText(measure) })), t(held ? 'sq.banner.blockMoneyHeld' : 'sq.banner.blockMoneyNone'));
      return { ...base, title: t('sq.banner.block.title'), titleShort: t('sq.banner.block.title'), text, textShort: text };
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
  return t('sq.now.warn');
}

/** Oyna «Dalil:» — admin qarori matni (server dalil sonlarini sotuvchiga bermaydi). */
export const evidenceText = (measure: SellerMeasure) => withPeriod(reasonText(measure));

/** Oyna «Nima qilish kerak»: ogohlantirilgan sahifa hozir ham chegaradan past bo'lsa — trafikni tekshirish. */
export function todoText(t: Translate, measure: SellerMeasure, thresholds: QualityThresholds, short: boolean, stream: SellerStreamQuality | null): string {
  switch (measure.action) {
    case 'WARN':
      if (stream?.quality === 'LOW') return t(short ? 'sq.dlg.todoShort.warnQuality' : 'sq.dlg.todo.warnQuality');
      return t('sq.dlg.todo.warn');
    case 'STOP_STREAM':
      return t('sq.dlg.todo.stop');
    case 'RESUME_STREAM':
      return t('sq.dlg.todo.resume');
    case 'HOLD_FEE':
      return t('sq.dlg.todo.hold', { days: thresholds.feeHoldMaxDays });
    case 'RELEASE_FEE':
      return t('sq.dlg.todo.release');
    default:
      return t('sq.dlg.todo.block');
  }
}

// ── Sahifa sifati jadvali ──

/** «Chegaradan past» · «To‘xtatilgan» · «50 lidga yetmagan» · «Lid yo‘q» · «Chegaradan yuqori». */
export function rowBadge(t: Translate, quality: RowQuality, thresholds: QualityRules): { tone: BadgeTone; icon: LucideIcon | 'x' | 'minus'; text: string } {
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
export function leadsSince(t: Translate, row: { decision: boolean; from: string; createdAt: string | null; leads: number }, windowDays: number, today: string, todayOf: (iso: string) => string): string {
  if (row.decision) {
    const day = tashkentDay(row.from).slice(0, 5);
    return t('sq.leads.since', { time: `${day}, ${tashkentClock(Date.parse(row.from))}` });
  }
  if (row.leads === 0 && row.createdAt && todayOf(row.createdAt) === today) return t('sq.leads.today');
  return t('sq.leads.window', { days: windowDays });
}
