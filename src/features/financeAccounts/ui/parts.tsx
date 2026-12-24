import { CloudOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { TONE_ICON } from '../../../shared/ui/StatusBadge/statusConfig';
import { entryKind, entryView, money, signedMoney, VIEW_TONE } from '../lib/ledgerView';
import type { AccountType, EntryView, LedgerEntry } from '../model/accountTypes';
import { shortDate, shortMoment, accountStyles as styles } from './helpers';

/** Taklif yo'li backendda yo'q — blok joyida qoladi, soxta son chizilmaydi. */
export function NotServed({ text, testId }: { text: string; testId?: string }) {
  return (
    <div className={styles.notServed} role="note" data-testid={testId ?? 'fac-not-served'}>
      <CloudOff aria-hidden />
      <span>{text}</span>
    </div>
  );
}

/** «8 752 500 so‘m» — raqam va birlik (dizayn: birlik 14/20, kulrang). */
export function Amount({ value, size, tone, testId }: { value: number; size?: 'large' | 'medium'; tone?: 'danger'; testId?: string }) {
  const { t } = useTranslation();
  return (
    <span className={`${styles.statValue} ${value < 0 || tone === 'danger' ? styles.negative : ''}`} data-size={size} data-testid={testId}>
      {money(value)}
      <span className={styles.unit}>{'\u00a0'}{t('fac.som')}</span>
    </span>
  );
}

export function SkeletonRows({ rows = 3, label }: { rows?: number; label: string }) {
  return (
    <div className={styles.skeletonBlock} role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, index) => (
        <span key={index} className={styles.skeleton} style={{ width: `${[100, 78, 62, 90, 70][index % 5]}%` }} />
      ))}
    </div>
  );
}

/** Holat nishoni — FE-26 buyurtma kartasi «Pul yozuvlari» bilan bir xil ohang va nom. */
export function ViewBadge({ view }: { view: EntryView }) {
  const { t } = useTranslation();
  const tone = VIEW_TONE[view];
  return <Badge tone={tone} icon={TONE_ICON[tone]}>{t(`fac.view.${view}`)}</Badge>;
}

/** «withdrawal:15» → «15» (pul yechish so'rovi), «settlement:7» → «7». */
const referenceNo = (reference: string) => reference.split(':')[1] ?? reference;

/**
 * Yozuv qatori (hisob kartasi va yozuvlar paneli): sarlavha — buyurtma va hodisa, summa (manfiy — qizil), vaqt va
 * izoh, holat nishoni. Asl yozuv qaytarishda «Teskari» bo'ladi (izohda — bekor qilingan vaqt), ko'zgusi — «Teskari
 * yozildi». `detailed` — panelda Elchi o'tkazgan vaqt soati bilan.
 */
export function EntryItem({ entry, accountType, detailed = false }: { entry: LedgerEntry; accountType: AccountType; detailed?: boolean }) {
  const { t } = useTranslation();
  const view = entryView(entry);
  const kind = entryKind(entry);
  const reference = entry.journalKind === 'WITHDRAWAL_PAID' || entry.journalKind === 'WHOLESALER_PAID' ? referenceNo(entry.referenceId) : null;
  let title: string;
  if (kind === 'tax') title = t('fac.entry.tax');
  else if (kind === 'withdrawal') title = reference ? t('fac.entry.withdrawalNo', { id: reference }) : t('fac.entry.withdrawal');
  else if (kind === 'payout' && reference) title = t('fac.entry.payoutNo', { id: reference });
  else if (kind === 'storage') title = t('fac.entry.storage');
  else if (kind === 'early') title = t(entry.lineKind === 'EARLY_PAYMENT_FEE' ? 'fac.entry.earlyFeeNo' : 'fac.entry.earlyNo', { id: referenceNo(entry.referenceId) });
  else title = t(`fac.entry.kind.${kind}`, { order: entry.orderNumber ?? '—' });
  let sub: string;
  if (entry.state === 'REVERSED' && !entry.reversesEntryId) {
    sub = entry.reversedAt ? t('fac.entry.cancelledSub', { at: shortDate(entry.reversedAt) }) : t('fac.entry.cancelledPlain');
  } else if (entry.reversesEntryId) {
    sub = t('fac.entry.reversedSub');
  } else if (view === 'HOLD') {
    if (entry.feeHoldStatus) sub = t('fac.entry.feeHeld');
    else sub = accountType === 'WHOLESALER' && entry.quantity ? t('fac.entry.quantity', { count: entry.quantity }) : t('fac.entry.waiting');
  } else if (entry.availableAt && (kind === 'delivered' || kind === 'markup' || kind === 'refused' || kind === 'rounding')) {
    sub = t('fac.entry.remitted', { at: detailed ? shortMoment(entry.availableAt) : shortDate(entry.availableAt) });
  } else {
    sub = '';
  }
  const paid = kind === 'withdrawal' || kind === 'tax' || kind === 'payout' || kind === 'early';
  return (
    <li className={styles.entry} data-testid="fac-entry" data-view={view} data-mirror={entry.reversesEntryId ? '' : undefined}>
      <span className={styles.entryRow}>
        <span className={styles.entryTitle}>{title}</span>
        <span className={`${styles.entryAmount} ${entry.amount < 0 ? styles.negative : ''}`}>{signedMoney(entry.amount)}</span>
      </span>
      <span className={styles.entryRow}>
        <span className={styles.entrySub}>{[shortMoment(entry.createdAt), sub].filter(Boolean).join(' · ')}</span>
        {paid && view !== 'REVERSED' ? <Badge tone="success" icon={TONE_ICON.success}>{t('status.payout.PAID')}</Badge> : <ViewBadge view={view} />}
      </span>
    </li>
  );
}

/** Telefon kartasidagi kulrang juftliklar: yorliq, qiymat va (bo'lsa) qiymat ostidagi izoh («+ 2 rad»). */
export function Pairs({ items, columns = 2 }: { items: Array<{ label: string; value: ReactNode; sub?: string | null; tone?: 'danger' }>; columns?: 2 | 3 }) {
  return (
    <dl className={styles.pairs} data-cols={columns}>
      {items.map((item) => (
        <div key={item.label}>
          <dt>{item.label}</dt>
          <dd className={item.tone === 'danger' ? styles.negative : undefined}>{item.value}</dd>
          {item.sub ? <dd className={styles.pairSub}>{item.sub}</dd> : null}
        </div>
      ))}
    </dl>
  );
}
