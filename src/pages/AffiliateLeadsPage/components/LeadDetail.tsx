import { Check, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { buildLeadSteps, detailBanner, type LeadStep } from '../../../features/affiliateLeads/lib/leadSteps';
import { dayLabel, clockOf, moneyView, sourceOf } from '../../../features/affiliateLeads/lib/leadView';
import type { SellerLeadDetail } from '../../../features/affiliateLeads/model/sellerLeadsTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import { LeadBadge, OrderBadge } from './LeadCells';
import { som } from './leadFormat';
import styles from './LeadDetail.module.css';

type Translate = ReturnType<typeof useTranslation>['t'];

/** Postback hodisalari (FE-28 «Yuborilganlar jurnali» nomlari bilan). */
const PB_EVENTS = ['lead', 'confirmed', 'delivered', 'rejected', 'test'];

/** «13.01.2027, 19:26» yoki «bugun, 14:32». */
function fullMoment(t: Translate, iso: string | null, today: string): string | null {
  if (!iso) return null;
  const day = dayLabel(iso, today);
  return day.today ? t('sl.note.today', { time: clockOf(iso) }) : `${day.date}, ${clockOf(iso)}`;
}

/** Postback qatori: «Postback «Lid keldi» — 200» yoki xato «5 / 5 · 500 · Xato». */
function postbackText(t: Translate, postback: LeadStep['postback']): string | null {
  if (!postback) return null;
  const code = postback.event.toLowerCase();
  const event = PB_EVENTS.includes(code) ? t(`pb.event.${code}` as TranslationKey) : postback.event;
  if (postback.ok) return t('sl.step.postbackOk', { event, code: postback.httpStatus ?? '' });
  return t('sl.step.postbackFail', { event, attempt: postback.attempt ?? '—', max: postback.maxAttempts ?? '—', code: postback.httpStatus ?? '—' });
}

function StepNote({ step, detail, today }: { step: LeadStep; detail: SellerLeadDetail; today: string }) {
  const { t } = useTranslation();
  const { lead } = detail;
  const fee = lead.commission !== null ? som(t, Math.abs(lead.commission)) : null;
  let at: string | null = null;
  if (step.key === 'created') {
    at = [fullMoment(t, step.at, today), lead.streamCode || null, lead.subs[0] ? `sub1 ${lead.subs[0]}` : null].filter(Boolean).join(' · ');
  } else if (step.key === 'calling' && step.state === 'current') {
    at = step.at ? t('sl.step.since', { time: clockOf(step.at) }) : null;
  } else if (step.key === 'callback') {
    const parts = [lead.nextCallAt ? t('sl.note.nextCall', { time: clockOf(lead.nextCallAt) }) : null, lead.attempts ? t('sl.note.attempts', { count: lead.attempts }) : null];
    at = parts.filter(Boolean).join(' · ') || null;
  } else if (step.state === 'current' && step.key !== 'fee' && step.key !== 'returnAsked' && step.key !== 'queue') {
    at = fullMoment(t, step.at, today) ?? t('sl.step.now');
  } else if (step.state !== 'todo') {
    at = fullMoment(t, step.at, today);
  }
  const hint = [postbackText(t, step.postback), stepHint(t, step, fee)].filter(Boolean).join('. ');
  return (
    <>
      {at ? <span className={styles.stepAt}>{at}</span> : null}
      {hint ? <span className={styles.stepHint}>{hint}</span> : null}
    </>
  );
}

/** Bosqich izohi (holatlar §3): faqat ma'nosi bor bosqichlarda. */
function stepHint(t: Translate, step: LeadStep, fee: string | null): string | null {
  const key = `sl.step.${step.key}.hint` as TranslationKey;
  switch (step.key) {
    case 'calling':
    case 'confirmed':
    case 'transit':
    case 'merged':
    case 'invalid':
    case 'noContact':
    case 'rejected':
    case 'refused':
    case 'cancelled':
    case 'returnAsked':
      return t(key);
    case 'picking':
      return step.state === 'current' ? t(key) : null;
    case 'deliver':
      return fee ? t('sl.step.deliver.hintFee', { fee }) : t(key);
    case 'fee':
      return t(key);
    case 'reversed':
      return fee ? t('sl.step.reversed.hintFee', { fee }) : t(key);
    default:
      return null;
  }
}

function StepTitle({ step, detail }: { step: LeadStep; detail: SellerLeadDetail }) {
  const { t } = useTranslation();
  const { lead } = detail;
  if (step.key === 'fee') {
    const view = moneyView(lead);
    if (view.amount !== null && (lead.commissionState === 'HOLD' || lead.commissionState === 'AVAILABLE')) {
      return <>{t('sl.step.fee.done', { fee: `+${som(t, view.amount)}`, state: t(`sl.money.${lead.commissionState}`).toLowerCase() })}</>;
    }
  }
  return <>{t(`sl.step.${step.key}` as TranslationKey)}</>;
}

function Timeline({ detail, today }: { detail: SellerLeadDetail; today: string }) {
  const { t } = useTranslation();
  const steps = buildLeadSteps(detail);
  return (
    <ol className={styles.steps} aria-label={t('sl.detail.path')}>
      {steps.map((step, index) => (
        <li key={`${step.key}-${index}`} className={styles.step} data-state={step.state} aria-current={step.state === 'current' ? 'step' : undefined}>
          <span className={styles.dot} aria-hidden>
            {step.state === 'done' ? <Check /> : step.state === 'fail' ? <X /> : null}
          </span>
          <span className={styles.stepBody}>
            <strong><StepTitle step={step} detail={detail} /></strong>
            <StepNote step={step} detail={detail} today={today} />
          </span>
        </li>
      ))}
    </ol>
  );
}

function Banner({ detail }: { detail: SellerLeadDetail }) {
  const { t } = useTranslation();
  const kind = detailBanner(detail);
  if (!kind) return null;
  const amount = detail.lead.commission !== null ? Math.abs(detail.lead.commission) : null;
  const fee = amount !== null ? som(t, amount) : t('sl.detail.feeUnknown');
  const tone = kind === 'waiting' ? 'info' : kind === 'delivered' || kind === 'hold' || kind === 'available' ? 'success' : kind === 'returnAsked' ? 'warning' : 'danger';
  return (
    <div className={styles.banner} data-tone={tone} role="note">
      <strong>{t(`sl.banner.${kind}`, { fee, amount: amount !== null ? `+${som(t, amount)}` : fee })}</strong>
      <span>{t(`sl.banner.${kind}.text`, { fee })}</span>
    </div>
  );
}

function Facts({ detail, landingOnly }: { detail: SellerLeadDetail; landingOnly: boolean | undefined }) {
  const { t } = useTranslation();
  const { lead } = detail;
  const view = moneyView(lead);
  const source = sourceOf(lead, landingOnly);
  const rows: { key: string; label: string; value: ReactNode; tone?: 'danger' }[] = [
    { key: 'customer', label: t('sl.detail.customer'), value: lead.underReview ? t('sl.customer.hidden') : lead.phoneLast4 || '—' },
    { key: 'page', label: t('sl.detail.page'), value: <span className={styles.chip}>{lead.streamCode || '—'}</span> },
    // Manba backend qatorida yo'q: lid API kaliti bo'lmagan sotuvchida — sahifadan, aks holda «—».
    { key: 'source', label: t('sl.detail.source'), value: source ? t(`sl.source.${source}`) : '—' },
    { key: 'subs', label: t('sl.detail.subs'), value: `${lead.subs[0] ?? '—'} · ${lead.subs.slice(1).filter(Boolean).join(', ') || '—'}` },
  ];
  if (detail.salePrice !== null) {
    const delivery = detail.deliveryFee ?? 0;
    rows.push({
      key: 'pays',
      label: t('sl.detail.pays'),
      value: delivery ? t('sl.detail.paysValue', { price: formatMoney(detail.salePrice), delivery: formatMoney(delivery), total: formatMoney(detail.salePrice + delivery) }) : som(t, detail.salePrice),
    });
  }
  if (lead.status === 'MERGED' || lead.status === 'INVALID') rows.push({ key: 'stats', label: t('sl.detail.stats'), value: t('sl.detail.statsInvalid') });
  if (view.label === 'NONE' || lead.status === 'REJECTED' || lead.status === 'NO_CONTACT') {
    rows.push({ key: 'fee', label: t('sl.detail.fee'), value: t('sl.detail.feeNone') });
  } else if (view.amount !== null) {
    rows.push({ key: 'fee', label: t('sl.detail.yourFee'), value: `${view.sign}${som(t, view.amount)}`, tone: view.label === 'REVERSED' ? 'danger' : undefined });
  }
  if (lead.commissionState === 'HOLD' || lead.commissionState === 'AVAILABLE') rows.push({ key: 'balance', label: t('sl.detail.inBalance'), value: t(`sl.money.${lead.commissionState}`) });
  if (lead.commissionState === 'REVERSED' && detail.balance !== null) {
    rows.push({ key: 'balance', label: t('sl.detail.balance'), value: `${detail.balance < 0 ? '−' : ''}${som(t, Math.abs(detail.balance))}`, tone: detail.balance < 0 ? 'danger' : undefined });
  }
  const lastFail = [...detail.events].reverse().find((event) => event.postback && !event.postback.ok)?.postback ?? null;
  if (lastFail) rows.push({ key: 'postback', label: t('sl.detail.postback'), value: postbackText(t, lastFail) });
  return (
    <section className={styles.facts} aria-labelledby="lead-facts-h">
      <h4 id="lead-facts-h" className={styles.label}>{t('sl.detail.facts')}</h4>
      <dl>
        {rows.map((row) => (
          <div key={row.key} data-tone={row.tone}>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Sarlavha: «L-1214 [Tasdiqlandi] [Buyurtma: Tasdiqlandi]», ostida «Simsiz quloqchinlar · keldi 13.01.2027, 19:26». */
export function LeadDetailHead({ detail, today }: { detail: SellerLeadDetail; today: string }) {
  const { t } = useTranslation();
  const { lead } = detail;
  const came = fullMoment(t, lead.createdAt, today);
  return (
    <>
      <div className={styles.badges}>
        <LeadBadge lead={lead} />
        {lead.orderStatus ? <OrderBadge status={lead.orderStatus} prefix /> : null}
      </div>
      <p className={styles.meta}>{[detail.productName, t('sl.detail.came', { when: came ?? '' })].filter(Boolean).join(' · ')}</p>
    </>
  );
}

/** Lid tafsiloti mazmuni: xulosa, «Lid yo'li», «Ma'lumot». Panelda va telefon sahifasida bir xil. */
export function LeadDetailBody({ detail, today, layout, landingOnly }: { detail: SellerLeadDetail; today: string; layout: 'panel' | 'page'; landingOnly: boolean | undefined }) {
  const { t } = useTranslation();
  return (
    <div className={styles.body} data-layout={layout}>
      <Banner detail={detail} />
      <section className={styles.path} aria-labelledby="lead-path-h">
        <h4 id="lead-path-h" className={styles.label}>{t('sl.detail.path')}</h4>
        <Timeline detail={detail} today={today} />
      </section>
      <Facts detail={detail} landingOnly={landingOnly} />
    </div>
  );
}

