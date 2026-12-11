import { Ban, Check, ChevronRight, CircleAlert, Lock, ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import {
  approveBlock,
  cardLabel,
  isOverdue,
  money,
  needsTwo,
  paidBlock,
  payDeadline,
  rowState,
  sameDayOthers,
  type ApproveBlock,
} from '../../../features/financeWithdrawals/lib/withdrawalView';
import type { Withdrawal } from '../../../features/financeWithdrawals/model/withdrawalTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import type { WithdrawalDecision } from '../model/useWithdrawalDecision';
import type { WithdrawalEnv } from '../model/useWithdrawalEnv';
import { dayClock, duration, fullDayClock } from '../../../features/financeWithdrawals/lib/withdrawalText';
import { Avatar, StateChip } from './WithdrawalBits';
import styles from '../FinanceWithdrawalsPage.module.css';

type Translate = ReturnType<typeof useTranslation>['t'];

interface DetailProps {
  item: Withdrawal;
  env: WithdrawalEnv;
  decision: WithdrawalDecision;
  layout: 'panel' | 'phone';
  /** Eng yangi so'rovlar — «kuniga 1 ta» tekshiruvi uchun. */
  recent: readonly Withdrawal[];
  /** Sotuvchining «mavjud» balansi (taklif maydoni yoki JShShIR arizasidan); noma'lum — `null`. */
  available: number | null;
}

interface Step {
  key: string;
  state: 'done' | 'current' | 'todo' | 'danger';
  mark?: ReactNode;
  title: string;
  sub?: string;
  muted?: boolean;
  danger?: boolean;
}

function Steps({ steps, label }: { steps: Step[]; label: string }) {
  return (
    <ol className={styles.steps} aria-label={label}>
      {steps.map((step, index) => (
        <li key={step.key} aria-current={step.state === 'current' ? 'step' : undefined}>
          <span className={styles.stepDot} data-state={step.state} aria-hidden>
            {step.state === 'done' ? <Check strokeWidth={3} /> : step.state === 'danger' ? <Ban /> : step.mark}
          </span>
          {index < steps.length - 1 ? <span className={styles.stepLine} data-done={step.state === 'done' || undefined} aria-hidden /> : null}
          <span className={styles.stepText}>
            <strong data-muted={step.muted || undefined} data-danger={step.danger || undefined}>{step.title}</strong>
            {step.sub ? <span data-danger={step.danger || undefined}>{step.sub}</span> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** «To‘landi» bosqichi: 24 soatlik muddat va qolgan vaqt; o'tib ketgan bo'lsa — qizil. */
function payStep(item: Withdrawal, env: WithdrawalEnv, t: Translate): Step {
  const deadline = payDeadline(item);
  if (isOverdue(item, env.now)) {
    return { key: 'pay', state: 'todo', title: t('mwd.flow.late'), sub: t('mwd.flow.lateText', { deadline: dayClock(deadline), late: duration(env.now - deadline, t) }), danger: true };
  }
  return { key: 'pay', state: 'todo', title: t('mwd.flow.paid'), sub: t('mwd.flow.dueLeft', { deadline: dayClock(deadline), left: duration(deadline - env.now, t) }), muted: true };
}

/** Tasdiqlovchi: «Akmal S., superadmin», o'zim — «siz, Gulnora S.». */
function approver(env: WithdrawalEnv, id: string, name: string | null | undefined, role: string | null | undefined, t: Translate): string {
  if (env.me && id === env.me.id) return t('mwd.staff.you', { name: shortPersonName(env.me.name) });
  return env.staff(id, name, role);
}

const you = (env: WithdrawalEnv, t: Translate) => (env.me ? t('mwd.staff.you', { name: shortPersonName(env.me.name) }) : t('mwd.flow.other'));

/** Tasdiq kutayotgan so'rov bosqichlari: bitta tasdiq yoki 5 mln dan katta — ikki xil xodim. */
function requestSteps(item: Withdrawal, env: WithdrawalEnv, t: Translate): Step[] {
  if (!needsTwo(item)) {
    return [
      { key: 'req', state: 'done', title: t('mwd.flow.requested'), sub: dayClock(item.createdAt) },
      { key: 'approve', state: 'current', mark: 2, title: t('mwd.flow.approve', { who: env.canAct ? you(env, t) : t('mwd.flow.other') }), sub: t('mwd.flow.toRegistry') },
      payStep(item, env, t),
    ];
  }
  const first = item.approvals[0];
  if (!first) {
    return [
      { key: 'a1', state: 'current', mark: 1, title: t('mwd.flow.approval', { n: 1, who: env.canAct ? you(env, t) : t('mwd.flow.other') }) },
      { key: 'a2', state: 'todo', mark: 2, title: t('mwd.flow.approval', { n: 2, who: t('mwd.flow.other') }), sub: t('mwd.flow.noSame'), muted: true },
      payStep(item, env, t),
    ];
  }
  const mine = Boolean(env.me && String(first.approvedBy) === env.me.id);
  return [
    { key: 'a1', state: 'done', title: t('mwd.flow.approval', { n: 1, who: approver(env, String(first.approvedBy), first.approvedByName, first.approvedByRole, t) }), sub: dayClock(first.approvedAt) },
    mine || !env.canAct
      ? { key: 'a2', state: 'current', mark: 2, title: t('mwd.flow.approval', { n: 2, who: t('mwd.flow.other') }), sub: t('mwd.flow.otherHint') }
      : { key: 'a2', state: 'current', mark: 2, title: t('mwd.flow.approval', { n: 2, who: you(env, t) }), sub: t('mwd.flow.noSame') },
    payStep(item, env, t),
  ];
}

/** Yopilgan yoki tasdiqlangan so'rov bosqichlari: so'raldi, tasdiqlar, to'landi / rad / o'tmadi. */
function historySteps(item: Withdrawal, env: WithdrawalEnv, t: Translate): Step[] {
  const steps: Step[] = [{ key: 'req', state: 'done', title: t('mwd.flow.requested'), sub: dayClock(item.createdAt) }];
  item.approvals.forEach((approval, index) => {
    const who = approver(env, String(approval.approvedBy), approval.approvedByName, approval.approvedByRole, t);
    steps.push({
      key: `a${index}`,
      state: 'done',
      title: needsTwo(item) ? t('mwd.flow.approval', { n: index + 1, who }) : t('mwd.flow.approvedBy', { who }),
      sub: dayClock(approval.approvedAt),
    });
  });
  if (item.status === 'APPROVED') {
    steps.push(item.autoPayout
      ? { key: 'sent', state: 'todo', title: t('mwd.flow.sent'), sub: t('mwd.sub.auto'), muted: true }
      : payStep(item, env, t));
  } else if (item.status === 'PAYING') {
    steps.push({ key: 'sent', state: 'current', mark: '…', title: t('mwd.flow.sent'), sub: item.payoutSentAt ? `${dayClock(item.payoutSentAt)} · ${t('mwd.flow.waiting')}` : t('mwd.flow.waiting') });
  } else if (item.status === 'PAID') {
    const who = item.paidBy ? approver(env, String(item.paidBy), item.paidByName, null, t) : null;
    const took = item.paidAt ? duration(Date.parse(item.paidAt) - Date.parse(item.createdAt), t) : null;
    steps.push({
      key: 'paid',
      state: 'done',
      title: who ? t('mwd.flow.paidBy', { who }) : t('mwd.flow.paid'),
      sub: item.paidAt && took ? t('mwd.flow.took', { time: dayClock(item.paidAt), took }) : undefined,
    });
  } else if (item.status === 'REJECTED') {
    const who = item.rejectedBy ? approver(env, String(item.rejectedBy), item.rejectedByName, null, t) : null;
    steps.push({ key: 'rej', state: 'danger', title: who ? t('mwd.flow.rejectedBy', { who }) : t('mwd.flow.rejected'), sub: item.rejectedAt ? dayClock(item.rejectedAt) : undefined, danger: true });
  } else if (item.status === 'FAILED') {
    steps.push({
      key: 'fail',
      state: 'danger',
      title: t('mwd.flow.failed'),
      sub: item.failedAt ? t('mwd.flow.failedText', { time: dayClock(item.failedAt) }) : t('mwd.flow.failedTextNoTime'),
      danger: true,
    });
  }
  return steps;
}

const BLOCK_KEY = {
  mine: 'mwd.block.mine',
  selfEmployed: 'mwd.block.selfEmployed',
  balance: 'mwd.block.balance',
} as const satisfies Record<Exclude<ApproveBlock, 'status'>, string>;

function Blocked({ children, testId }: { children: ReactNode; testId?: string }) {
  return <p className={styles.blocked} data-testid={testId}><Lock aria-hidden />{children}</p>;
}

/**
 * Tanlangan so'rov (moliya-yechish, holatlar 2): sotuvchi, holat, summa va 1% soliq, tekshiruv (balans, JShShIR,
 * kuniga 1 ta, eng kam summa), bosqichlar (ikki tasdiq, 24 soat), amallar. Tasdiqlab bo'lmasa — tugma o'chiq va
 * ostida qizil qulf qatori; «To‘landi» ham shunday (belgisiz sotuvchiga qo'yilmaydi).
 */
export function WithdrawalDetail({ item, env, decision, layout, recent, available }: DetailProps) {
  const { t } = useTranslation();
  const phone = layout === 'phone';
  const state = rowState(item);
  const seller = env.seller(item);
  const card = cardLabel(item);
  const fullName = env.fullName(item);
  const others = sameDayOthers(item, recent);
  const context = { meId: env.me?.id ?? null, seller, available };
  const block = item.status === 'REQUESTED' ? approveBlock(item, context) : null;
  const payBlock = item.status === 'APPROVED' ? paidBlock(item, context) : null;
  const second = needsTwo(item) && item.approvals.length > 0;
  const busy = decision.saving;
  const isRequested = item.status === 'REQUESTED';

  const checks = (
    <div className={styles.block}>
      <p className={styles.blockTitle}>{t('mwd.check.title')}</p>
      <ul className={styles.checks} data-testid="withdrawal-checks">
        {available === null ? (
          <li data-tone="muted"><CircleAlert aria-hidden /><span>{t('mwd.check.balanceUnknown')}</span></li>
        ) : available >= item.amount ? (
          <li><Check aria-hidden /><span>{t('mwd.check.balanceOk', { amount: money(available) })}</span></li>
        ) : (
          <li data-tone="danger"><Ban aria-hidden /><span>{t('mwd.check.balanceLow', { amount: money(available), short: money(item.amount - available) })}</span></li>
        )}
        {seller === null ? (
          <li data-tone="muted"><CircleAlert aria-hidden /><span>{t('mwd.check.selfUnknown')}</span></li>
        ) : seller === 'VERIFIED' ? (
          <li><Check aria-hidden /><span>{t('mwd.check.selfOk')}</span></li>
        ) : (
          <li data-tone="danger">
            <Ban aria-hidden />
            <span>
              {t('mwd.check.selfNo')}
              {env.directory?.get(String(item.affiliateId)) ? (
                <> · <Link to={`/admin/sellers/self-employed/${encodeURIComponent(env.directory.get(String(item.affiliateId))?.applicationId ?? '')}`}>{t('mwd.check.selfLink')}</Link></>
              ) : null}
            </span>
          </li>
        )}
        {others.length ? (
          <li data-tone="danger"><Ban aria-hidden /><span>{t('mwd.check.dayMore', { count: others.length })}</span></li>
        ) : (
          <li><Check aria-hidden /><span>{t('mwd.check.dayOk')}</span></li>
        )}
        {item.amount < env.min ? (
          <li data-tone="danger"><Ban aria-hidden /><span>{t('mwd.check.minLow', { min: money(env.min) })}</span></li>
        ) : (
          <li><Check aria-hidden /><span>{item.amount === env.min ? t('mwd.check.minEdge', { min: money(env.min) }) : t('mwd.check.min', { min: money(env.min) })}</span></li>
        )}
      </ul>
    </div>
  );

  let flow: ReactNode;
  if (isRequested) {
    flow = (
      <div className={styles.block}>
        <p className={styles.blockTitle}>{needsTwo(item) ? t('mwd.flow.two') : t('mwd.flow.one')}</p>
        <Steps steps={requestSteps(item, env, t)} label={t('mwd.flow.steps')} />
      </div>
    );
  } else {
    flow = (
      <div className={styles.block}>
        <p className={styles.blockTitle}>{t('mwd.flow.steps')}</p>
        <Steps steps={historySteps(item, env, t)} label={t('mwd.flow.steps')} />
      </div>
    );
  }

  let actions: ReactNode = null;
  if (isRequested && env.canAct) {
    const note = block === 'mine' ? t('mwd.note.mine') : block === 'selfEmployed' ? t('mwd.note.selfEmployed') : block === 'balance' ? t('mwd.note.balance') : phone ? t('mwd.note.decidePhone') : t('mwd.note.decide');
    actions = (
      <div className={styles.actions}>
        {phone ? null : (
          <button
            type="button"
            className={`${ui.btn} ${ui.primary} ${ui.wide} ${styles.bigButton}`}
            disabled={Boolean(block) || busy}
            onClick={() => decision.open('approve', item)}
            data-testid="withdrawal-approve"
          >
            <ShieldCheck aria-hidden />
            {second ? t('mwd.action.second') : t('mwd.action.approve')}
          </button>
        )}
        {block && block !== 'status' ? <Blocked testId="withdrawal-approve-blocked">{t(BLOCK_KEY[block])}</Blocked> : null}
        <button type="button" className={`${ui.btn} ${ui.dangerSoft} ${ui.wide}`} disabled={busy} onClick={() => decision.open('reject', item)} data-testid="withdrawal-reject">
          {t('mwd.action.reject')}
        </button>
        <p className={styles.actionNote}>{note}</p>
      </div>
    );
  } else if (item.status === 'APPROVED' && env.canAct) {
    actions = (
      <div className={styles.actions}>
        {item.autoPayout ? null : (
          <>
            {phone ? null : (
              <button
                type="button"
                className={`${ui.btn} ${ui.primary} ${ui.wide} ${styles.bigButton}`}
                disabled={Boolean(payBlock) || busy}
                onClick={() => decision.open('paid', item)}
                data-testid="withdrawal-paid"
              >
                <Check aria-hidden />
                {t('mwd.action.paid')}
              </button>
            )}
            {payBlock && payBlock !== 'status' ? <Blocked testId="withdrawal-paid-blocked">{t(`mwd.paidBlock.${payBlock}`)}</Blocked> : null}
            <button type="button" className={`${ui.btn} ${ui.wide}`} disabled={busy} onClick={() => decision.open('failed', item)} data-testid="withdrawal-failed">
              {t('mwd.action.failed')}
            </button>
            <button type="button" className={`${ui.btn} ${ui.dangerSoft} ${ui.wide}`} disabled={busy} onClick={() => decision.open('reject', item)} data-testid="withdrawal-reject">
              {t('mwd.action.reject')}
            </button>
          </>
        )}
        <p className={styles.actionNote}>{item.autoPayout ? t('mwd.paidBlock.auto') : t('mwd.note.approved')}</p>
      </div>
    );
  } else if (item.status === 'PAYING') {
    actions = (
      <div className={styles.actions}>
        {item.payoutConflict ? <Blocked>{t('mwd.note.conflict', { text: item.payoutConflict })}</Blocked> : null}
        {env.canAct ? (
          <button type="button" className={`${ui.btn} ${ui.wide}`} disabled={busy} onClick={() => decision.open('result', item)} data-testid="withdrawal-result">
            {t('mwd.action.result')}
          </button>
        ) : null}
        <p className={styles.actionNote}>{t('mwd.note.paying')}</p>
      </div>
    );
  } else if (item.status === 'PAID') {
    actions = <p className={styles.actionNote}>{t('mwd.note.paid')}</p>;
  } else if (!env.canAct && (isRequested || item.status === 'APPROVED')) {
    actions = <p className={styles.actionNote}>{t('mwd.note.readOnly')}</p>;
  }

  const reason = item.status === 'REJECTED' && item.rejectReason ? (
    <div className={styles.reason} data-testid="withdrawal-reason">
      <p>{t('mwd.rejected.reason')}</p>
      <p>{item.rejectReason}</p>
    </div>
  ) : item.status === 'FAILED' && item.failReason ? (
    <div className={styles.reason} data-testid="withdrawal-reason">
      <p>{t('mwd.failed.bank')}</p>
      <p>{item.failReason}</p>
    </div>
  ) : null;

  const closing = item.status === 'REJECTED'
    ? <p className={styles.keptNote}>{t('mwd.rejected.kept', { amount: money(item.amount) })}</p>
    : item.status === 'FAILED'
      ? <p className={styles.keptNote}>{t('mwd.failed.back', { amount: money(item.amount), name: env.shortName(item) })}</p>
      : null;

  return (
    <section
      className={styles.detail}
      data-layout={phone ? 'phone' : undefined}
      aria-label={t('mwd.detail.region')}
      data-testid="withdrawal-detail"
    >
      <div className={styles.detailHead}>
        <div className={styles.who}>
          <Avatar name={fullName} />
          <div>
            <p className={styles.whoName}>{env.shortName(item)}</p>
            <p className={styles.whoSub}>{card ? t('mwd.detail.role', { card }) : t('mwd.detail.roleNoCard')}</p>
            {env.role === 'FINANCE' ? (
              <Link className={`${ui.link} ${styles.whoLink}`} to={`/finance/accounts?sotuvchi=${encodeURIComponent(String(item.affiliateId))}`}>
                {t('mwd.detail.account')}
                <ChevronRight aria-hidden />
              </Link>
            ) : null}
          </div>
        </div>
        <div className={styles.stateBlock}>
          <StateChip state={state} t={t} />
          <span className={styles.sub}>{t('mwd.detail.requested', { date: fullDayClock(item.createdAt) })}</span>
        </div>
      </div>
      <div className={styles.detailMain}>
        <div className={styles.sum}>
          <span>{item.status === 'PAID' ? t('mwd.detail.amountPaid') : t('mwd.detail.amount')}</span>
          <strong>{money(item.amount)}<span> {t('mwd.detail.som')}</span></strong>
        </div>
        <div className={styles.taxBox}>
          <dl>
            <div><dt>{t('mwd.detail.tax')}</dt><dd>{money(-item.taxAmount)} {t('mwd.detail.som')}</dd></div>
            <div><dt>{t('mwd.detail.net')}</dt><dd>{money(item.netAmount)} {t('mwd.detail.som')}</dd></div>
          </dl>
          <p>{t('mwd.detail.formula', { amount: money(item.amount), net: money(item.netAmount) })}</p>
        </div>
        {isRequested || item.status === 'APPROVED' ? checks : reason}
      </div>
      <div className={styles.detailSide}>
        {flow}
        {actions}
        {closing}
      </div>
    </section>
  );
}
