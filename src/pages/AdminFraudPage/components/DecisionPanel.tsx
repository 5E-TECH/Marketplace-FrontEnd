import { Check, CircleCheck, CirclePause, CircleX } from 'lucide-react';
import { useId, useMemo, useState, type ReactNode } from 'react';
import { decisionOptions, defaultOption, hasActiveHold, ladderStep, needsConfirm, readQuality } from '../../../features/adminFraud/lib/fraudLogic';
import { fullDayClock } from '../../../features/adminFraud/lib/fraudTime';
import type { FraudAction, FraudDecisionAction, FraudIncidentDetail } from '../../../features/adminFraud/model/fraudTypes';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { warnDay } from '../model/evidenceData';
import type { NameOf } from '../model/incidentText';
import { BlockDialog, DismissDialog, StopDialog } from './DecisionDialogs';
import styles from './IncidentPanel.module.css';

export interface DecisionRequest {
  action: FraudDecisionAction;
  reason: string;
}

interface DecisionPanelProps {
  detail: FraudIncidentDetail;
  name: NameOf;
  phone: boolean;
  /** Sotuvchining barcha choralari — jazo zinasi. */
  affiliateActions: readonly FraudAction[] | undefined;
  saving: boolean;
  /** Qaror yuborish; `onDone` — muvaffaqiyatli yoki xatoda oynani yopish uchun. */
  onDecide: (request: DecisionRequest, onDone: () => void) => void;
  /** 409 / 502 / 400 ogohlantirishi — ustun tepasida. */
  alert: ReactNode;
}

/** «Shu sahifa bo‘yicha choralar»: oldingi ogohlantirish / to'xtatish va tizim taklifi (sifatsiz trafik). */
function Steps({ detail, name }: { detail: FraudIncidentDetail; name: NameOf }) {
  const { t } = useTranslation();
  const done = detail.actions
    .filter((action) => action.incidentId !== detail.id && action.actorId !== null && (action.action === 'WARN' || action.action === 'STOP_STREAM'))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  if (!done.length) return null;
  const next = detail.proposedAction === 'WARN' ? 'WARN' : 'STOP_STREAM';
  return (
    <>
      <p className={styles.stepsTitle}>{t('fr.dec.steps')}</p>
      <ol className={styles.steps}>
        {done.map((action) => {
          const evidence = (action.evidence ?? {}) as Record<string, unknown>;
          const leads = typeof evidence.leads === 'number' ? evidence.leads : null;
          const rate = typeof evidence.validRate === 'number' ? evidence.validRate : null;
          const actor = name(action.actorId, action.actorName) ?? '—';
          const time = fullDayClock(action.createdAt);
          return (
            <li key={action.id}>
              <span className={styles.stepDone} aria-hidden><Check /></span>
              <span className={styles.stepText}>
                <span>{t(`fr.dec.step.${action.action as 'WARN' | 'STOP_STREAM'}`)}</span>
                <span>{leads !== null && rate !== null ? t('fr.dec.step.meta', { time, name: actor, detail: t('fr.dec.step.detail', { leads, rate }) }) : t('fr.dec.step.metaShort', { time, name: actor })}</span>
              </span>
            </li>
          );
        })}
        <li aria-current="step">
          <span className={styles.stepCurrent} aria-hidden>{done.length + 1}</span>
          <span className={styles.stepText}>
            <span>{t(`fr.dec.step.next.${next}`)}</span>
            <span>{done.some((action) => action.action === 'WARN') ? t('fr.dec.step.proposalAfter') : t('fr.dec.step.proposal')}</span>
          </span>
        </li>
      </ol>
    </>
  );
}

/** «Sotuvchiga jazo — uch qadam»: bajarilgan qadamlar belgisi bilan. */
function Ladder({ step, affiliate }: { step: 0 | 1 | 2 | 3; affiliate: string }) {
  const { t } = useTranslation();
  const items = [t('fr.ladder.step1'), t('fr.ladder.step2'), t('fr.ladder.step3')];
  return (
    <div className={styles.box}>
      <p className={styles.ladderTitle}>{t('fr.ladder.title')}</p>
      <p className={styles.boxText}>
        {items.map((item, index) => (
          <span key={item}>
            {index ? ' → ' : null}
            {index < step ? <><CircleCheck className={styles.ladderCheck} aria-hidden /><strong>{item}</strong></> : item}
          </span>
        ))}
      </p>
      <p className={styles.ladderSub}>
        {step ? t('fr.ladder.at', { name: affiliate, step }) : t('fr.ladder.none', { name: affiliate })} {t('fr.ladder.tail')}
      </p>
    </div>
  );
}

/** Sifatsiz trafik: tayyor sabab loyihasi («11.01 dagi ogohlantirishdan keyin ham …»). */
function draftReason(detail: FraudIncidentDetail, t: ReturnType<typeof useTranslation>['t']): string {
  const evidence = detail.rule === 'QUALITY' ? readQuality(detail.evidence) : null;
  const day = warnDay(detail);
  if (!evidence || !day) return '';
  return t('fr.dec.reasonDraft', { day, valid: evidence.validRate, confirm: evidence.confirmRate, leads: evidence.leads });
}

/**
 * «Chora — admin hal qiladi»: qoidaga mos variantlar (radio kartalar), majburiy sabab, asosiy tugma, «Asossiz».
 * Xavfli chora (to'xtatish, bloklash) — tasdiq oynasidan keyin.
 */
export function DecisionPanel({ detail, name, phone, affiliateActions, saving, onDecide, alert }: DecisionPanelProps) {
  const { t } = useTranslation();
  const radioName = useId();
  const reasonId = useId();
  const errorId = useId();
  const held = hasActiveHold(detail, detail.actions);
  const warnedBefore = detail.actions.some((action) => action.action === 'WARN' && action.incidentId !== detail.id);
  const options = useMemo(() => decisionOptions(detail, held, warnedBefore), [detail, held, warnedBefore]);
  const [picked, setPicked] = useState<FraudDecisionAction | null>(null);
  const selected = picked && options.some((option) => option.action === picked) ? picked : defaultOption(options, detail);
  const [reason, setReason] = useState(() => draftReason(detail, t));
  const [touched, setTouched] = useState(false);
  const [dialog, setDialog] = useState<'confirm' | 'dismiss' | null>(null);
  const invalid = touched && !reason.trim();
  const affiliate = name(detail.affiliateId, detail.affiliateName) ?? '—';
  const ladder = ladderStep(affiliateActions ?? detail.actions, detail.id);
  const day = warnDay(detail);
  const ruleLabel = t(`fr.rule.${detail.rule}`);
  const close = () => setDialog(null);

  const submit = () => {
    setTouched(true);
    if (!selected || !reason.trim() || saving) return;
    if (needsConfirm(selected)) setDialog('confirm');
    else onDecide({ action: selected, reason: reason.trim() }, close);
  };

  let note: string;
  if (detail.rule === 'FAKE_CONFIRM') note = t('fr.dec.note.operator');
  else if (selected === 'BLOCK_AFFILIATE') note = t('fr.dec.note.block');
  else if (selected && needsConfirm(selected)) note = t('fr.dec.note.confirm');
  else if (ladder === 0 && detail.affiliateId) note = t('fr.dec.note.first', { name: affiliate });
  else note = t('fr.dec.note.default');

  return (
    <>
      {alert}
      <p className={styles.when}><strong>{t('fr.dec.title')}</strong> {t('fr.dec.subtitle')}</p>
      {detail.rule === 'QUALITY' ? <Steps detail={detail} name={name} /> : null}
      {options.length ? (
        <fieldset className={styles.options}>
          <legend>{t('fr.dec.decision')}</legend>
          {options.map((option) => (
            <label key={option.action} className={styles.option} data-selected={option.action === selected || undefined}>
              <span className={styles.radio}>
                <input
                  type="radio"
                  name={radioName}
                  value={option.action}
                  checked={option.action === selected}
                  onChange={() => setPicked(option.action)}
                />
                {option.action === selected ? <span aria-hidden /> : null}
              </span>
              <span className={styles.optionText}>
                <span>{t(`fr.opt.${option.variant}.title`)}</span>
                <span>{t(`fr.opt.${option.variant}.desc`)}</span>
              </span>
            </label>
          ))}
        </fieldset>
      ) : <p className={styles.decisionNote}>{t('fr.dec.noOptions')}</p>}
      {options.length ? (
        <div className={ui.field}>
          <div className={ui.labelRow}>
            <label htmlFor={reasonId}>{t('fr.dec.reason')} <span className={ui.required} aria-hidden>*</span></label>
          </div>
          <textarea
            id={reasonId}
            className={`${ui.textarea} ${styles.reason}`}
            data-tall={detail.rule === 'QUALITY' || undefined}
            value={reason}
            maxLength={500}
            placeholder={day ? t('fr.dec.reasonExample', { day }) : t('fr.dec.reasonPlaceholder')}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? errorId : undefined}
            onChange={(event) => setReason(event.target.value)}
          />
          {invalid ? <p id={errorId} className={ui.fieldError}><CircleX aria-hidden /><span>{t('fr.dec.reasonRequired')}</span></p> : null}
        </div>
      ) : null}
      {selected ? (
        <button type="button" className={`${ui.btn} ${ui.primary} ${ui.wide} ${styles.submit}`} onClick={submit} disabled={saving} aria-busy={saving || undefined} data-testid="fraud-decide">
          {selected === 'STOP_STREAM' ? <CirclePause aria-hidden /> : null}
          {saving && !dialog ? t('fr.dec.saving') : t(`fr.dec.submit.${selected}`)}
        </button>
      ) : null}
      <button type="button" className={`${ui.btn} ${ui.ghost} ${ui.wide}`} onClick={() => setDialog('dismiss')} disabled={saving} data-testid="fraud-dismiss">
        {t('fr.dec.dismiss')}
      </button>
      <p className={styles.decisionNote}>{note}</p>
      {detail.rule === 'QUALITY' && detail.affiliateId ? <Ladder step={ladder} affiliate={affiliate} /> : null}

      {dialog === 'confirm' && selected === 'STOP_STREAM' ? (
        <StopDialog detail={detail} affiliate={affiliate} reason={reason.trim()} phone={phone} saving={saving} onCancel={close} onConfirm={() => onDecide({ action: 'STOP_STREAM', reason: reason.trim() }, close)} />
      ) : null}
      {dialog === 'confirm' && selected === 'BLOCK_AFFILIATE' ? (
        <BlockDialog detail={detail} affiliate={affiliate} reason={reason.trim()} phone={phone} saving={saving} onCancel={close} onConfirm={() => onDecide({ action: 'BLOCK_AFFILIATE', reason: reason.trim() }, close)} />
      ) : null}
      {dialog === 'dismiss' ? (
        <DismissDialog
          detail={detail}
          affiliate={affiliate}
          held={held}
          phone={phone}
          ruleLabel={ruleLabel}
          saving={saving}
          onCancel={close}
          onConfirm={(text) => onDecide({ action: 'DISMISS', reason: text }, close)}
        />
      ) : null}
    </>
  );
}
