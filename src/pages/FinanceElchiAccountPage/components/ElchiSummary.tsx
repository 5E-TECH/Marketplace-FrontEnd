import { Check, CircleAlert, History, Hourglass, Info, TriangleAlert } from 'lucide-react';
import { useDayProblemsQuery } from '../../../features/financeReconciliation/api/reconciliationQueries';
import { shortDay, fullDay } from '../../../features/financeReconciliation/lib/reconView';
import type { AwaitingDay, RemittanceDay, TariffNote } from '../../../features/financeReconciliation/model/reconciliationTypes';
import { money, signedMoney } from '../../../features/financeAccounts/lib/ledgerView';
import { elchiAccountLines, lastTransfer, missedDay, openDiff, todayTransfer, type LateParcel } from '../../../features/financeAccounts/lib/elchiView';
import type { AgeBucket, ElchiAwaiting, ElchiBalance, ElchiLedgerBridge, MoneyCount } from '../../../features/financeAccounts/model/accountTypes';
import { Amount, Pairs, SkeletonRows } from '../../../features/financeAccounts/ui/parts';
import { accountStyles as styles } from '../../../features/financeAccounts/ui/helpers';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { TONE_ICON } from '../../../shared/ui/StatusBadge/statusConfig';

/**
 * Kechikkan ogohlantirishi (holatlar «Kechikkan — 16.01»): Elchi N kundan beri X so'm o'tkazmagan, qaysi buyurtmalar
 * (qisman o'tkazmada — qoldig'i) va nima qilish kerak.
 */
export function LateBanner({ late, parcels }: { late: MoneyCount; parcels: readonly LateParcel[] }) {
  const { t } = useTranslation();
  const days = Math.max(3, ...parcels.map((row) => row.days));
  const list = parcels.map((row) => t(row.partial ? 'fac.elchi.late.partial' : 'fac.elchi.late.whole', { order: row.orderNumber, amount: money(row.remaining) }));
  return (
    <div className={styles.banner} role="alert" data-testid="fac-elchi-late">
      <TriangleAlert aria-hidden />
      <p>
        <strong>{t('fac.elchi.late.title', { days, amount: money(late.amount) })}</strong>{' '}
        {list.length ? `${joinList(list, t('fac.and'))}. ` : null}
        {t('fac.elchi.late.text')}
      </p>
    </div>
  );
}

function joinList(items: readonly string[], and: string): string {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} ${and} ${items[items.length - 1]}`;
}

interface StatsProps {
  today: string;
  awaiting: ElchiAwaiting | null;
  error: boolean;
  days: readonly RemittanceDay[];
  awaitingDays: readonly AwaitingDay[];
  late: MoneyCount | null | undefined;
  loading: boolean;
}

/**
 * To'rtta raqam (moliya-elchi-hisobi №220): Elchi'dan kutilayotgan pul (backend `elchi-account.awaiting`), bugungi
 * (yoki oxirgi) o'tkazma, kechikkan va sverka farqi (FE-19 kunlari).
 */
export function StatCards({ today, awaiting, error, days, awaitingDays, late, loading }: StatsProps) {
  const { t } = useTranslation();
  const diff = openDiff(days);
  const single = diff.days.length === 1 && diff.days[0].diffCount === 1 ? diff.days[0] : null;
  const problem = useDayProblemsQuery(single?.day ?? '', 'DIFF', Boolean(single)).data?.items[0] ?? null;
  const transfer = todayTransfer(days, awaitingDays, today);
  const missed = missedDay(awaitingDays);
  const last = lastTransfer(days);
  const empty = !days.length && !awaitingDays.length && !awaiting?.count;

  if (loading) {
    return (
      <div className={styles.statCards} aria-busy>
        {[0, 1, 2, 3].map((index) => <div key={index} className={styles.statCard}><span className={styles.skeleton} style={{ width: '60%' }} /><span className={styles.skeleton} style={{ width: '80%', height: 28 }} /></div>)}
      </div>
    );
  }

  let first;
  if (awaiting) {
    first = (
      <>
        <Amount value={awaiting.amount} size="large" testId="fac-elchi-at" />
        <span className={styles.statSub}>{awaiting.count ? t('fac.elchi.stat.parcelsOnly', { count: awaiting.count }) : t('fac.elchi.stat.noParcels')}</span>
        {awaiting.notYetDue.count ? <span className={styles.statSub} data-testid="fac-elchi-not-due">{t('fac.elchi.stat.notYetDue', { count: awaiting.notYetDue.count, amount: money(awaiting.notYetDue.amount) })}</span> : null}
      </>
    );
  } else {
    first = <span className={styles.statValue}>{error ? t('fac.error.short') : '—'}</span>;
  }

  let second;
  if (missed) {
    second = (
      <div className={styles.statCard} data-testid="fac-elchi-transfer">
        <span className={styles.statLabel}>{t('fac.elchi.stat.last')}</span>
        <span className={styles.statValue}>{last ? shortDay(last.day) : '—'}</span>
        {last?.transferAt ? <span className={styles.statSub}>{`${tashkentClock(Date.parse(last.transferAt))} · ${money(last.elchiTotal)} ${t('fac.som')}`}</span> : null}
        <span className={styles.statSub}>{t('fac.elchi.stat.missed', { day: shortDay(missed.day) })}</span>
      </div>
    );
  } else if (transfer?.kind === 'arrived') {
    second = (
      <div className={styles.statCard} data-testid="fac-elchi-transfer">
        <span className={styles.statLabel}>{t('fac.elchi.stat.today', { day: shortDay(today) })}</span>
        <Amount value={transfer.data.elchiTotal} size="large" />
        <span className={styles.statSub}>{t('fac.elchi.stat.arrived', { time: tashkentClock(Date.parse(transfer.data.transferAt ?? '')) })}</span>
        <span className={styles.statSub}>{t('fac.elchi.stat.orders', { count: transfer.data.orders })}</span>
      </div>
    );
  } else if (transfer) {
    second = (
      <div className={styles.statCard} data-testid="fac-elchi-transfer">
        <span className={styles.statLabel}>{t('fac.elchi.stat.today', { day: shortDay(today) })}</span>
        <Amount value={transfer.data.expectedTotal} size="large" />
        <span className={styles.statSub}>{t('fac.elchi.stat.waiting', { day: shortDay(transfer.data.finishedOn) })}</span>
        <span className={styles.statSub}>{t('fac.elchi.stat.split', { delivered: transfer.data.delivered, refused: transfer.data.refused })}</span>
      </div>
    );
  } else {
    second = (
      <div className={styles.statCard} data-testid="fac-elchi-transfer">
        <span className={styles.statLabel}>{t('fac.elchi.stat.todayPlain')}</span>
        <span className={styles.statValue}>—</span>
        <span className={styles.statSub}>{t('fac.elchi.stat.noTransfer')}</span>
      </div>
    );
  }

  const lateCount = late?.count ?? 0;
  return (
    <div className={styles.statCards}>
      <div className={styles.statCard} data-testid="fac-elchi-stat-at">
        <span className={styles.statLabel}>{t('fac.elchi.stat.at')}</span>
        {first}
      </div>
      {second}
      <div className={styles.statCard} data-tone={lateCount ? 'danger' : undefined} data-testid="fac-elchi-stat-late">
        <span className={styles.statLabel}>{t('fac.elchi.stat.late')}</span>
        <span className={styles.statValue} data-tone={lateCount ? 'danger' : undefined}>
          {late ? lateCount : '—'}<span className={styles.unit}>{'\u00a0'}{t('fac.elchi.parcel')}</span>
        </span>
        <span className={styles.statSub}>{lateCount ? t('fac.elchi.stat.lateSome', { amount: money(late?.amount ?? 0) }) : empty ? '—' : t('fac.elchi.stat.lateNone')}</span>
        {lateCount || empty ? null : <span className={styles.statSub}>{t('fac.elchi.stat.usual')}</span>}
      </div>
      <div className={styles.statCard} data-testid="fac-elchi-stat-diff">
        <span className={styles.statLabel}>{t('fac.elchi.stat.diff')}</span>
        <Amount value={diff.amount} size="large" tone={diff.amount ? 'danger' : undefined} />
        <span className={styles.statSub}>
          {empty ? t('fac.elchi.stat.noSverka')
            : diff.days.length === 0 ? t('fac.elchi.stat.noDiff')
              : single ? t('fac.elchi.stat.diffOne', { day: shortDay(single.day), order: problem?.orderNumber ?? (problem ? leadNumber(problem.orderId) : '…') })
                : t('fac.elchi.stat.diffMany', { days: diff.days.map((day) => shortDay(day.day)).join(', ') })}
        </span>
        {diff.amount ? <span className={styles.statSub}>{t('fac.elchi.stat.target')}</span> : null}
      </div>
    </div>
  );
}

interface AgeProps {
  awaiting: ElchiAwaiting | null;
  ledger: ElchiLedgerBridge | null;
  asOf: string | null;
  tariff: TariffNote | undefined;
  example: RemittanceDay | null;
  phone: boolean;
}

/**
 * «Yoshi bo'yicha» (backend `awaiting.buckets`): yetkazilganiga 0–2, 3–7, 8+ kun — posilkalar va Elchi'dan
 * kutilayotgan qoldiq; 3 kundan oshgani — kechikkan. Pastda ledger ko'prigi (mijoz puli HOLD − yashirin yetkazish =
 * kutilayotgan, izohlanmagan 0), Elchi tarifi (haqiqiy `pricing/elchi-tariffs`) va izoh.
 */
export function AgeCard({ awaiting, ledger, asOf, tariff, example, phone }: AgeProps) {
  const { t } = useTranslation();
  const list = awaiting?.buckets ?? [];
  const clock = asOf ? tashkentClock(Date.parse(asOf)) : tashkentClock();
  const visible = list.filter((row) => row.amount !== 0);
  const ageLabel = (row: AgeBucket) => (row.maxDays === null ? t('fac.elchi.age.plus', { min: row.minDays }) : t('fac.elchi.age.range', { min: row.minDays, max: row.maxDays }));
  const badge = (row: AgeBucket) => {
    if (!row.count) return <span className={styles.check}><Check aria-hidden />{t('fac.elchi.age.none')}</span>;
    return row.late
      ? <Badge tone="danger" icon={TONE_ICON.danger}>{t('frc.state.LATE')}</Badge>
      : <Badge tone="warning" icon={TONE_ICON.warning}>{t('frc.state.PENDING')}</Badge>;
  };
  const sub = (row: AgeBucket) => (row.late ? t('fac.elchi.age.lateSub') : t('fac.elchi.age.pendingSub'));

  let table;
  if (phone) {
    table = (
      <ul className={styles.mobileList} data-testid="fac-elchi-age">
        {list.map((row) => (
          <li key={row.bucket} className={styles.mobileItem} data-static data-testid={`fac-elchi-age-${row.bucket}`}>
            <span className={styles.mobileItemHead}><strong>{ageLabel(row)}</strong>{badge(row)}</span>
            <span className={styles.mobileMeta}>{sub(row)}</span>
            <Pairs items={[
              { label: t('fac.elchi.col.parcels'), value: String(row.count) },
              { label: t('fac.elchi.col.remaining'), value: money(row.amount) },
            ]} />
          </li>
        ))}
        <li className={styles.mobileTotal}>
          <strong>{t('fac.total')}</strong>
          <span className={styles.visuallyHidden} data-testid="fac-elchi-age-total">{money(awaiting?.amount ?? 0)}</span>
          <Pairs items={[
            { label: t('fac.elchi.col.parcels'), value: String(awaiting?.count ?? 0) },
            { label: t('fac.elchi.col.remaining'), value: money(awaiting?.amount ?? 0) },
          ]} />
        </li>
      </ul>
    );
  } else {
    table = (
      <div className={styles.scroll}>
        <table className={`${styles.table} ${styles.ageTable}`} data-testid="fac-elchi-age">
          <caption className={styles.visuallyHidden}>{t('fac.elchi.age.caption')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('fac.elchi.col.age')}</th>
              <th scope="col" data-align="right">{t('fac.elchi.col.parcels')}</th>
              <th scope="col" data-align="right">{t('fac.elchi.col.remaining')}</th>
              <th scope="col">{t('fac.elchi.col.state')}</th>
            </tr>
          </thead>
          <tbody>
            {list.map((row) => (
              <tr key={row.bucket} data-testid={`fac-elchi-age-${row.bucket}`} data-tone={row.late && row.count ? 'danger' : undefined}>
                <td><span className={styles.cellStack}><span className={styles.cellMain}>{ageLabel(row)}</span><span className={styles.cellSub}>{sub(row)}</span></span></td>
                <td data-align="right">{row.count}</td>
                <td data-align="right" data-strong>{money(row.amount)}</td>
                <td>{badge(row)}</td>
              </tr>
            ))}
            <tr data-total>
              <td><strong>{t('fac.total')}</strong></td>
              <td data-align="right"><strong>{awaiting?.count ?? 0}</strong></td>
              <td data-align="right"><strong data-testid="fac-elchi-age-total">{money(awaiting?.amount ?? 0)}</strong></td>
              <td />
            </tr>
          </tbody>
        </table>
      </div>
    );
  }

  const extraKg = tariff?.perExtraKg;
  const doorExtra = tariff?.door != null && tariff.center != null ? tariff.door - tariff.center : null;
  return (
    <section className={styles.card} aria-labelledby="fac-age-h" data-testid="fac-elchi-age-card">
      <div className={styles.cardHead}>
        <div className={styles.cardTitle}>
          <h2 id="fac-age-h">{t('fac.elchi.age.title')}</h2>
          <span>{t('fac.elchi.age.sub', { time: clock })}</span>
        </div>
      </div>
      {visible.length ? (
        <div>
          <div className={styles.bar} aria-hidden>
            {visible.map((row) => <span key={row.bucket} style={{ flex: `${Math.max(row.amount, 1)} 1 0` }} />)}
          </div>
          <div className={styles.legend} style={{ marginTop: 8 }}>
            {visible.map((row, index) => (
              <span key={row.bucket}><span className={styles.swatch} data-tone={index ? 'light' : undefined} />{`${ageLabel(row)} — ${money(row.amount)} ${t('fac.som')}`}</span>
            ))}
          </div>
        </div>
      ) : null}
      {awaiting && awaiting.late.count > 0 ? (
        <p className={styles.noteIcon} data-tone="danger"><CircleAlert aria-hidden /><span>{t('fac.elchi.age.olderWarn', { amount: money(awaiting.late.amount) })}</span></p>
      ) : null}
      {table}
      {ledger ? (
        <p className={styles.noteIcon} data-tone={ledger.unexplained ? 'danger' : undefined} data-testid="fac-elchi-bridge">
          {ledger.unexplained ? <CircleAlert aria-hidden /> : <Check aria-hidden />}
          <span>
            {t('fac.elchi.bridge.text', { cod: money(ledger.codHold), hidden: money(ledger.hiddenDeliveryHold), expected: money(ledger.expected) })}{' '}
            {ledger.unexplained ? t('fac.elchi.bridge.bad', { amount: money(ledger.unexplained) }) : t('fac.elchi.bridge.ok')}
          </span>
        </p>
      ) : null}
      {tariff && tariff.center != null ? (
        <div className={styles.tariff} data-layout={phone ? 'list' : undefined} data-testid="fac-elchi-tariff">
          <strong>{tariff.effectiveFrom ? t('fac.elchi.tariff.titleFrom', { day: fullDay(tariff.effectiveFrom.slice(0, 10)) }) : t('fac.elchi.tariff.title')}</strong>
          <span>{t('fac.elchi.tariff.center', { kg: (tariff.baseWeightGrams ?? 3000) / 1000 })}<i> — </i><b>{money(tariff.center)}</b></span>
          {extraKg != null ? <span>{t('fac.elchi.tariff.extraKg')}<i> — </i><b>+{money(extraKg)}</b></span> : null}
          {doorExtra != null ? <span>{t('fac.elchi.tariff.door')}<i> — </i><b>+{money(doorExtra)}</b></span> : null}
          {tariff.refusalFee != null ? <span>{t('fac.elchi.tariff.refusal')}<i> — </i><b>{money(tariff.refusalFee)}</b></span> : null}
        </div>
      ) : null}
      <p className={styles.noteIcon}>
        <Hourglass aria-hidden />
        <span>
          {t('fac.elchi.age.note')}
          {example?.transferAt ? ` ${t('fac.elchi.age.example', { from: shortDay(addDay(example.day, -1)), to: shortDay(example.day), time: tashkentClock(Date.parse(example.transferAt)) })}` : ''}
        </span>
      </p>
    </section>
  );
}

function addDay(day: string, delta: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

interface AccountProps {
  balance: ElchiBalance | null;
  /** So'rov xatosi (bo'lsa — «Ma’lumot kelmadi» va «Qayta urinish»). */
  error: unknown;
  onRetry: () => void;
  loading: boolean;
  lastFee: { day: string; amount: number } | null;
  onEntries: () => void;
}

/**
 * ELCHI hisobi (backend `elchi-account.balance`): ushlab turilgan (yashirin yetkazish va rad to'lovlari — buyurtmalar
 * soni bilan), mavjud, har buyurtmaga, kimga o'tadi. Elchi o'tkazgach har buyurtmaning yashirin qismi «Elchi ushlab
 * qoldi» yozuvi bilan hisobdan chiqadi — mavjud 0 atrofida turadi.
 */
export function ElchiAccountCard({ balance, error, onRetry, loading, lastFee, onEntries }: AccountProps) {
  const { t } = useTranslation();
  const lines = balance ? elchiAccountLines(balance) : null;
  let body;
  if (balance && lines) {
    body = (
      <>
        <div className={styles.stat}>
          <span className={styles.statLabel}>{t('fac.view.HOLD')}</span>
          <Amount value={balance.hold} size="large" testId="fac-elchi-account-hold" />
          <span className={styles.statSub}>
            {[
              lines.hidden.orders ? t('fac.elchi.account.hidden', { count: lines.hidden.orders, amount: money(lines.perOrder ?? 0) }) : null,
              lines.refusal.orders ? t('fac.elchi.account.refusalTotal', { count: lines.refusal.orders, amount: money(lines.refusal.amount) }) : null,
            ].filter(Boolean).join(' + ') || t('fac.elchi.account.none')}
          </span>
        </div>
        <dl className={styles.kv}>
          <div><dt>{t('fac.view.AVAILABLE')}</dt><dd className={balance.available < 0 ? styles.negative : undefined} data-testid="fac-elchi-account-available">{signedMoney(balance.available).replace(/^\+/, '')} {t('fac.som')}</dd></div>
          <div><dt>{t('fac.elchi.account.perOrder')}</dt><dd>{lines.perOrder != null ? `${money(lines.perOrder)} ${t('fac.som')}` : '—'}</dd></div>
          <div><dt>{t('fac.elchi.account.to')}</dt><dd>{t('fac.elchi.account.toElchi')}</dd></div>
        </dl>
        {balance.ok ? null : <p className={styles.negative} data-testid="fac-elchi-account-bad">{t('fac.elchi.account.bad')}</p>}
      </>
    );
  } else if (error) {
    body = <LoadError variant="row" title={t('fac.error.title')} error={error} onRetry={onRetry} />;
  } else {
    body = loading ? <SkeletonRows rows={3} label={t('fac.loading.elchi')} /> : null;
  }
  return (
    <section className={`${styles.card} ${styles.elchiCard}`} aria-labelledby="fac-elchi-acc-h" data-testid="fac-elchi-account">
      <div className={styles.cardHead}>
        <div className={styles.cardTitle}>
          <h2 id="fac-elchi-acc-h">{t('fac.elchi.account.title')}</h2>
          <span>{t('fac.elchi.account.sub')}</span>
        </div>
      </div>
      <div className={styles.elchiSplit}>
        <div className={styles.elchiSide}>{body}</div>
        <div className={styles.elchiSide}>
          <p className={styles.noteIcon}><Info aria-hidden /><span>{t('fac.elchi.account.note')}{lastFee ? ` ${t('fac.elchi.account.kept', { day: shortDay(lastFee.day), amount: money(lastFee.amount) })}` : ''}</span></p>
          <p className={styles.noteIcon}><Info aria-hidden /><span>{t('fac.elchi.account.closing')}</span></p>
          {balance ? (
            <div className={styles.cardAction}>
              <button type="button" className={styles.button} data-size="small" onClick={onEntries} data-testid="fac-elchi-entries"><History aria-hidden />{t('fac.diff.open')}</button>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
