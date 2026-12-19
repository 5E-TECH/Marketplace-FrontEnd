import { Check, CircleAlert, History, Hourglass, Info, TriangleAlert } from 'lucide-react';
import { useDayProblemsQuery } from '../../../features/financeReconciliation/api/reconciliationQueries';
import { shortDay, fullDay } from '../../../features/financeReconciliation/lib/reconView';
import type { AwaitingDay, LateSummary, RemittanceDay, TariffNote } from '../../../features/financeReconciliation/model/reconciliationTypes';
import { ageTotal, money, moneyOrDash, signedMoney } from '../../../features/financeAccounts/lib/ledgerView';
import { lastTransfer, missedDay, openDiff, todayTransfer, type LateParcel } from '../../../features/financeAccounts/lib/elchiView';
import type { AgeBucket, ElchiAccount } from '../../../features/financeAccounts/model/accountTypes';
import { Amount, NotServed, Pairs, SkeletonRows } from '../../../features/financeAccounts/ui/parts';
import { accountStyles as styles } from '../../../features/financeAccounts/ui/helpers';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { TONE_ICON } from '../../../shared/ui/StatusBadge/statusConfig';

type AtElchi = ElchiAccount['atElchi'] & { partial?: number };

/**
 * Kechikkan ogohlantirishi (holatlar «Kechikkan — 16.01»): Elchi N kundan beri X so'm o'tkazmagan, qaysi buyurtmalar
 * (qisman o'tkazmada — qoldig'i) va nima qilish kerak.
 */
export function LateBanner({ late, parcels }: { late: LateSummary; parcels: readonly LateParcel[] }) {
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
  atElchi: AtElchi | null;
  derived: boolean;
  atElchiMissing: boolean;
  days: readonly RemittanceDay[];
  awaiting: readonly AwaitingDay[];
  late: LateSummary | null | undefined;
  loading: boolean;
}

/**
 * To'rtta raqam (moliya-elchi-hisobi №220): Elchi'da turgan pul, bugungi (yoki oxirgi) o'tkazma, kechikkan va sverka
 * farqi. Bugungi o'tkazma, kechikkan va farq — haqiqiy FE-19 ma'lumotidan; «Elchi’da turgan pul» — taklif javobi,
 * bo'lmasa kutilayotgan kunlardan (bugun yakunlanganlari kirmaydi — izohda aytiladi).
 */
export function StatCards({ today, atElchi, derived, atElchiMissing, days, awaiting, late, loading }: StatsProps) {
  const { t } = useTranslation();
  const diff = openDiff(days);
  const single = diff.days.length === 1 && diff.days[0].diffCount === 1 ? diff.days[0] : null;
  const problem = useDayProblemsQuery(single?.day ?? '', 'DIFF', Boolean(single)).data?.items[0] ?? null;
  const transfer = todayTransfer(days, awaiting, today);
  const missed = missedDay(awaiting);
  const last = lastTransfer(days);
  const empty = !days.length && !awaiting.length;

  if (loading) {
    return (
      <div className={styles.statCards} aria-busy>
        {[0, 1, 2, 3].map((index) => <div key={index} className={styles.statCard}><span className={styles.skeleton} style={{ width: '60%' }} /><span className={styles.skeleton} style={{ width: '80%', height: 28 }} /></div>)}
      </div>
    );
  }

  let first;
  if (atElchi) {
    first = (
      <>
        <Amount value={atElchi.amount} size="large" testId="fac-elchi-at" />
        <span className={styles.statSub}>
          {atElchi.parcels ? t('fac.elchi.stat.parcels', { count: atElchi.parcels, delivered: atElchi.delivered, refused: atElchi.refused }) : t('fac.elchi.stat.noParcels')}
        </span>
        {/* Formula faqat raqamlar mos kelsa: haqiqiy `awaiting` da fakt yo'q kunlar bo'lsa (null → 0) yig'indi chiqmaydi. */}
        {atElchi.parcels && !atElchi.partial && atElchi.collected - atElchi.elchiFee - atElchi.refusalFee === atElchi.amount ? (
          <span className={styles.statSub}>{`${money(atElchi.collected)} − ${money(atElchi.elchiFee)} − ${money(atElchi.refusalFee)}`}</span>
        ) : null}
        {atElchi.partial ? <span className={styles.statSub}>{t('fac.elchi.stat.partial', { amount: money(atElchi.partial) })}</span> : null}
        {derived ? <span className={styles.statSub} data-testid="fac-elchi-at-derived">{t('fac.elchi.stat.todayMissing')}</span> : null}
      </>
    );
  } else {
    first = atElchiMissing ? <NotServed text={t('fac.notServed.elchi')} /> : <span className={styles.statValue}>—</span>;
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
  rows: AgeBucket[] | null;
  todayMissing: boolean;
  today: string;
  asOf: string | null;
  tariff: TariffNote | undefined;
  example: RemittanceDay | null;
  phone: boolean;
}

/**
 * «Yoshi bo'yicha»: bugun, kecha, 2 kun va ko'p — posilkalar, yig'ilgan, Elchi haqi, rad to'lovi, kutiladi; Elchi
 * tarifi qatori (haqiqiy `pricing/elchi-tariffs`) va izoh. Taklif javobi yo'q bo'lsa — kutilayotgan kunlardan, bugungi
 * qator «server hali bermaydi».
 */
export function AgeCard({ rows, todayMissing, today, asOf, tariff, example, phone }: AgeProps) {
  const { t } = useTranslation();
  const list = rows ?? [];
  const total = ageTotal(list);
  const clock = asOf ? tashkentClock(Date.parse(asOf)) : tashkentClock();
  const visible = list.filter((row) => row.bucket < 2 && row.expected !== 0);
  const older = list.find((row) => row.bucket === 2);

  const dayCell = (row: AgeBucket) => {
    if (row.bucket === 0) return { main: t('fac.elchi.age.today', { day: shortDay(row.finishedOn) }), sub: t('fac.elchi.age.todaySub', { time: clock }) };
    if (row.bucket === 1) return { main: shortDay(row.finishedOn), sub: t('fac.elchi.age.oneDay') };
    return { main: t('fac.elchi.age.older', { day: shortDay(row.finishedOn) }), sub: t('fac.elchi.age.olderSub') };
  };
  const badge = (row: AgeBucket) => {
    if (row.bucket === 2) {
      return row.delivered + row.refused
        ? <Badge tone="danger" icon={TONE_ICON.danger}>{t('frc.state.LATE')}</Badge>
        : <span className={styles.check}><Check aria-hidden />{t('fac.elchi.age.noLate')}</span>;
    }
    return <Badge tone="warning" icon={TONE_ICON.warning}>{t('frc.state.PENDING')}</Badge>;
  };
  const stateSub = (row: AgeBucket) => (row.bucket === 2 ? null : row.bucket === 0 ? t('fac.elchi.age.next') : t('fac.elchi.age.todayTransfer'));
  const state = (row: AgeBucket) => {
    const sub = stateSub(row);
    return sub ? <span className={styles.cellStack}>{badge(row)}<span className={styles.cellSub}>{sub}</span></span> : badge(row);
  };
  const refusedSub = (count: number) => (count ? t('fac.elchi.age.refused', { count }) : null);
  const refusalSub = (amount: number) => (amount ? t('fac.elchi.age.refusal', { amount: money(amount) }) : null);
  const mobilePairs = (row: Pick<AgeBucket, 'delivered' | 'refused' | 'collected' | 'elchiFee' | 'refusalFee' | 'expected'>, full: boolean) => [
    { label: t('fac.elchi.col.parcels'), value: String(row.delivered), sub: refusedSub(row.refused) },
    ...(full || row.collected !== 0 ? [{ label: t('fac.elchi.col.collected'), value: moneyOrDash(row.collected) }] : []),
    ...(full || row.elchiFee !== 0 || row.refusalFee ? [{ label: t('fac.elchi.col.feeOnly'), value: moneyOrDash(row.elchiFee), sub: refusalSub(row.refusalFee) }] : []),
    { label: t('fac.elchi.col.expected'), value: money(row.expected) },
  ];
  const counts = (row: Pick<AgeBucket, 'delivered' | 'refused'>) => ({ main: String(row.delivered), sub: row.refused ? t('fac.elchi.age.refused', { count: row.refused }) : null });

  let table;
  if (phone) {
    table = (
      <ul className={styles.mobileList} data-testid="fac-elchi-age">
        {list.map((row) => {
          const day = dayCell(row);
          return (
            <li key={row.bucket} className={styles.mobileItem} data-static data-testid={`fac-elchi-age-${row.bucket}`}>
              <span className={styles.mobileItemHead}><strong>{day.main}</strong>{badge(row)}</span>
              <span className={styles.mobileMeta}>{[day.sub, stateSub(row)].filter(Boolean).join(' · ')}</span>
              <Pairs items={mobilePairs(row, false)} />
            </li>
          );
        })}
        {todayMissing ? <li><NotServed text={t('fac.notServed.elchiToday')} /></li> : null}
        <li className={styles.mobileTotal}>
          <strong>{t('fac.total')}</strong>
          <span className={styles.visuallyHidden} data-testid="fac-elchi-age-total">{money(total.expected)}</span>
          <Pairs items={mobilePairs(total, true)} />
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
              <th scope="col">{t('fac.elchi.col.finishedOn')}</th>
              <th scope="col" data-align="right">{t('fac.elchi.col.parcels')}</th>
              <th scope="col" data-align="right">{t('fac.elchi.col.collected')}</th>
              <th scope="col" data-align="right">{t('fac.elchi.col.fee')}</th>
              <th scope="col" data-align="right">{t('fac.elchi.col.expected')}</th>
              <th scope="col">{t('fac.elchi.col.state')}</th>
            </tr>
          </thead>
          <tbody>
            {todayMissing ? (
              <tr>
                <td><span className={styles.cellStack}><span className={styles.cellMain}>{t('fac.elchi.age.today', { day: shortDay(today) })}</span><span className={styles.cellSub}>{t('fac.elchi.age.todaySub', { time: clock })}</span></span></td>
                <td colSpan={5}><NotServed text={t('fac.notServed.elchiToday')} /></td>
              </tr>
            ) : null}
            {list.map((row) => {
              const day = dayCell(row);
              const count = counts(row);
              const empty = row.delivered + row.refused === 0;
              return (
                <tr key={row.bucket} data-testid={`fac-elchi-age-${row.bucket}`}>
                  <td><span className={styles.cellStack}><span className={styles.cellMain}>{day.main}</span><span className={styles.cellSub}>{day.sub}</span></span></td>
                  <td data-align="right"><span className={styles.cellStack} data-align="right"><span className={styles.cellMain}>{count.main}</span>{count.sub ? <span className={styles.cellSub}>{count.sub}</span> : null}</span></td>
                  <td data-align="right">{empty || row.collected == null ? <span className={styles.cellSub}>—</span> : money(row.collected)}</td>
                  <td data-align="right">
                    {empty ? <span className={styles.cellSub}>—</span> : (
                      <span className={styles.cellStack} data-align="right"><span>{moneyOrDash(row.elchiFee)}</span>{row.refusalFee ? <span className={styles.cellSub}>{t('fac.elchi.age.refusal', { amount: money(row.refusalFee) })}</span> : null}</span>
                    )}
                  </td>
                  <td data-align="right" data-strong>{money(row.expected)}</td>
                  <td>{state(row)}</td>
                </tr>
              );
            })}
            <tr data-total>
              <td><strong>{t('fac.total')}</strong></td>
              <td data-align="right"><span className={styles.cellStack} data-align="right"><strong>{total.delivered}</strong>{total.refused ? <span className={styles.cellSub}>{t('fac.elchi.age.refused', { count: total.refused })}</span> : null}</span></td>
              <td data-align="right"><strong>{moneyOrDash(total.collected)}</strong></td>
              <td data-align="right"><span className={styles.cellStack} data-align="right"><strong>{moneyOrDash(total.elchiFee)}</strong>{total.refusalFee ? <span className={styles.cellSub}>{t('fac.elchi.age.refusal', { amount: money(total.refusalFee) })}</span> : null}</span></td>
              <td data-align="right"><strong data-testid="fac-elchi-age-total">{money(total.expected)}</strong></td>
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
            {visible.map((row) => <span key={row.bucket} style={{ flex: `${Math.max(row.expected, 1)} 1 0` }} />)}
          </div>
          <div className={styles.legend} style={{ marginTop: 8 }}>
            {visible.map((row, index) => (
              <span key={row.bucket}><span className={styles.swatch} data-tone={index ? 'light' : undefined} />{`${shortDay(row.finishedOn)} — ${money(row.expected)} ${t('fac.som')}`}</span>
            ))}
          </div>
        </div>
      ) : null}
      {older && older.delivered + older.refused > 0 ? (
        <p className={styles.noteIcon} data-tone="danger"><CircleAlert aria-hidden /><span>{t('fac.elchi.age.olderWarn', { amount: money(older.expected) })}</span></p>
      ) : null}
      {table}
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
  account: ElchiAccount['account'] | null;
  missing: boolean;
  loading: boolean;
  lastFee: { day: string; amount: number } | null;
  onEntries: () => void;
}

/**
 * ELCHI hisobi (yashirilgan yetkazish puli): ushlab turilgan (yashirilgan qism va rad to'lovlari), mavjud, har
 * buyurtmaga, kimga o'tadi. Backend qoidasi: Elchi o'tkazgach har buyurtmaning yashirilgan qismi «Elchi ushlab qoldi»
 * yozuvi bilan hisobdan chiqadi — mavjud 0 atrofida turadi.
 */
export function ElchiAccountCard({ account, missing, loading, lastFee, onEntries }: AccountProps) {
  const { t } = useTranslation();
  let body;
  if (account) {
    body = (
      <>
        <div className={styles.stat}>
          <span className={styles.statLabel}>{t('fac.view.HOLD')}</span>
          <Amount value={account.hold} size="large" testId="fac-elchi-account-hold" />
          <span className={styles.statSub}>
            {[
              account.hiddenOrders ? t('fac.elchi.account.hidden', { count: account.hiddenOrders, amount: money(account.hiddenAmount / account.hiddenOrders) }) : null,
              account.refusalOrders ? t('fac.elchi.account.refusal', { count: account.refusalOrders, amount: money(account.refusalAmount / account.refusalOrders) }) : null,
            ].filter(Boolean).join(' + ') || t('fac.elchi.account.none')}
          </span>
        </div>
        <dl className={styles.kv}>
          <div><dt>{t('fac.view.AVAILABLE')}</dt><dd className={account.available < 0 ? styles.negative : undefined} data-testid="fac-elchi-account-available">{signedMoney(account.available).replace(/^\+/, '')} {t('fac.som')}</dd></div>
          <div><dt>{t('fac.elchi.account.perOrder')}</dt><dd>{account.perOrder != null ? `${money(account.perOrder)} ${t('fac.som')}` : '—'}</dd></div>
          <div><dt>{t('fac.elchi.account.to')}</dt><dd>{t('fac.elchi.account.toElchi')}</dd></div>
        </dl>
      </>
    );
  } else if (missing) {
    body = <NotServed text={t('fac.notServed.elchiAccount')} testId="fac-elchi-account-missing" />;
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
          {account ? (
            <div className={styles.cardAction}>
              <button type="button" className={styles.button} data-size="small" onClick={onEntries} data-testid="fac-elchi-entries"><History aria-hidden />{t('fac.diff.open')}</button>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
