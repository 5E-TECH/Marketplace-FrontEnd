import { App } from 'antd';
import axios from 'axios';
import {
  Ban, ChevronDown, CirclePause, CirclePlay, KeyRound, Lock, LockOpen, TriangleAlert, Unlock, type LucideIcon,
} from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useBlockUserMutation } from '../../staff/api/staffQueries';
import { ImpersonateDialog } from '../../staff/ui/ImpersonateDialog';
import { PersonSummary } from '../../staff/ui/StaffBadges';
import staffUi from '../../staff/ui/staffUi.module.css';
import type { FraudRule } from '../../adminFraud/model/fraudTypes';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { addDays, tashkentDate, tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import { shortPersonName } from '../../../shared/lib/personName';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import {
  useHoldFeeMutation, usePauseStreamMutation, useReleaseFeeMutation, useResumeStreamMutation, useRevokeKeyMutation, useUnblockSellerMutation,
  useWarnSellerMutation,
} from '../api/sellersQueries';
import type { SellerApiKey, SellerBalance, SellerSanction, SellerStats, SellerStatus, SellerStream } from '../model/sellerTypes';
import { SellerStatusBadge, StreamStatusBadge } from './SellerBadges';
import styles from './sellers.module.css';

/** Sotuvchiga oid qoidalar (TZ 7): operator, kuryer va telefon qoidalari bu yerda tanlanmaydi. */
export const SELLER_RULES: readonly FraudRule[] = ['QUALITY', 'SELF_ORDER', 'CUSTOMER_THEFT', 'MISLEADING_AD', 'SPAM_IP'];
const HOLD_DAYS = [7, 14, 30] as const;
const REASON_MAX = 1000;

/** Oyna ochiladigan sotuvchi: ro'yxat qatori yoki karta. */
export interface SellerSubject {
  id: string;
  name: string;
  status: SellerStatus;
  streams: number | null;
  balance: SellerBalance | null;
  stats: SellerStats | null;
  sanction: SellerSanction | null;
  block: { at: string; by: string | null; reason: string | null } | null;
  /** Davr matni: «08.01–14.01.2027». */
  range: string;
}

export type SellerDialogState =
  | { kind: 'warn' | 'hold' | 'release' | 'block' | 'unblock' | 'impersonate'; seller: SellerSubject }
  | { kind: 'pause' | 'resume'; stream: SellerStream }
  | { kind: 'revoke'; seller: SellerSubject; apiKey: SellerApiKey };

const sum = (value: number | null | undefined) => (typeof value === 'number' ? `${value < 0 ? '−' : ''}${formatMoney(Math.abs(Math.round(value)))}` : '—');

/** Server amalni bermasa (404) — oynada aniq izoh; boshqa xato — server matni. */
function useErrorText() {
  const { t } = useTranslation();
  return (error: unknown) => (axios.isAxiosError(error) && error.response?.status === 404 ? t('sel.dialog.notReady') : getApiErrorMessage(error));
}

interface ReasonDialogProps {
  title: string;
  description: string;
  icon: LucideIcon;
  tone: 'action' | 'danger' | 'warning' | 'success';
  summary: ReactNode;
  bullets?: ReactNode[];
  danger?: boolean;
  rule?: boolean;
  days?: boolean;
  reasonLabel: TranslationKey;
  confirm: string;
  saving: string;
  pending: boolean;
  error: ReactNode;
  footnote?: ReactNode;
  testId: string;
  onSubmit: (value: { rule: FraudRule; days: number; reason: string }) => void;
  onClose: () => void;
}

/**
 * Tasdiq oynasi (admin-sotuvchi-karta «Oynalar», komponentlar-E §10): kim/nima, oqibatlar, «Qoida *» (ixtiyoriy),
 * «Muddat *» (haq ushlash), «Sabab *». Sabab bo'sh bo'lsa so'rov YUBORILMAYDI — maydon qizil, izoh chiqadi.
 */
function ReasonDialog({
  title, description, icon: Icon, tone, summary, bullets, danger = false, rule = false, days = false, reasonLabel, confirm, saving, pending, error, footnote, testId, onSubmit, onClose,
}: ReasonDialogProps) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const [ruleValue, setRuleValue] = useState<FraudRule | ''>('');
  const [daysValue, setDaysValue] = useState<number>(30);
  const [touched, setTouched] = useState(false);
  const reasonId = useId();
  const ruleId = useId();
  const daysId = useId();
  const hintId = useId();
  const reasonInvalid = touched && !reason.trim();
  const ruleInvalid = touched && rule && !ruleValue;

  const submit = () => {
    setTouched(true);
    if (pending || !reason.trim() || (rule && !ruleValue)) return;
    onSubmit({ rule: ruleValue || 'QUALITY', days: daysValue, reason: reason.trim() });
  };

  return (
    <Dialog
      open
      title={title}
      description={description}
      icon={<Icon />}
      tone={tone}
      width={480}
      locked={pending}
      onClose={onClose}
      testId={testId}
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={pending}>{t('sel.dialog.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} saving={pending} savingLabel={saving} shortcut={false} icon={<Icon />} danger={danger}>{confirm}</DialogPrimary>
        </>
      )}
    >
      {summary}
      {bullets?.length ? (
        <div className={danger ? staffUi.consequences : styles.effects}>
          <ul>{bullets.map((item, index) => <li key={index}>{danger ? <TriangleAlert aria-hidden /> : <span className={styles.bullet} aria-hidden />}<span>{item}</span></li>)}</ul>
        </div>
      ) : null}
      {rule ? (
        <div>
          <div className={staffUi.labelRow}><label htmlFor={ruleId}>{t('sel.dialog.rule')} <span className={staffUi.required} aria-hidden>*</span></label></div>
          <span className={staffUi.select}>
            <select id={ruleId} value={ruleValue} required aria-invalid={ruleInvalid || undefined} onChange={(event) => setRuleValue(event.target.value as FraudRule)} data-testid="seller-dialog-rule">
              <option value="" disabled>{t('sel.dialog.rulePick')}</option>
              {SELLER_RULES.map((value) => <option key={value} value={value}>{t(`fr.rule.${value}`)}</option>)}
            </select>
            <ChevronDown aria-hidden />
          </span>
          {ruleInvalid ? <p className={staffUi.error}>{t('sel.dialog.ruleRequired')}</p> : null}
        </div>
      ) : null}
      {days ? (
        <div>
          <div className={staffUi.labelRow}><label htmlFor={daysId}>{t('sel.dialog.days')} <span className={staffUi.required} aria-hidden>*</span></label></div>
          <span className={staffUi.select}>
            <select id={daysId} value={daysValue} onChange={(event) => setDaysValue(Number(event.target.value))} data-testid="seller-dialog-days">
              {HOLD_DAYS.map((value) => <option key={value} value={value}>{t('sel.dialog.daysOption', { days: value, until: tashkentDay(`${addDays(tashkentDate(), value)}T12:00:00Z`) })}</option>)}
            </select>
            <ChevronDown aria-hidden />
          </span>
          <p className={staffUi.hint}>{t('sel.dialog.daysHint')}</p>
        </div>
      ) : null}
      <div>
        <div className={staffUi.labelRow}><label htmlFor={reasonId}>{t(reasonLabel)} <span className={staffUi.required} aria-hidden>*</span></label></div>
        <textarea
          id={reasonId}
          className={staffUi.textarea}
          value={reason}
          maxLength={REASON_MAX}
          placeholder={t('sel.dialog.reasonPlaceholder')}
          required
          autoFocus
          aria-invalid={reasonInvalid || undefined}
          aria-describedby={hintId}
          onChange={(event) => setReason(event.target.value)}
          data-testid="seller-dialog-reason"
        />
        <p id={hintId} className={reasonInvalid ? staffUi.error : staffUi.hint}>{t(reasonInvalid ? 'sel.dialog.reasonRequired' : 'sel.dialog.reasonHint')}</p>
      </div>
      {footnote ? <p className={staffUi.note}>{footnote}</p> : null}
      {error ? <div className={styles.dialogError} role="alert" data-testid="seller-dialog-error">{error}</div> : null}
    </Dialog>
  );
}

/** Oyna tepasidagi «kim» bloki: avatar, ism, izoh, holat. */
function SellerSummary({ seller, line }: { seller: SellerSubject; line: ReactNode }) {
  const { t } = useTranslation();
  const name = shortPersonName(seller.name);
  const pages = seller.streams === null ? null : t('sel.dialog.pages', { count: seller.streams });
  return <PersonSummary name={seller.name} title={[name, pages].filter(Boolean).join(' · ')} sub={line} badge={<SellerStatusBadge status={seller.status} />} />;
}

function statsLine(seller: SellerSubject, t: ReturnType<typeof useTranslation>['t']): string | null {
  const stats = seller.stats;
  if (!stats) return null;
  return t('sel.dialog.stats', {
    range: seller.range,
    leads: stats.leads,
    valid: stats.validLeadRate === null ? '—' : `${Math.round(stats.validLeadRate)}%`,
    approve: stats.approveRate === null ? '—' : `${Math.round(stats.approveRate)}%`,
  });
}

function lastSanction(seller: SellerSubject, t: ReturnType<typeof useTranslation>['t']): string | null {
  if (!seller.sanction) return null;
  return t('sel.dialog.prev', { action: t(`sel.status.${seller.sanction.kind}`).toLowerCase(), at: tashkentDateTime(seller.sanction.since) });
}

/** Har amal: muvaffaqiyatda toast va yopish; xatoda oyna ochiq qoladi va xato matni ichida. */
function useDone(onClose: () => void) {
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  return (title: string, description?: string) => {
    notification.success({ title, description, placement: phone ? 'top' : 'bottomRight', duration: 5 });
    onClose();
  };
}

function WarnDialog({ seller, onClose }: { seller: SellerSubject; onClose: () => void }) {
  const { t } = useTranslation();
  const warn = useWarnSellerMutation();
  const done = useDone(onClose);
  const errorText = useErrorText();
  const name = shortPersonName(seller.name);
  return (
    <ReasonDialog
      title={t('sel.warn.title', { name })}
      description={t('sel.warn.sub')}
      icon={TriangleAlert}
      tone="warning"
      summary={<SellerSummary seller={seller} line={[statsLine(seller, t), lastSanction(seller, t)].filter(Boolean).join(' · ') || t('sel.dialog.noStats')} />}
      bullets={[t('sel.warn.b1'), t('sel.warn.b2')]}
      rule
      reasonLabel="sel.dialog.reasonEvidence"
      confirm={t('sel.warn.confirm')}
      saving={t('sel.dialog.saving')}
      pending={warn.isPending}
      error={warn.error ? <>{errorText(warn.error)} <Link to="/admin/fraud">{t('sel.dialog.fraudLink')}</Link></> : null}
      testId="seller-warn-dialog"
      onSubmit={({ rule, reason }) => warn.mutate({ id: seller.id, rule, reason }, { onSuccess: () => done(t('sel.toast.warned', { name }), t('sel.toast.warnedText')) })}
      onClose={onClose}
    />
  );
}

function HoldDialog({ seller, onClose }: { seller: SellerSubject; onClose: () => void }) {
  const { t } = useTranslation();
  const hold = useHoldFeeMutation();
  const done = useDone(onClose);
  const errorText = useErrorText();
  const name = shortPersonName(seller.name);
  const balance = seller.balance && (seller.balance.available !== null || seller.balance.hold !== null)
    ? t('sel.dialog.balance', { available: sum(seller.balance.available), hold: sum(seller.balance.hold) })
    : null;
  return (
    <ReasonDialog
      title={t('sel.hold.title', { name })}
      description={t('sel.hold.sub')}
      icon={Lock}
      tone="warning"
      summary={<SellerSummary seller={seller} line={[balance, statsLine(seller, t)].filter(Boolean).join(' · ') || t('sel.dialog.noStats')} />}
      bullets={[t('sel.hold.b1')]}
      rule
      days
      reasonLabel="sel.dialog.reasonEvidence"
      confirm={t('sel.hold.confirm')}
      saving={t('sel.dialog.saving')}
      pending={hold.isPending}
      error={hold.error ? <>{errorText(hold.error)} <Link to="/admin/fraud/fees">{t('sel.dialog.feesLink')}</Link></> : null}
      testId="seller-hold-dialog"
      onSubmit={({ rule, days, reason }) => hold.mutate({ id: seller.id, rule, days, reason }, { onSuccess: () => done(t('sel.toast.held', { name }), t('sel.toast.heldText', { days })) })}
      onClose={onClose}
    />
  );
}

function ReleaseDialog({ seller, onClose }: { seller: SellerSubject; onClose: () => void }) {
  const { t } = useTranslation();
  const release = useReleaseFeeMutation();
  const done = useDone(onClose);
  const errorText = useErrorText();
  const name = shortPersonName(seller.name);
  const since = seller.sanction?.kind === 'HOLD' ? t('sel.release.since', { at: tashkentDateTime(seller.sanction.since) }) : '';
  return (
    <ReasonDialog
      title={t('sel.release.title', { name })}
      description={t('sel.release.sub')}
      icon={LockOpen}
      tone="action"
      summary={<SellerSummary seller={seller} line={since || t('sel.dialog.noStats')} />}
      bullets={[t('sel.release.b1')]}
      reasonLabel="sel.dialog.reason"
      confirm={t('sel.release.confirm')}
      saving={t('sel.dialog.saving')}
      pending={release.isPending}
      error={release.error ? <>{errorText(release.error)} <Link to="/admin/fraud/fees">{t('sel.dialog.feesLink')}</Link></> : null}
      testId="seller-release-dialog"
      onSubmit={({ reason }) => release.mutate({ id: seller.id, reason }, { onSuccess: () => done(t('sel.toast.released', { name })) })}
      onClose={onClose}
    />
  );
}

/** Bloklash — FE-15 dagi so'rov (`POST /admin/users/{id}/block`); qoida va sabab tanada. */
function BlockDialog({ seller, onClose }: { seller: SellerSubject; onClose: () => void }) {
  const { t } = useTranslation();
  const block = useBlockUserMutation();
  const done = useDone(onClose);
  const errorText = useErrorText();
  const name = shortPersonName(seller.name);
  const balance = seller.balance && (seller.balance.available !== null || seller.balance.hold !== null)
    ? t('sel.dialog.balance', { available: sum(seller.balance.available), hold: sum(seller.balance.hold) })
    : null;
  const bullets = [
    t('sel.block.b1'),
    seller.streams === null ? t('sel.block.b2any') : t('sel.block.b2', { count: seller.streams }),
    seller.balance?.hold != null ? t('sel.block.b3', { amount: sum(seller.balance.hold) }) : t('sel.block.b3any'),
    t('sel.block.b4'),
  ];
  return (
    <ReasonDialog
      title={t('sel.block.title', { name })}
      description={t('sel.block.sub')}
      icon={Ban}
      tone="danger"
      danger
      summary={<SellerSummary seller={seller} line={balance ?? t('sel.dialog.noStats')} />}
      bullets={bullets}
      rule
      reasonLabel="sel.dialog.reasonEvidence"
      confirm={t('sel.block.confirm')}
      saving={t('sel.dialog.saving')}
      pending={block.isPending}
      error={block.error ? errorText(block.error) : null}
      testId="seller-block-dialog"
      onSubmit={({ rule, reason }) => block.mutate({ id: seller.id, rule, reason }, { onSuccess: () => done(t('sel.toast.blocked', { name }), t('sel.toast.blockedText')) })}
      onClose={onClose}
    />
  );
}

function UnblockDialog({ seller, onClose }: { seller: SellerSubject; onClose: () => void }) {
  const { t } = useTranslation();
  const unblock = useUnblockSellerMutation();
  const done = useDone(onClose);
  const errorText = useErrorText();
  const name = shortPersonName(seller.name);
  const line = seller.block?.at
    ? [t('sel.unblock.since', { at: tashkentDateTime(seller.block.at) }), seller.block.reason ? t('sel.unblock.reason', { reason: seller.block.reason }) : null].filter(Boolean).join(' · ')
    : t('sel.status.BLOCKED');
  return (
    <ReasonDialog
      title={t('sel.unblock.title', { name })}
      description={t('sel.unblock.sub')}
      icon={Unlock}
      tone="action"
      summary={<SellerSummary seller={seller} line={line} />}
      bullets={[t('sel.unblock.b1'), t('sel.unblock.b2')]}
      reasonLabel="sel.dialog.reason"
      confirm={t('sel.unblock.confirm')}
      saving={t('sel.dialog.saving')}
      pending={unblock.isPending}
      error={unblock.error ? errorText(unblock.error) : null}
      testId="seller-unblock-dialog"
      onSubmit={({ reason }) => unblock.mutate({ id: seller.id, reason }, { onSuccess: () => done(t('sel.toast.unblocked', { name }), t('sel.toast.unblockedText')) })}
      onClose={onClose}
    />
  );
}

function StreamSummary({ stream }: { stream: SellerStream }) {
  const { t } = useTranslation();
  return (
    <div className={styles.dialogBox}>
      <span className={styles.dialogCode}>{stream.code}</span>
      <span className={styles.dialogBoxText}>
        <strong>{[stream.productName, stream.affiliateName ? shortPersonName(stream.affiliateName) : null].filter(Boolean).join(' · ')}</strong>
        <span>{t('sel.stream.result', { clicks: stream.clicks, leads: stream.leads, sales: stream.sales })}</span>
      </span>
      <StreamStatusBadge stream={stream} />
    </div>
  );
}

/** Sahifani to'xtatish / yoqish (taklif `POST /admin/streams/{id}/pause|resume`): sabab majburiy. */
function StreamDialog({ stream, resume, onClose }: { stream: SellerStream; resume: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const pause = usePauseStreamMutation();
  const start = useResumeStreamMutation();
  const mutation = resume ? start : pause;
  const done = useDone(onClose);
  const errorText = useErrorText();
  return (
    <ReasonDialog
      title={t(resume ? 'sel.resume.title' : 'sel.pause.title', { code: stream.code })}
      description={t(resume ? 'sel.resume.sub' : 'sel.pause.sub')}
      icon={resume ? CirclePlay : CirclePause}
      tone={resume ? 'success' : 'warning'}
      summary={<StreamSummary stream={stream} />}
      bullets={resume ? [t('sel.resume.b1'), t('sel.resume.b2')] : [t('sel.pause.b1'), t('sel.pause.b2'), t('sel.pause.b3')]}
      reasonLabel={resume ? 'sel.dialog.reason' : 'sel.dialog.reasonEvidence'}
      confirm={t(resume ? 'sel.resume.confirm' : 'sel.pause.confirm')}
      saving={t('sel.dialog.saving')}
      pending={mutation.isPending}
      error={mutation.error ? errorText(mutation.error) : null}
      testId={resume ? 'stream-resume-dialog' : 'stream-pause-dialog'}
      onSubmit={({ reason }) => mutation.mutate({ id: stream.id, reason }, { onSuccess: () => done(t(resume ? 'sel.toast.resumed' : 'sel.toast.paused', { code: stream.code })) })}
      onClose={onClose}
    />
  );
}

function RevokeDialog({ seller, apiKey, onClose }: { seller: SellerSubject; apiKey: SellerApiKey; onClose: () => void }) {
  const { t } = useTranslation();
  const revoke = useRevokeKeyMutation();
  const done = useDone(onClose);
  const errorText = useErrorText();
  return (
    <ReasonDialog
      title={t('sel.revoke.title')}
      description={t('sel.revoke.sub')}
      icon={KeyRound}
      tone="danger"
      danger
      summary={(
        <div className={styles.dialogBox}>
          <span className={styles.dialogBoxText}>
            <strong>{`${apiKey.name} · ••••${apiKey.last4}`}</strong>
            <span>{t('sel.revoke.line', { name: shortPersonName(seller.name), date: tashkentDay(apiKey.createdAt) })}</span>
          </span>
        </div>
      )}
      bullets={[t('sel.revoke.b1'), t('sel.revoke.b2'), t('sel.revoke.b3')]}
      reasonLabel="sel.dialog.reason"
      confirm={t('sel.revoke.confirm')}
      saving={t('sel.dialog.saving')}
      pending={revoke.isPending}
      error={revoke.error ? errorText(revoke.error) : null}
      testId="seller-revoke-dialog"
      onSubmit={({ reason }) => revoke.mutate({ id: seller.id, keyId: apiKey.id, reason }, { onSuccess: () => done(t('sel.toast.revoked', { name: apiKey.name })) })}
      onClose={onClose}
    />
  );
}

/** Bitta joydan hamma oyna: ro'yxat, karta va «Sahifalar» bir xil holat bilan ochadi. */
export function SellerDialogs({ state, onClose, returnTo }: { state: SellerDialogState | null; onClose: () => void; returnTo: string }) {
  if (!state) return null;
  switch (state.kind) {
    case 'warn': return <WarnDialog seller={state.seller} onClose={onClose} />;
    case 'hold': return <HoldDialog seller={state.seller} onClose={onClose} />;
    case 'release': return <ReleaseDialog seller={state.seller} onClose={onClose} />;
    case 'block': return <BlockDialog seller={state.seller} onClose={onClose} />;
    case 'unblock': return <UnblockDialog seller={state.seller} onClose={onClose} />;
    case 'impersonate': return <ImpersonateDialog userId={state.seller.id} name={shortPersonName(state.seller.name)} returnTo={returnTo} onClose={onClose} />;
    case 'pause': return <StreamDialog stream={state.stream} resume={false} onClose={onClose} />;
    case 'resume': return <StreamDialog stream={state.stream} resume onClose={onClose} />;
    case 'revoke': return <RevokeDialog seller={state.seller} apiKey={state.apiKey} onClose={onClose} />;
    default: return null;
  }
}
