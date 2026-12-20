import { Check, CircleCheck, CircleMinus, CircleX } from 'lucide-react';
import type { UseQueryResult } from '@tanstack/react-query';
import { diffTypes, money, typeCheckDiff, TYPE_ORDER } from '../../../features/financeAccounts/lib/ledgerView';
import type { AccountsOverview, AccountType, AccountTypeTotal, BalanceCheck } from '../../../features/financeAccounts/model/accountTypes';
import { Amount, Pairs, SkeletonRows } from '../../../features/financeAccounts/ui/parts';
import { accountStyles as styles, useCheckLabel } from '../../../features/financeAccounts/ui/helpers';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { visibleAccounts } from '../model/accountsList';

interface OpenWithdrawals {
  count: number;
  amount: number;
  net: number;
}

interface BalancesSummaryProps {
  overview: UseQueryResult<AccountsOverview>;
  withdrawals: UseQueryResult<OpenWithdrawals>;
  returnDays: number | null;
  refusalFee: number | null;
  phone: boolean;
  showSkeleton: boolean;
}

/**
 * «Qoldiqlar» jamlanmasi (moliya-hisoblar №221): «Har hisob qoldig‘i yozuvlar yig‘indisiga teng», kechki tekshiruv
 * belgisi, sotuvchilar puli (mavjud / ushlab turilgan / yechishga so'ralgan) va hisob turlari jadvali — backend
 * `GET /admin/finance/accounts` (`types`, `totals`, `check`). Farq bo'lsa (TC1) — sarlavha, belgi va tur qatori
 * qizil. Pilot boshi — hisob hali yo'q, tekshiruv «hali o‘tmagan».
 */
export function BalancesSummary({ overview, withdrawals, returnDays, refusalFee, phone, showSkeleton }: BalancesSummaryProps) {
  const { t } = useTranslation();
  const checkLabel = useCheckLabel();
  const data = overview.data ?? null;
  const latest = data?.check ?? null;
  const diffs = diffTypes(latest, TYPE_ORDER);
  const pilot = Boolean(data && visibleAccounts(data) === 0);
  const sellers = data?.types.find((row) => row.type === 'AFFILIATE') ?? null;
  const failed = Boolean(latest && !latest.ok);

  if (overview.isError && !overview.data) {
    return (
      <section className={styles.card} aria-labelledby="fac-sum-h">
        <div className={styles.cardTitle}><h2 id="fac-sum-h">{t('fac.types.title')}</h2></div>
        <LoadError variant="row" title={t('fac.error.title')} error={overview.error} onRetry={() => void overview.refetch()} />
      </section>
    );
  }
  if (!data) {
    return showSkeleton ? (
      <section className={styles.card} aria-labelledby="fac-sum-h">
        <div className={styles.cardTitle}><h2 id="fac-sum-h">{t('fac.types.title')}</h2></div>
        <SkeletonRows rows={6} label={t('fac.loading.types')} />
      </section>
    ) : null;
  }

  let title: string;
  if (diffs.length) title = t(diffs.length === 1 ? 'fac.sum.titleDiffOne' : 'fac.sum.titleDiff', { count: diffs.length });
  else if (failed) title = t('fac.sum.titleFailed');
  else title = t('fac.sum.title');
  const sub = pilot ? t('fac.sum.subPilot', { accounts: visibleAccounts(data) }) : t('fac.sum.sub', { accounts: visibleAccounts(data), time: tashkentClock(Date.parse(data.generatedAt)) });

  let badge;
  if (!latest) {
    badge = <><Badge tone="neutral" icon={CircleMinus} testId="fac-check-badge">{t('fac.check.badgeNone')}</Badge><span /></>;
  } else if (diffs.length || failed) {
    const parts = diffs.length
      ? diffs.map((row) => `${t(`fac.type.${row.type}`)} ${row.diff > 0 ? '+' : ''}${money(row.diff)}`).join(', ')
      : t('fac.check.journals', { journals: latest.unbalancedJournalCount, gross: latest.grossMismatchCount, amount: money(latest.diffAbsTotal) });
    badge = (
      <>
        <Badge tone="danger" icon={CircleX} testId="fac-check-badge">{diffs.length ? t('fac.check.badgeDiff', { count: diffs.length }) : t('fac.check.badgeFailed')}</Badge>
        <span>{checkLabel(latest)} · {parts}</span>
      </>
    );
  } else {
    badge = (
      <>
        <Badge tone="success" icon={CircleCheck} testId="fac-check-badge">{t('fac.check.badgeOk')}</Badge>
        <span>{t('fac.check.last', { at: checkLabel(latest) })}{latest.stale ? ` · ${t('fac.check.stale')}` : ''}</span>
      </>
    );
  }

  const open = withdrawals.data;
  const held = sellers?.hold ?? 0;
  const available = sellers?.available ?? 0;
  const statBox = pilot ? null : (
    <div className={styles.statBox}>
      <div className={styles.stats}>
        <div className={styles.stat} data-testid="fac-stat-available">
          <span className={styles.statLabel}><span className={styles.swatch} aria-hidden />{t('fac.stat.available')}</span>
          <Amount value={available} size="large" />
          <span className={styles.statSub}>{t('fac.stat.availableSub')}</span>
        </div>
        <div className={styles.stat} data-testid="fac-stat-hold">
          <span className={styles.statLabel}><span className={styles.swatch} data-tone="light" aria-hidden />{t('fac.stat.hold')}</span>
          <Amount value={held} />
          <span className={styles.statSub}>{sellers?.feeHeld ? t('fac.stat.holdFeeHeld', { amount: money(sellers.feeHeld) }) : t('fac.stat.holdSubPlain')}</span>
        </div>
        <div className={styles.stat} data-testid="fac-stat-requested">
          <span className={styles.statLabel}>{t('fac.stat.requested')}</span>
          {open ? <Amount value={open.amount} /> : withdrawals.isError ? <span className={styles.notServedInline}>{t('fac.error.short')}</span> : <span className={styles.skeleton} style={{ width: 120, height: 24 }} />}
          <span className={styles.statSub}>{open ? t('fac.stat.requestedSub', { count: open.count, net: money(open.net) }) : '\u00a0'}</span>
        </div>
      </div>
      {available + held > 0 && available >= 0 ? (
        <div className={styles.bar} role="img" aria-label={t('fac.stat.barLabel', { available: money(available), hold: money(held) })}>
          {available > 0 ? <span style={{ flex: `${available} 1 0` }} /> : null}
          {held > 0 ? <span style={{ flex: `${held} 1 0` }} /> : null}
        </div>
      ) : null}
    </div>
  );
  const clearing = data.types.find((row) => row.technical) ?? null;

  return (
    <section className={styles.card} aria-labelledby="fac-sum-h" style={{ gap: 20 }} data-testid="fac-summary">
      <div className={styles.summaryHead}>
        <div className={styles.summaryTitle}>
          <h2 id="fac-sum-h" data-tone={diffs.length || failed ? 'danger' : undefined}>{title}</h2>
          <p>{sub}</p>
        </div>
        <div className={styles.summaryCheck}>{badge}</div>
      </div>
      {statBox}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
        <p className={styles.label}>{phone ? t('fac.types.labelPhone') : pilot ? t('fac.types.labelPilot') : t('fac.types.label')}</p>
        {phone
          ? <TypeCards data={data} check={latest} checkLabel={latest ? checkLabel(latest) : ''} pilot={pilot} refusalFee={refusalFee} />
          : <TypesTable data={data} check={latest} checkLabel={latest ? checkLabel(latest, true) : ''} pilot={pilot} refusalFee={refusalFee} showCheck={!pilot} />}
      </div>
      {clearing && !pilot ? (
        <p className={styles.note} data-testid="fac-zero-sum" data-ok={data.totals.zeroSum}>
          {t('fac.types.clearing', { amount: money(clearing.balance) })}{' '}
          {data.totals.zeroSum ? t('fac.types.zeroSumOk') : <span className={styles.negative}>{t('fac.types.zeroSumBad', { amount: money(data.totals.balance) })}</span>}
        </p>
      ) : null}
      {pilot ? null : (
        <p className={styles.note}>
          {t('fac.types.explainPlain')}{' '}
          {returnDays !== null ? t('fac.types.explainReturn', { days: returnDays }) : t('fac.types.explainReturnPlain')}{' '}
          {t('fac.types.explainCheck')}
        </p>
      )}
    </section>
  );
}

/** «Har yozuv asosi»: backend tur jamida asos raqamlarini bermaydi — umumiy matn (rad to'lovi — Elchi tarifidan). */
function useBasis() {
  const { t } = useTranslation();
  return (row: AccountTypeTotal, refusalFee: number | null): string => {
    switch (row.type) {
      case 'AFFILIATE': return t('fac.basis.affiliatePlain');
      case 'WHOLESALER': return t('fac.basis.wholesalerPlain');
      case 'CALL_CENTER': return t('fac.basis.callCenterPlain');
      case 'ELCHI': return t('fac.basis.elchiPlain');
      case 'TAX': return t('fac.basis.tax', { percent: 1 });
      default: return refusalFee ? t('fac.basis.platform', { fee: money(refusalFee) }) : t('fac.basis.platformPlain');
    }
  };
}

interface TypesProps {
  data: AccountsOverview;
  check: BalanceCheck | null;
  checkLabel: string;
  pilot: boolean;
  refusalFee: number | null;
}

const orderedTypes = (data: AccountsOverview) => TYPE_ORDER.map((type) => data.types.find((row) => row.type === type)).filter((row): row is AccountTypeTotal => Boolean(row));
const holdText = (row: AccountTypeTotal) => (row.type === 'TAX' && row.hold === 0 ? '—' : money(row.hold));

function CheckCell({ check, type, checkLabel }: { check: BalanceCheck | null; type: AccountType; checkLabel: string }) {
  const diff = typeCheckDiff(check, type);
  if (!check) return <span className={styles.check}>—</span>;
  if (!diff) return <span className={styles.check}><Check aria-hidden />0</span>;
  return (
    <span className={styles.cellStack} data-align="right">
      <span className={styles.check} data-tone="danger"><CircleX aria-hidden />{diff > 0 ? '+' : ''}{money(diff)}</span>
      <span className={styles.cellSub}>{checkLabel}</span>
    </span>
  );
}

function TypesTable({ data, check, checkLabel, pilot, refusalFee, showCheck }: TypesProps & { showCheck: boolean }) {
  const { t } = useTranslation();
  const basisOf = useBasis();
  return (
    <div className={styles.scroll}>
      <table className={`${styles.table} ${styles.typesTable}`} data-testid="fac-types">
        <caption className={styles.visuallyHidden}>{pilot ? t('fac.types.captionPilot') : t('fac.types.caption')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('fac.col.type')}</th>
            <th scope="col" data-align="right">{t('fac.col.accounts')}</th>
            <th scope="col" data-align="right">{t('fac.view.HOLD')}</th>
            <th scope="col" data-align="right">{t('fac.view.AVAILABLE')}</th>
            <th scope="col" className={styles.basisCol}>{t('fac.col.basis')}</th>
            {showCheck ? <th scope="col" data-align="right" style={{ width: 150 }}>{t('fac.col.check')}</th> : null}
          </tr>
        </thead>
        <tbody>
          {orderedTypes(data).map((row) => {
            const diff = typeCheckDiff(check, row.type);
            const sub = row.ownerScoped ? (pilot || !row.accountCount ? t('fac.types.noEntries') : t('fac.types.withEntries', { count: row.accountCount })) : null;
            return (
              <tr key={row.type} data-tone={diff ? 'danger' : undefined} data-testid={`fac-type-${row.type}`}>
                <td data-wrap>
                  <span className={styles.cellStack}>
                    <strong className={`${styles.cellMain} ${diff ? styles.negative : ''}`}>{t(`fac.type.${row.type}`)}</strong>
                    {diff ? <span className={`${styles.cellSub} ${styles.negative}`}>{t('fac.types.diffNote')}</span> : null}
                    <span className={`${styles.cellSub} ${styles.compactBasis}`}>{basisOf(row, refusalFee)}</span>
                  </span>
                </td>
                <td data-align="right">
                  {sub ? (
                    <span className={styles.cellStack} data-align="right"><span className={styles.cellMain}>{row.accountCount}</span><span className={styles.cellSub}>{sub}</span></span>
                  ) : row.accountCount}
                </td>
                <td data-align="right">{holdText(row)}</td>
                <td data-align="right" data-strong>
                  {diff ? (
                    <span className={styles.cellStack} data-align="right">
                      <span className={styles.negative}>{money(row.available)}</span>
                      <span className={styles.cellSub}>{t('fac.types.entriesSum', { amount: money(row.available - diff) })}</span>
                    </span>
                  ) : <span className={row.available < 0 ? styles.negative : undefined}>{money(row.available)}</span>}
                </td>
                <td className={styles.basisCol} data-wrap><span className={styles.basis}>{basisOf(row, refusalFee)}</span></td>
                {showCheck ? <td data-align="right"><CheckCell check={check} type={row.type} checkLabel={checkLabel} /></td> : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function TypeCards({ data, check, checkLabel, pilot, refusalFee }: TypesProps) {
  const { t } = useTranslation();
  const basisOf = useBasis();
  return (
    <ul className={styles.mobileList} data-inset data-testid="fac-types">
      {orderedTypes(data).map((row) => {
        const diff = typeCheckDiff(check, row.type);
        const meta = t('fac.types.cardCount', { count: row.accountCount });
        return (
          <li key={row.type} className={styles.mobileItem} data-static data-tone={diff ? 'danger' : undefined} data-testid={`fac-type-${row.type}`}>
            <span className={styles.mobileItemHead}>
              <strong className={diff ? styles.negative : undefined}>{t(`fac.type.${row.type}`)}</strong>
              {pilot ? null : diff ? (
                <span className={styles.cellStack} data-align="right">
                  <span className={styles.check} data-tone="danger"><CircleX aria-hidden />{diff > 0 ? '+' : ''}{money(diff)}</span>
                  <span className={styles.cellSub}>{t('fac.types.diffNoteShort', { at: checkLabel })}</span>
                </span>
              ) : <CheckCell check={check} type={row.type} checkLabel={checkLabel} />}
            </span>
            <Pairs items={[
              { label: t('fac.view.HOLD'), value: holdText(row) },
              { label: t('fac.view.AVAILABLE'), value: diff ? <>{money(row.available)} <span className={styles.cellSub}>{t('fac.types.entriesSum', { amount: money(row.available - diff) })}</span></> : money(row.available), tone: row.available < 0 || diff ? 'danger' : undefined },
            ]} />
            <span className={styles.mobileMeta}>{meta}</span>
            <span className={styles.mobileMeta}>{basisOf(row, refusalFee)}</span>
          </li>
        );
      })}
    </ul>
  );
}
