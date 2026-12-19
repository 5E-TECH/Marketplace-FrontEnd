import { Check, CircleCheck, CircleMinus, CircleX } from 'lucide-react';
import type { UseQueryResult } from '@tanstack/react-query';
import { diffTypes, money, typeCheckDiff, TYPE_ORDER } from '../../../features/financeAccounts/lib/ledgerView';
import type { AccountsSummary, AccountType, AccountTypeSummary, BalanceCheck, Served } from '../../../features/financeAccounts/model/accountTypes';
import { Amount, NotServed, Pairs, SkeletonRows } from '../../../features/financeAccounts/ui/parts';
import { isMissing, accountStyles as styles, useCheckLabel } from '../../../features/financeAccounts/ui/helpers';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';

interface OpenWithdrawals {
  count: number;
  amount: number;
  net: number;
}

interface BalancesSummaryProps {
  summary: UseQueryResult<Served<AccountsSummary>>;
  check: UseQueryResult<Served<BalanceCheck | null>>;
  withdrawals: UseQueryResult<OpenWithdrawals>;
  returnDays: number | null;
  refusalFee: number | null;
  phone: boolean;
  showSkeleton: boolean;
}

/**
 * «Qoldiqlar» jamlanmasi (moliya-hisoblar №221): «Har hisob qoldig‘i yozuvlar yig‘indisiga teng», kechki tekshiruv
 * belgisi, sotuvchilar puli (mavjud / ushlab turilgan / yechishga so'ralgan) va hisob turlari jadvali. Farq bo'lsa
 * (TC1) — sarlavha, belgi va tur qatori qizil. Pilot boshi — hamma hisob 0, tekshiruv «hali o‘tmagan».
 */
export function BalancesSummary({ summary, check, withdrawals, returnDays, refusalFee, phone, showSkeleton }: BalancesSummaryProps) {
  const { t } = useTranslation();
  const checkLabel = useCheckLabel();
  const data = summary.data && !isMissing(summary.data) ? summary.data : null;
  const missing = isMissing(summary.data);
  const latest = check.data && !isMissing(check.data) ? check.data : null;
  const checkMissing = isMissing(check.data);
  const diffs = diffTypes(latest, TYPE_ORDER);
  const pilot = Boolean(data && data.withEntries === 0);
  const sellers = data?.types.find((row) => row.type === 'AFFILIATE') ?? null;

  if (summary.isError && !summary.data) {
    return (
      <section className={styles.card} aria-labelledby="fac-sum-h">
        <div className={styles.cardTitle}><h2 id="fac-sum-h">{t('fac.types.title')}</h2></div>
        <LoadError variant="row" title={t('fac.error.title')} error={summary.error} onRetry={() => void summary.refetch()} />
      </section>
    );
  }
  if (!summary.data) {
    return showSkeleton ? (
      <section className={styles.card} aria-labelledby="fac-sum-h">
        <div className={styles.cardTitle}><h2 id="fac-sum-h">{t('fac.types.title')}</h2></div>
        <SkeletonRows rows={6} label={t('fac.loading.types')} />
      </section>
    ) : null;
  }

  // Jamlanma ham, kechki tekshiruv ham kelmasa — «teng» deb da'vo qilinmaydi (tekshiruv natijasi ko'rinmaydi).
  let title: string;
  if (diffs.length) title = t(diffs.length === 1 ? 'fac.sum.titleDiffOne' : 'fac.sum.titleDiff', { count: diffs.length });
  else if (checkMissing && !data) title = t('fac.sum.titleUnknown');
  else title = t('fac.sum.title');
  // Jamlanma yo'q: sarlavha ostida izoh takrorlanmaydi — pastdagi «server hali bermaydi» bloki aytadi.
  let sub: string | null;
  if (!data) sub = null;
  else if (pilot) sub = t('fac.sum.subPilot', { accounts: data.accounts });
  else sub = t('fac.sum.sub', { accounts: data.accounts, with: data.withEntries, time: tashkentClock(Date.parse(data.asOf)) });

  let badge;
  if (checkMissing) {
    badge = <><Badge tone="neutral" icon={CircleMinus} testId="fac-check-badge">{t('fac.check.badgeMissing')}</Badge><span>{t('fac.check.missingSub')}</span></>;
  } else if (!latest) {
    badge = check.isPending ? null : <><Badge tone="neutral" icon={CircleMinus} testId="fac-check-badge">{t('fac.check.badgeNone')}</Badge><span /></>;
  } else if (diffs.length) {
    badge = (
      <>
        <Badge tone="danger" icon={CircleX} testId="fac-check-badge">{t('fac.check.badgeDiff', { count: diffs.length })}</Badge>
        <span>{checkLabel(latest)} · {diffs.map((row) => `${t(`fac.type.${row.type}`)} ${row.diff > 0 ? '+' : ''}${money(row.diff)}`).join(', ')}</span>
      </>
    );
  } else {
    badge = (
      <>
        <Badge tone="success" icon={CircleCheck} testId="fac-check-badge">{t('fac.check.badgeOk')}</Badge>
        <span>{t('fac.check.last', { at: checkLabel(latest) })}</span>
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
          {sellers ? <Amount value={available} size="large" /> : <span className={styles.notServedInline}>{t('fac.notServed.short')}</span>}
          <span className={styles.statSub}>{t('fac.stat.availableSub')}</span>
        </div>
        <div className={styles.stat} data-testid="fac-stat-hold">
          <span className={styles.statLabel}><span className={styles.swatch} data-tone="light" aria-hidden />{t('fac.stat.hold')}</span>
          {sellers ? <Amount value={held} /> : <span className={styles.notServedInline}>{t('fac.notServed.short')}</span>}
          <span className={styles.statSub}>{sellers ? t('fac.stat.holdSub', { count: sellers.heldOrders }) : t('fac.stat.holdSubPlain')}</span>
        </div>
        <div className={styles.stat} data-testid="fac-stat-requested">
          <span className={styles.statLabel}>{t('fac.stat.requested')}</span>
          {open ? <Amount value={open.amount} /> : withdrawals.isError ? <span className={styles.notServedInline}>{t('fac.error.short')}</span> : <span className={styles.skeleton} style={{ width: 120, height: 24 }} />}
          <span className={styles.statSub}>{open ? t('fac.stat.requestedSub', { count: open.count, net: money(open.net) }) : '\u00a0'}</span>
        </div>
      </div>
      {sellers && available + held > 0 && available >= 0 ? (
        <div className={styles.bar} role="img" aria-label={t('fac.stat.barLabel', { available: money(available), hold: money(held) })}>
          {available > 0 ? <span style={{ flex: `${available} 1 0` }} /> : null}
          {held > 0 ? <span style={{ flex: `${held} 1 0` }} /> : null}
        </div>
      ) : null}
    </div>
  );

  return (
    <section className={styles.card} aria-labelledby="fac-sum-h" style={{ gap: 20 }} data-testid="fac-summary">
      <div className={styles.summaryHead}>
        <div className={styles.summaryTitle}>
          <h2 id="fac-sum-h" data-tone={diffs.length ? 'danger' : undefined}>{title}</h2>
          {sub ? <p>{sub}</p> : null}
        </div>
        <div className={styles.summaryCheck}>{badge}</div>
      </div>
      {missing ? <NotServed text={t('fac.notServed.summary')} testId="fac-summary-missing" /> : null}
      {statBox}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
        <p className={styles.label}>{phone ? t('fac.types.labelPhone') : pilot ? t('fac.types.labelPilot') : t('fac.types.label')}</p>
        {data ? (
          phone
            ? <TypeCards data={data} check={latest} checkLabel={latest ? checkLabel(latest) : ''} pilot={pilot} refusalFee={refusalFee} />
            : <TypesTable data={data} check={latest} checkLabel={latest ? checkLabel(latest, true) : ''} pilot={pilot} refusalFee={refusalFee} showCheck={!pilot && !checkMissing} />
        ) : (
          <NotServed text={t('fac.notServed.types')} testId="fac-types-missing" />
        )}
      </div>
      {pilot ? null : (
        <p className={styles.note}>
          {data ? t('fac.types.explain', { held: data.heldOrders, available: data.availableOrders }) : t('fac.types.explainPlain')}{' '}
          {returnDays !== null ? t('fac.types.explainReturn', { days: returnDays }) : t('fac.types.explainReturnPlain')}{' '}
          {t('fac.types.explainCheck')}
        </p>
      )}
    </section>
  );
}

function useBasis() {
  const { t } = useTranslation();
  return (row: AccountTypeSummary, refusalFee: number | null): string => {
    const basis = row.basis;
    switch (row.type) {
      case 'AFFILIATE':
        if (basis?.fee) return basis.feeWithMarkup ? t('fac.basis.affiliateMarkup', { fee: money(basis.fee), markup: money(basis.feeWithMarkup) }) : t('fac.basis.affiliate', { fee: money(basis.fee) });
        return t('fac.basis.affiliatePlain');
      case 'WHOLESALER':
        if (basis?.prices?.length) return t('fac.basis.wholesaler', { prices: basis.prices.map((price) => `${money(price.amount)} ${price.name}`).join(', ') });
        return t('fac.basis.wholesalerPlain');
      case 'CALL_CENTER':
        return basis?.fee ? t('fac.basis.callCenter', { fee: money(basis.fee) }) : t('fac.basis.callCenterPlain');
      case 'ELCHI':
        return basis?.fee ? t('fac.basis.elchi', { fee: money(basis.fee) }) : t('fac.basis.elchiPlain');
      case 'TAX':
        return t('fac.basis.tax', { percent: basis?.percent ?? 1 });
      default: {
        const fee = basis?.refusalFee ?? refusalFee;
        return fee ? t('fac.basis.platform', { fee: money(fee) }) : t('fac.basis.platformPlain');
      }
    }
  };
}

interface TypesProps {
  data: AccountsSummary;
  check: BalanceCheck | null;
  checkLabel: string;
  pilot: boolean;
  refusalFee: number | null;
}

const orderedTypes = (data: AccountsSummary) => TYPE_ORDER.map((type) => data.types.find((row) => row.type === type)).filter((row): row is AccountTypeSummary => Boolean(row));
const holdText = (row: AccountTypeSummary) => (row.type === 'TAX' && row.hold === 0 ? '—' : money(row.hold));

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
            const sub = row.type === 'AFFILIATE' ? (pilot ? t('fac.types.noEntries') : t('fac.types.withEntries', { count: row.withEntries })) : pilot && row.ownerName ? row.ownerName : null;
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
                    <span className={styles.cellStack} data-align="right"><span className={styles.cellMain}>{row.accounts}</span><span className={styles.cellSub}>{sub}</span></span>
                  ) : row.accounts}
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
        const meta = row.type === 'AFFILIATE'
          ? t('fac.types.cardSellers', { count: row.accounts, with: row.withEntries })
          : [t('fac.types.cardCount', { count: row.accounts }), row.ownerName].filter(Boolean).join(' · ');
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
