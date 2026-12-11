import { ArrowRight, Ban, Check, CircleX, ShieldCheck, Wallet } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import { cardLabel, cardLast4, cardMaskOf, money, needsTwo, payDeadline, rowState, sum } from '../../../features/financeWithdrawals/lib/withdrawalView';
import type { PayoutResult, Withdrawal } from '../../../features/financeWithdrawals/model/withdrawalTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import { RadioDot } from '../../../shared/ui/CheckBox/CheckBox';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import type { WithdrawalDecision } from '../model/useWithdrawalDecision';
import type { WithdrawalEnv } from '../model/useWithdrawalEnv';
import { dayClock, fullDayClock } from '../../../features/financeWithdrawals/lib/withdrawalText';
import { Avatar, StateChip } from './WithdrawalBits';
import styles from '../FinanceWithdrawalsPage.module.css';

type Translate = ReturnType<typeof useTranslation>['t'];
const REASON_MAX = 500;

/** Oyna boshidagi quti: sotuvchi, holat, so'ralgan summa, 1% soliq va «Kartaga». */
function Summary({ item, env, t }: { item: Withdrawal; env: WithdrawalEnv; t: Translate }) {
  return (
    <div className={styles.dlgBox}>
      <div className={styles.dlgWho}>
        <Avatar name={env.fullName(item)} small />
        <span>
          <strong>{env.shortName(item)}</strong>
          <small>{t('mwd.dlg.sub', { date: fullDayClock(item.createdAt) })}</small>
        </span>
        <span><StateChip state={rowState(item)} t={t} /></span>
      </div>
      <dl className={styles.dlgPairs}>
        <div><dt>{t('mwd.dlg.amount')}</dt><dd>{money(item.amount)} {t('mwd.detail.som')}</dd></div>
        <div><dt>{t('mwd.detail.tax')}</dt><dd>{money(-item.taxAmount)} {t('mwd.detail.som')}</dd></div>
      </dl>
      <div className={styles.dlgNet}>
        <span>{t('mwd.dlg.net')}</span>
        <strong>{money(item.netAmount)}<span> {t('mwd.detail.som')}</span></strong>
      </div>
    </div>
  );
}

/** «Sotuvchi balansi → Uzcard ···· 1459». */
function Route({ item, t }: { item: Withdrawal; t: Translate }) {
  const card = cardLabel(item);
  if (!card) return null;
  return (
    <div className={styles.dlgRoute}>
      <span>{t('mwd.dlg.route')}</span>
      <ArrowRight aria-hidden />
      <strong>{card}</strong>
    </div>
  );
}

function Bullets({ lines }: { lines: string[] }) {
  return <ul className={styles.dlgList}>{lines.map((line) => <li key={line}>{line}</li>)}</ul>;
}

/** Majburiy matn maydoni (rad sababi, bank javobi, natija izohi): bo'sh yuborilsa — qizil chegara va xato. */
function TextField({ label, value, onChange, invalid, error, hint, placeholder, testId }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  invalid: boolean;
  error: string;
  hint?: string;
  placeholder?: string;
  testId?: string;
}) {
  const id = useId();
  const errorId = useId();
  const hintId = useId();
  return (
    <div className={ui.field}>
      <div className={ui.labelRow}>
        <label htmlFor={id}>{label} <span className={ui.required} aria-hidden>*</span></label>
      </div>
      <textarea
        id={id}
        className={ui.textarea}
        data-tall
        value={value}
        maxLength={REASON_MAX}
        placeholder={placeholder}
        aria-required
        aria-invalid={invalid || undefined}
        aria-describedby={[invalid ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined}
        onChange={(event) => onChange(event.target.value)}
        data-testid={testId}
      />
      {invalid ? <p id={errorId} className={ui.fieldError} role="alert"><CircleX aria-hidden /><span>{error}</span></p> : null}
      {hint ? <p id={hintId} className={styles.fieldHint}>{hint}</p> : null}
    </div>
  );
}

function useRequired(saving: boolean, onConfirm: (text: string) => void) {
  const [text, setText] = useState('');
  const [touched, setTouched] = useState(false);
  const submit = () => {
    setTouched(true);
    if (!text.trim() || saving) return;
    onConfirm(text.trim());
  };
  return { text, setText, invalid: touched && !text.trim(), submit };
}

interface Props {
  item: Withdrawal;
  env: WithdrawalEnv;
  decision: WithdrawalDecision;
}

function footer(decision: WithdrawalDecision, t: Translate, submit: ReactNode) {
  return (
    <>
      <DialogCancel onClick={decision.close} disabled={decision.saving}>{t('mwd.dlg.cancel')}</DialogCancel>
      {submit}
    </>
  );
}

/** Tasdiq: bitta tasdiq, birinchi (5 mln dan katta) yoki ikkinchi tasdiq — ma'nosi sarlavhada. */
function ApproveDialog({ item, env, decision }: Props) {
  const { t } = useTranslation();
  const first = item.approvals[0];
  const second = needsTwo(item) && Boolean(first);
  const me = env.me ? t('mwd.staff.you', { name: shortPersonName(env.me.name) }) : t('mwd.flow.other');
  let body: ReactNode;
  if (second && first) {
    body = (
      <>
        <ol className={styles.dlgSteps}>
          <li><Check aria-hidden /><span>{t('mwd.flow.approval', { n: 1, who: env.staff(String(first.approvedBy), first.approvedByName, first.approvedByRole) })} · {dayClock(first.approvedAt)}</span></li>
          <li data-current><ShieldCheck aria-hidden /><span>{t('mwd.flow.approval', { n: 2, who: me })} · {t('mwd.dlg.second.now')}</span></li>
        </ol>
        <Bullets lines={[t('mwd.dlg.second.after'), t('mwd.dlg.second.due', { deadline: fullDayClock(payDeadline(item)) }), t('mwd.dlg.second.audit')]} />
      </>
    );
  } else {
    body = (
      <>
        <Route item={item} t={t} />
        <Bullets lines={[t('mwd.dlg.approve.checked'), needsTwo(item) ? t('mwd.dlg.approve.afterFirst') : t('mwd.dlg.approve.registry'), t('mwd.dlg.approve.audit')]} />
      </>
    );
  }
  return (
    <Dialog
      open
      title={second ? t('mwd.dlg.second.title') : t('mwd.dlg.approve.title')}
      description={second ? t('mwd.dlg.second.text') : needsTwo(item) ? t('mwd.dlg.approve.first') : t('mwd.dlg.approve.one')}
      icon={<ShieldCheck />}
      width={440}
      locked={decision.saving}
      onClose={decision.close}
      testId="withdrawal-approve-dialog"
      footer={footer(decision, t, (
        <DialogPrimary onClick={() => decision.approve(item)} saving={decision.saving} savingLabel={t('mwd.dlg.saving')} icon={<Check />} shortcut={false}>
          {t('mwd.action.approve')}
        </DialogPrimary>
      ))}
    >
      <div className={styles.dlgBody}>
        <Summary item={item} env={env} t={t} />
        {body}
      </div>
    </Dialog>
  );
}

/** Ommaviy tasdiq: faqat bitta tasdiqli, tekshiruvdan o'tgan so'rovlar; har biri alohida audit. */
function BulkDialog({ items, env, decision }: { items: Withdrawal[]; env: WithdrawalEnv; decision: WithdrawalDecision }) {
  const { t } = useTranslation();
  const total = { amount: sum(items, (item) => item.amount), tax: sum(items, (item) => item.taxAmount), net: sum(items, (item) => item.netAmount) };
  return (
    <Dialog
      open
      title={t('mwd.dlg.bulk.title', { count: items.length })}
      description={t('mwd.dlg.bulk.text')}
      icon={<ShieldCheck />}
      width={480}
      locked={decision.saving}
      onClose={decision.close}
      testId="withdrawal-bulk-dialog"
      footer={footer(decision, t, (
        <DialogPrimary onClick={() => decision.bulk(items)} saving={decision.saving} savingLabel={t('mwd.dlg.saving')} icon={<Check />} shortcut={false}>
          {t('mwd.dlg.bulk.submit', { count: items.length })}
        </DialogPrimary>
      ))}
    >
      <div className={styles.dlgBody}>
        <ul className={styles.dlgRows}>
          {items.map((item) => {
            const last4 = cardLast4(cardMaskOf(item));
            return (
              <li key={item.id}>
                <span className={styles.dlgWho}>
                  <Avatar name={env.fullName(item)} small />
                  <span>
                    <strong>{env.shortName(item)}</strong>
                    <small>{last4 ? t('mwd.dlg.bulk.line', { time: dayClock(item.createdAt), card: `···· ${last4}` }) : dayClock(item.createdAt)}</small>
                  </span>
                </span>
                <span className={styles.amount}>
                  <strong>{money(item.amount)}</strong>
                  <small>{t('mwd.row.net', { amount: money(item.netAmount) })}</small>
                </span>
              </li>
            );
          })}
        </ul>
        <div className={styles.dlgBox}>
          <dl className={styles.dlgPairs} data-plain>
            <div><dt>{t('mwd.dlg.bulk.total')}</dt><dd>{money(total.amount)} {t('mwd.detail.som')}</dd></div>
            <div><dt>{t('mwd.detail.tax')}</dt><dd>{money(-total.tax)} {t('mwd.detail.som')}</dd></div>
          </dl>
          <div className={styles.dlgNet}>
            <span>{t('mwd.dlg.bulk.net')}</span>
            <strong>{money(total.net)}<span> {t('mwd.detail.som')}</span></strong>
          </div>
        </div>
        <Bullets lines={[items.length === 2 ? t('mwd.dlg.bulk.checkedTwo') : t('mwd.dlg.bulk.checkedMany'), t('mwd.dlg.bulk.audit')]} />
      </div>
    </Dialog>
  );
}

const PRESETS = [
  { key: 'selfEmployed', label: 'mwd.preset.selfEmployed', text: 'mwd.preset.selfEmployedText' },
  { key: 'balance', label: 'mwd.preset.balance', text: 'mwd.preset.balanceText' },
  { key: 'card', label: 'mwd.preset.card', text: 'mwd.preset.cardText' },
] as const;

/** Rad etish: sabab majburiy (1–500 belgi) — sotuvchi kabinetida ko'radi; tayyor sabablar maydonni to'ldiradi. */
function RejectDialog({ item, env, decision }: Props) {
  const { t } = useTranslation();
  const { text, setText, invalid, submit } = useRequired(decision.saving, (reason) => decision.reject(item, reason));
  return (
    <Dialog
      open
      title={t('mwd.dlg.reject.title')}
      description={t('mwd.dlg.reject.text')}
      icon={<Ban />}
      tone="danger"
      width={480}
      locked={decision.saving}
      onClose={decision.close}
      testId="withdrawal-reject-dialog"
      footer={footer(decision, t, (
        <DialogPrimary onClick={submit} saving={decision.saving} savingLabel={t('mwd.dlg.saving')} danger shortcut={false}>
          {t('mwd.action.reject')}
        </DialogPrimary>
      ))}
    >
      <div className={styles.dlgBody}>
        <Summary item={item} env={env} t={t} />
        <div className={styles.presets} role="group" aria-label={t('mwd.dlg.reject.presets')} title={t('mwd.dlg.reject.presetsHint')}>
          {PRESETS.map((preset) => (
            <button
              key={preset.key}
              type="button"
              className={styles.preset}
              aria-pressed={text === t(preset.text)}
              onClick={() => setText(t(preset.text))}
            >
              {t(preset.label)}
            </button>
          ))}
        </div>
        <TextField
          label={t('mwd.dlg.reject.label')}
          value={text}
          onChange={setText}
          invalid={invalid}
          error={t('mwd.dlg.reject.required')}
          hint={t('mwd.dlg.reject.hint')}
          testId="withdrawal-reject-reason"
        />
        <p className={styles.keptNote}>{t('mwd.dlg.reject.kept', { amount: money(item.amount) })}</p>
      </div>
    </Dialog>
  );
}

/** «To‘landi»: pul kartaga o'tganini bank ko'chirmasida tekshirib belgilanadi; qaytmas amal. */
function PaidDialog({ item, env, decision }: Props) {
  const { t } = useTranslation();
  return (
    <Dialog
      open
      title={t('mwd.dlg.paid.title')}
      description={t('mwd.dlg.paid.text')}
      icon={<Wallet />}
      tone="success"
      width={440}
      locked={decision.saving}
      onClose={decision.close}
      testId="withdrawal-paid-dialog"
      footer={footer(decision, t, (
        <DialogPrimary onClick={() => decision.paid(item)} saving={decision.saving} savingLabel={t('mwd.dlg.saving')} icon={<Check />} shortcut={false}>
          {t('mwd.dlg.paid.submitShort')}
        </DialogPrimary>
      ))}
    >
      <div className={styles.dlgBody}>
        <Summary item={item} env={env} t={t} />
        <Route item={item} t={t} />
        <Bullets lines={[t('mwd.dlg.paid.balance'), t('mwd.dlg.paid.audit')]} />
      </div>
    </Dialog>
  );
}

/** «To‘lov o‘tmadi» (taklif §4): bank javobi majburiy; summa sotuvchi balansiga qaytadi. */
function FailedDialog({ item, env, decision }: Props) {
  const { t } = useTranslation();
  const { text, setText, invalid, submit } = useRequired(decision.saving, (reason) => decision.failed(item, reason));
  return (
    <Dialog
      open
      title={t('mwd.dlg.failed.title')}
      description={t('mwd.dlg.failed.text')}
      icon={<CircleX />}
      tone="danger"
      width={480}
      locked={decision.saving}
      onClose={decision.close}
      testId="withdrawal-failed-dialog"
      footer={footer(decision, t, (
        <DialogPrimary onClick={submit} saving={decision.saving} savingLabel={t('mwd.dlg.saving')} danger shortcut={false}>
          {t('mwd.dlg.failed.submitShort')}
        </DialogPrimary>
      ))}
    >
      <div className={styles.dlgBody}>
        <Summary item={item} env={env} t={t} />
        <TextField
          label={t('mwd.dlg.failed.label')}
          value={text}
          onChange={setText}
          invalid={invalid}
          error={t('mwd.dlg.failed.required')}
          hint={t('mwd.dlg.failed.hint')}
          placeholder={t('mwd.dlg.failed.placeholder')}
          testId="withdrawal-failed-reason"
        />
        <Bullets lines={[t('mwd.dlg.failed.back', { amount: money(item.amount), name: env.shortName(item) }), t('mwd.dlg.failed.sms')]} />
      </div>
    </Dialog>
  );
}

/** Kartaga yuborilgan so'rov natijasi (BE-32 `payout-result`): tushdi yoki tushmadi, izoh majburiy. */
function ResultDialog({ item, env, decision }: Props) {
  const { t } = useTranslation();
  const [choice, setChoice] = useState<PayoutResult>('PAID');
  const { text, setText, invalid, submit } = useRequired(decision.saving, (note) => decision.result(item, choice, note));
  const name = useId();
  return (
    <Dialog
      open
      title={t('mwd.dlg.result.title')}
      description={t('mwd.dlg.result.text')}
      icon={<Wallet />}
      width={480}
      locked={decision.saving}
      onClose={decision.close}
      testId="withdrawal-result-dialog"
      footer={footer(decision, t, (
        <DialogPrimary onClick={submit} saving={decision.saving} savingLabel={t('mwd.dlg.saving')} danger={choice === 'FAILED'} shortcut={false}>
          {t('mwd.dlg.result.submit')}
        </DialogPrimary>
      ))}
    >
      <div className={styles.dlgBody}>
        <Summary item={item} env={env} t={t} />
        <fieldset className={styles.choices}>
          <legend>{t('mwd.dlg.result.choice')}</legend>
          {(['PAID', 'FAILED'] as const).map((value) => (
            <label key={value} className={styles.choice}>
              <RadioDot name={name} checked={choice === value} onChange={() => setChoice(value)} />
              {value === 'PAID' ? t('mwd.dlg.result.paid') : t('mwd.dlg.result.failed')}
            </label>
          ))}
        </fieldset>
        <TextField
          label={t('mwd.dlg.result.label')}
          value={text}
          onChange={setText}
          invalid={invalid}
          error={t('mwd.dlg.result.required')}
          placeholder={t('mwd.dlg.result.placeholder')}
          hint={t('mwd.dlg.result.audit')}
        />
      </div>
    </Dialog>
  );
}

/** Ochiq oyna (`decision.dialog`) bo'yicha. */
export function WithdrawalDialogs({ env, decision }: { env: WithdrawalEnv; decision: WithdrawalDecision }) {
  const { dialog } = decision;
  if (!dialog) return null;
  if (dialog.kind === 'bulk') return <BulkDialog items={dialog.items} env={env} decision={decision} />;
  const props = { item: dialog.item, env, decision };
  switch (dialog.kind) {
    case 'approve':
      return <ApproveDialog {...props} />;
    case 'reject':
      return <RejectDialog {...props} />;
    case 'paid':
      return <PaidDialog {...props} />;
    case 'failed':
      return <FailedDialog {...props} />;
    default:
      return <ResultDialog {...props} />;
  }
}
