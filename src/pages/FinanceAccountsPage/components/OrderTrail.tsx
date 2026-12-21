import { ArrowLeftRight, ChevronRight, CircleCheck, CircleX, ExternalLink, GitCompareArrows, Inbox, Landmark, PackageSearch, Repeat2, Search, Truck, TriangleAlert, Undo2, Clock, Banknote } from 'lucide-react';
import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAccountsOverviewQuery, useOrderTrailQuery, useReturnWindowQuery } from '../../../features/financeAccounts/api/accountsQueries';
import { duplicateLines, money, signedMoney, trailRows, trailSummary, type TrailRow } from '../../../features/financeAccounts/lib/ledgerView';
import type { AccountRef, OrderTrail as Trail } from '../../../features/financeAccounts/model/accountTypes';
import { NotServed, SkeletonRows, ViewBadge } from '../../../features/financeAccounts/ui/parts';
import { isMissing, shortMoment, accountStyles as styles } from '../../../features/financeAccounts/ui/helpers';
import { useDayProblemsQuery, useReconciliationDaysQuery, useReconciliationItemsQuery } from '../../../features/financeReconciliation/api/reconciliationQueries';
import { fullDay, itemSverka, itemTransfer, moneyOrDash } from '../../../features/financeReconciliation/lib/reconView';
import type { RemittanceItem } from '../../../features/financeReconciliation/model/reconciliationTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import { addDays, tashkentClock, tashkentDate, tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { TONE_ICON } from '../../../shared/ui/StatusBadge/statusConfig';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';

const RECENT_KEY = 'fac.trail.recent';
const NUMBER = /^(?:L-?)?(\d{1,12})$/i;

/** «1071», «l-1071», «L1071» → «L-1071»; noto'g'ri — `null`. */
function normalizeOrderNumber(value: string): string | null {
  const match = NUMBER.exec(value.trim());
  return match ? `L-${match[1]}` : null;
}

function readRecent(): string[] {
  try {
    const value = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]') as unknown;
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && NUMBER.test(item)).slice(0, 3) : [];
  } catch {
    return [];
  }
}

function rememberRecent(number: string): string[] {
  const next = [number, ...readRecent().filter((item) => item !== number)].slice(0, 3);
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Saqlash taqiqlangan brauzer — «Yaqinda» shunchaki ko'rinmaydi.
  }
  return next;
}

interface OrderTrailProps {
  number: string | null;
  phone: boolean;
  canOpenOrder: boolean;
  onFind: (number: string | null) => void;
  onOpenAccount: (ref: AccountRef) => void;
}

/**
 * «Pul izi» (moliya-pul-izi №222): buyurtma raqami bo'yicha — qaysi hisobga qancha yozilgani, holati (ushlab
 * turilgan → mavjud → teskari), Elchi o'tkazmasi (FE-19 sverka qatori — haqiqiy), hodisalar, fiskal chek va
 * egalari qoldig'i. TC2, TC4 (yetkazilgan — «Ushlab turilgan», o'tkazilgach «Mavjud»), TC5 (qaytarilgan — teskari).
 */
export function OrderTrail({ number, phone, canOpenOrder, onFind, onOpenAccount }: OrderTrailProps) {
  const { t } = useTranslation();
  const [text, setText] = useState(number ?? '');
  const [invalid, setInvalid] = useState(false);
  const [recent, setRecent] = useState<string[]>(() => readRecent());
  const trail = useOrderTrailQuery(number);
  const found = trail.data && !isMissing(trail.data) ? trail.data : null;
  const [synced, setSynced] = useState(number);
  if (synced !== number) {
    setSynced(number);
    setText(number ?? '');
    setInvalid(false);
  }
  if (found && recent[0] !== found.order.number && number === found.order.number) {
    setRecent(rememberRecent(found.order.number));
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value = normalizeOrderNumber(text);
    if (!value) {
      setInvalid(Boolean(text.trim()));
      if (!text.trim()) onFind(null);
      return;
    }
    setInvalid(false);
    onFind(value);
  };

  const notFound = Boolean(number) && trail.data === null;
  const fieldError = invalid ? t('fac.trail.invalid') : phone && notFound ? t('fac.trail.notFoundField') : null;

  let content: ReactNode;
  if (!number) {
    content = (
      <section className={styles.card} data-testid="fac-trail-start">
        <div className={styles.empty}>
          <span className={styles.emptyIcon} aria-hidden><PackageSearch /></span>
          <h3>{t('fac.trail.startTitle')}</h3>
          <p>{t('fac.trail.startText')}</p>
        </div>
      </section>
    );
  } else if (trail.isError && !trail.data) {
    content = <section className={styles.card}><LoadError variant="row" title={t('fac.error.title')} error={trail.error} onRetry={() => void trail.refetch()} /></section>;
  } else if (trail.isPending) {
    content = (
      <section className={styles.card} aria-labelledby="fac-trail-loading">
        <div className={styles.cardTitle}><h2 id="fac-trail-loading">{t('fac.trail.loading')}</h2></div>
        <SkeletonRows rows={5} label={t('fac.trail.loading')} />
      </section>
    );
  } else if (isMissing(trail.data)) {
    content = (
      <>
        <section className={styles.card} aria-labelledby="fac-trail-missing" data-testid="fac-trail-missing">
          <div className={styles.cardTitle}><h2 id="fac-trail-missing">{t('fac.trail.entriesTitle', { number })}</h2></div>
          <NotServed text={t('fac.notServed.trail')} />
        </section>
        <RemittanceCard number={number} />
      </>
    );
  } else if (notFound) {
    content = (
      <section className={styles.card} data-testid="fac-trail-not-found">
        <div className={styles.empty}>
          <span className={styles.emptyIcon} aria-hidden><Search /></span>
          <h3>{t('fac.trail.notFoundTitle', { number })}</h3>
          <p>{t('fac.trail.notFoundText')}</p>
          <button type="button" className={styles.button} onClick={() => { setText(''); onFind(null); }}>{t('fac.trail.clear')}</button>
        </div>
      </section>
    );
  } else if (found) {
    content = <TrailView trail={found} phone={phone} canOpenOrder={canOpenOrder} onOpenAccount={onOpenAccount} />;
  }

  return (
    <>
      <section className={styles.card} aria-label={t('fac.trail.search')}>
        <form onSubmit={submit} noValidate>
          <label className={styles.fieldLabel} htmlFor="fac-trail-number">{t('fac.trail.numberLabel')}</label>
          <div className={styles.findRow}>
            <div className={styles.findField}>
              <Search aria-hidden />
              <input
                id="fac-trail-number"
                value={text}
                inputMode="text"
                autoComplete="off"
                maxLength={16}
                placeholder="L-1071"
                aria-invalid={fieldError ? true : undefined}
                aria-describedby={fieldError ? 'fac-trail-error' : 'fac-trail-hint'}
                onChange={(event) => { setText(event.target.value); setInvalid(false); }}
              />
              {fieldError ? <p id="fac-trail-error" className={styles.fieldError}>{fieldError}</p> : null}
            </div>
            <button type="submit" className={styles.button} data-variant="primary"><Search aria-hidden />{t('fac.trail.find')}</button>
            {recent.length ? (
              <div className={styles.recent}>
                <span>{t('fac.trail.recent')}</span>
                {recent.map((item) => <button key={item} type="button" className={styles.chip} onClick={() => onFind(item)}>{item}</button>)}
              </div>
            ) : null}
          </div>
          <p id="fac-trail-hint" className={styles.note} style={{ marginTop: 12 }}>{t('fac.trail.hint')}</p>
        </form>
      </section>
      {content}
    </>
  );
}

function TrailView({ trail, phone, canOpenOrder, onOpenAccount }: { trail: Trail; phone: boolean; canOpenOrder: boolean; onOpenAccount: (ref: AccountRef) => void }) {
  const sverkaItem = useRemittanceItem(trail.order.number);
  const { t } = useTranslation();
  const returnDays = useReturnWindowQuery().data ?? null;
  const check = useAccountsOverviewQuery().data?.check ?? null;
  const { order, cash } = trail;
  const { rows, kept } = useMemo(() => trailRows(trail.entries), [trail.entries]);
  const summary = trailSummary(rows);
  const originals = rows.filter((row) => !row.mirror);
  const gross = order.goodsAmount + order.markup;
  const duplicates = duplicateLines(trail.entries);
  const returned = Boolean(order.returnedAt);
  const refused = Boolean(order.refusedAt) && !order.deliveredAt;
  const seller = trail.balances.find((row) => row.account === 'AFFILIATE');
  const sellerName = order.sellerName ? shortPersonName(order.sellerName) : '—';
  const sellerLine = [sellerName, order.streamCode].filter(Boolean).join(' · ');
  const markupNote = order.markup ? t('fac.trail.markupFact', { goods: money(order.goodsAmount), markup: money(order.markup) }) : null;

  const facts: Array<[string, ReactNode]> = [];
  if (order.status === 'PICKING') {
    facts.push([t('fac.trail.f.willPay'), `${money(gross + order.deliveryFee)} ${t('fac.som')}`], [t('fac.trail.f.seller'), sellerLine]);
    facts.push([t('fac.trail.f.state'), t('fac.trail.f.picking', { time: order.statusAt ? tashkentClock(Date.parse(order.statusAt)) : '—' })]);
  } else if (refused) {
    facts.push([t('fac.trail.f.seller'), sellerLine]);
    facts.push([t('fac.trail.f.refused'), <>{t('fac.trail.f.refusedValue')}<span>{order.remittedAt ? ` · ${t('fac.trail.f.inTransfer', { day: shortMoment(order.remittedAt).slice(0, 5) })}` : ''}</span></>]);
    facts.push([t('fac.trail.f.refusedAt'), order.refusedAt ? tashkentDateTime(order.refusedAt) : '—']);
  } else if (returned) {
    facts.push([t('fac.trail.f.paid'), `${money(cash?.collected ?? gross + order.deliveryFee)} ${t('fac.som')}`], [t('fac.trail.f.seller'), sellerLine]);
    facts.push([t('fac.trail.f.delivered'), order.deliveredAt ? tashkentDateTime(order.deliveredAt) : '—'], [t('fac.trail.f.remitted'), order.remittedAt ? tashkentDateTime(order.remittedAt) : t('fac.trail.f.notYet')]);
    facts.push([t('fac.trail.f.returned'), order.returnedAt ? tashkentDateTime(order.returnedAt) : '—']);
  } else {
    facts.push([t('fac.trail.f.goods'), `${money(gross)} + ${money(order.deliveryFee)}`]);
    if (markupNote) facts.push([t('fac.trail.f.pagePrice'), markupNote]);
    facts.push([t('fac.trail.f.seller'), sellerLine]);
    if (order.wholesalerName) facts.push([t('fac.trail.f.wholesaler'), order.wholesalerName]);
    facts.push([t('fac.trail.f.delivery'), [t(order.deliveryMode === 'FULL' ? 'fac.trail.mode.full' : order.deliveryMode === 'FREE' ? 'fac.trail.mode.free' : 'fac.trail.mode.partial'), t(order.deliveryPoint === 'DOOR' ? 'fac.trail.point.door' : 'fac.trail.point.center'), order.weightGrams ? `${(order.weightGrams / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 })} kg` : null].filter(Boolean).join(' · ')]);
    facts.push([t('fac.trail.f.delivered'), order.deliveredAt ? tashkentDateTime(order.deliveredAt) : '—']);
    facts.push([t('fac.trail.f.remitted'), order.remittedAt ? tashkentDateTime(order.remittedAt) : t('fac.trail.f.notYet')]);
  }

  let cashPath: ReactNode = null;
  if (cash && !returned && order.status !== 'PICKING') {
    const steps = refused
      ? [
        { label: t('fac.trail.cash.paid'), value: 0, sub: t('fac.trail.cash.notTaken') },
        { label: t('fac.trail.cash.refusal'), value: cash.refusalFee, sub: t('fac.trail.cash.refusalSub') },
        { label: t('fac.trail.cash.transfer'), value: cash.remittance, sub: order.remittedAt ? t('fac.trail.cash.deducted', { at: shortMoment(order.remittedAt) }) : t('fac.trail.cash.waiting') },
      ]
      : [
        { label: t('fac.trail.cash.paid'), value: cash.collected, sub: t('fac.trail.cash.paidSub') },
        { label: t('fac.trail.cash.fee'), value: cash.elchiFee, sub: t('fac.trail.cash.feeSub', { visible: money(cash.visibleDelivery), hidden: money(cash.hiddenDelivery) }) },
        {
          label: t('fac.trail.cash.transfer'), value: cash.remittance,
          sub: order.remittedAt
            ? [t('fac.trail.cash.transferred', { at: tashkentDateTime(order.remittedAt) }), sverkaItem?.receivedAt ? t('fac.trail.cash.sverka', { state: t(`fac.sverka.${itemSverka(sverkaItem)}`) }) : null].filter(Boolean).join(' · ')
            : t('fac.trail.cash.waiting'),
        },
      ];
    cashPath = (
      <div className={styles.cashPath} data-testid="fac-trail-cash">
        {steps.map((step, index) => (
          <FragmentStep key={step.label} op={index === 1 ? '−' : index === 2 ? '=' : null}>
            <div className={styles.cashStep}>
              <span>{step.label}</span>
              <strong className={step.value < 0 ? styles.negative : undefined}>{money(step.value)} {t('fac.som')}</strong>
              <span>{step.sub}</span>
            </div>
          </FragmentStep>
        ))}
      </div>
    );
  }

  const openOrder = canOpenOrder ? (
    <Link className={styles.button} to={`/admin/orders/${encodeURIComponent(order.id)}`}><ExternalLink aria-hidden />{t('fac.trail.openOrder')}</Link>
  ) : null;

  return (
    <>
      <section className={styles.card} aria-labelledby="fac-trail-order" data-testid="fac-trail-order">
        <div className={styles.orderHead}>
          <h2 id="fac-trail-order">{order.number}{order.productName ? ` · ${order.productName}` : ''}</h2>
          <StatusBadge family="order" code={order.status as never} />
          {phone ? null : openOrder}
        </div>
        <dl className={styles.facts}>
          {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
        {cashPath}
        {returned && seller && seller.available < 0 ? (
          <div className={styles.alert} data-tone="danger" role="note" data-testid="fac-trail-negative">
            <TriangleAlert aria-hidden />
            <div className={styles.alertBody}>
              <p>{t('fac.trail.negativeTitle', { name: shortPersonName(seller.ownerName ?? ''), amount: money(seller.available) })}</p>
              <p>{t('fac.account.negativeReturn', { order: order.number })} {t('fac.account.negativeText', { amount: money(-seller.available) })}</p>
              <button type="button" className={styles.link} onClick={() => onOpenAccount({ type: seller.account, ownerId: seller.ownerId })}>{t('fac.trail.openAccount')}<ChevronRight aria-hidden /></button>
            </div>
          </div>
        ) : null}
        {phone ? openOrder : null}
      </section>

      {order.status === 'PICKING' || (!rows.length && !refused) ? (
        <section className={styles.card} data-testid="fac-trail-no-entries">
          <div className={styles.alert} data-tone="neutral" role="note">
            <Inbox aria-hidden />
            <div className={styles.alertBody}>
              <p>{t('fac.trail.noEntriesTitle')}</p>
              <p>{t('fac.trail.noEntriesText')}</p>
            </div>
          </div>
        </section>
      ) : (
        <EntriesCard trail={trail} rows={rows} keptAmount={kept.reduce((total, entry) => total + entry.amount, 0)} summary={summary} gross={gross} duplicates={duplicates} phone={phone} refused={refused} originals={originals.length} />
      )}

      {order.status === 'PICKING' ? null : (
        <div className={styles.split}>
          <div className={styles.splitMain}>
            <Events trail={trail} rows={rows} returnDays={returnDays} />
            {trail.balances.length ? (
              <section className={styles.card} aria-labelledby="fac-trail-balances" data-testid="fac-trail-balances">
                <div className={styles.cardTitle}><h2 id="fac-trail-balances">{t('fac.trail.balancesTitle')}</h2></div>
                <dl className={styles.kv}>
                  {[...trail.balances].sort((a, b) => Number(b.account === 'AFFILIATE') - Number(a.account === 'AFFILIATE')).map((row) => (
                    <div key={`${row.account}:${row.ownerId ?? '-'}`}>
                      <dt>{t('fac.trail.balanceRow', { name: row.ownerName ? (row.account === 'AFFILIATE' ? shortPersonName(row.ownerName) : row.ownerName) : t(`fac.type.${row.account}`) })}</dt>
                      <dd className={row.available < 0 ? styles.negative : undefined}>{money(row.available)} {t('fac.som')}</dd>
                    </div>
                  ))}
                </dl>
                <p className={styles.noteIcon}>
                  <Landmark aria-hidden />
                  <span>{t('fac.trail.balancesNote', { number: order.number })}{check && check.ok ? ` ${t('fac.trail.balancesCheckOk')}` : ''}</span>
                </p>
              </section>
            ) : null}
          </div>
          <div className={styles.splitSide}>
            <RemittanceCard number={order.number} />
            {trail.receipt ? (
              <section className={styles.card} aria-labelledby="fac-trail-receipt" data-testid="fac-trail-receipt">
                <div className={styles.cardHead}>
                  <div className={styles.cardTitle}><h2 id="fac-trail-receipt">{t('fac.trail.receiptTitle')}</h2><span>{shortMoment(trail.receipt.issuedAt)}</span></div>
                  <div className={styles.cardHeadEnd}><Badge tone="success" icon={TONE_ICON.success}>{t('fac.trail.receiptIssued')}</Badge></div>
                </div>
                <dl className={styles.kv}>
                  <div><dt>{t('fac.trail.receiptNumber')}</dt><dd>{trail.receipt.number}</dd></div>
                  <div><dt>{t('fac.trail.receiptAmount')}</dt><dd>{money(trail.receipt.amount)} {t('fac.som')}</dd></div>
                  <div><dt>{t('fac.trail.receiptIssuer')}</dt><dd>{trail.receipt.issuer ?? '—'}</dd></div>
                  <div><dt>{t('fac.trail.receiptSign')}</dt><dd>{trail.receipt.fiscalSign ?? '—'}</dd></div>
                </dl>
                <Link className={styles.link} to="/finance/receipts">{t('fac.trail.receiptOpen')}<ChevronRight aria-hidden /></Link>
              </section>
            ) : null}
          </div>
        </div>
      )}
    </>
  );
}

function FragmentStep({ op, children }: { op: string | null; children: ReactNode }) {
  return (
    <>
      {op ? <span className={styles.cashOp} aria-hidden>{op}</span> : null}
      {children}
    </>
  );
}

function useRowText(trail: Trail) {
  const { t } = useTranslation();
  const cash = trail.cash;
  return {
    owner: (row: TrailRow) => {
      if (row.account === 'AFFILIATE') return [row.ownerName ? shortPersonName(row.ownerName) : null, row.streamCode].filter(Boolean).join(' · ');
      if (row.account === 'WHOLESALER') return row.ownerName ?? '';
      if (row.account === 'ELCHI') return row.refusal ? t('fac.trail.owner.refusal') : t('fac.trail.owner.hidden');
      if (row.account === 'PLATFORM_SERVICE' && row.refusal) return t('fac.trail.owner.refused');
      return t('fac.trail.owner.platform');
    },
    basis: (row: TrailRow) => {
      if (row.mirror) return t('fac.trail.basis.reversed');
      switch (row.account) {
        case 'WHOLESALER': return trail.order.markup ? t('fac.trail.basis.wholesalerMarkup') : t('fac.trail.basis.wholesaler');
        case 'AFFILIATE': return row.parts.length > 1 ? t('fac.trail.basis.affiliateMarkup', { fee: money(row.parts[0]), markup: money(row.parts[1]) }) : t('fac.trail.basis.affiliate');
        case 'CALL_CENTER': return t('fac.trail.basis.callCenter', { amount: money(row.amount) });
        case 'ELCHI':
          if (row.refusal) return t('fac.trail.basis.elchiRefusal');
          return cash ? t('fac.trail.basis.elchi', { tariff: money(cash.elchiFee), visible: money(cash.visibleDelivery) }) : t('fac.trail.basis.elchiPlain');
        case 'PLATFORM_SERVICE':
          if (row.refusal) return t('fac.trail.basis.platformRefusal');
          return row.parts.length > 1 ? t('fac.trail.basis.platformMarkup') : t('fac.trail.basis.platform');
        default: return '';
      }
    },
  };
}

function EntriesCard({ trail, rows, keptAmount, summary, gross, duplicates, phone, refused, originals }: {
  trail: Trail;
  rows: TrailRow[];
  keptAmount: number;
  summary: ReturnType<typeof trailSummary>;
  gross: number;
  duplicates: number;
  phone: boolean;
  refused: boolean;
  originals: number;
}) {
  const { t } = useTranslation();
  const text = useRowText(trail);
  const originalSum = rows.filter((row) => !row.mirror).reduce((total, row) => total + row.amount, 0);
  const allSum = rows.reduce((total, row) => total + row.amount, 0);
  const reversed = summary.kind === 'reversed';
  let sub: string;
  if (refused) sub = t('fac.trail.sub.refused');
  else if (reversed) sub = t('fac.trail.sub.reversed', { count: originals });
  else if (trail.order.markup) sub = t('fac.trail.sub.markup', { gross: money(gross), goods: money(trail.order.goodsAmount), markup: money(trail.order.markup) });
  else if (summary.kind === 'hold') sub = t('fac.trail.sub.hold');
  else sub = t('fac.trail.sub.split', { gross: money(gross), count: originals });
  if (!refused && duplicates === 0) sub += ` · ${t('fac.trail.noDuplicates')}`;

  let badge: ReactNode;
  if (summary.kind === 'available') badge = <Badge tone="success" icon={TONE_ICON.success} testId="fac-trail-badge">{t('fac.trail.badge.available', { done: summary.done, total: summary.total })}</Badge>;
  else if (summary.kind === 'hold') badge = <Badge tone="warning" icon={TONE_ICON.warning} testId="fac-trail-badge">{t('fac.trail.badge.hold', { done: summary.done, total: summary.total })}</Badge>;
  else if (summary.kind === 'mixed') badge = <Badge tone="warning" icon={TONE_ICON.warning} testId="fac-trail-badge">{t('fac.trail.badge.available', { done: summary.done, total: summary.total })}</Badge>;
  else if (summary.kind === 'reversed') badge = <Badge tone="danger" icon={TONE_ICON.danger} testId="fac-trail-badge">{t('fac.trail.badge.reversed', { count: summary.done })}</Badge>;
  else badge = <Badge tone="neutral" icon={TONE_ICON.neutral} testId="fac-trail-badge">{t('fac.trail.badge.count', { count: rows.length })}</Badge>;

  const jamiOk = reversed ? allSum === 0 : refused ? allSum === 0 : originalSum === gross;
  const jamiText = reversed ? t('fac.trail.total.reversed') : refused ? t('fac.trail.total.refused') : t('fac.trail.total.goods');
  const label = (row: TrailRow) => (row.mirror ? t('fac.trail.mirror', { type: t(`fac.typeOne.${row.account}`) }) : t(`fac.typeOne.${row.account}`));
  const moments = (row: TrailRow) => (row.mirror
    ? [t('fac.trail.phone.reversed', { at: row.reversedAt ? shortMoment(row.reversedAt) : '—' })]
    : [row.heldAt ? t('fac.trail.phone.held', { at: shortMoment(row.heldAt) }) : null, row.availableAt ? t('fac.trail.phone.available', { at: shortMoment(row.availableAt) }) : null].filter((line): line is string => Boolean(line)));

  return (
    <section className={styles.card} aria-labelledby="fac-trail-entries" data-testid="fac-trail-entries">
      <div className={styles.cardHead}>
        <div className={styles.cardTitle}><h2 id="fac-trail-entries">{t('fac.trail.entries')}</h2><span>{sub}</span></div>
        <div className={styles.cardHeadEnd}>{badge}</div>
      </div>
      {trail.duplicates.length ? (
        <div className={styles.alert} data-tone="neutral" role="note" data-testid="fac-trail-duplicate">
          <Repeat2 aria-hidden />
          <div className={styles.alertBody}>
            <p>{t('fac.trail.duplicateTitle')}</p>
            <p>{t('fac.trail.duplicateText', { time: tashkentClock(Date.parse(trail.duplicates[0].at)) })}</p>
          </div>
        </div>
      ) : null}
      {phone ? (
        <ul className={styles.mobileList}>
          {rows.map((row) => (
            <li key={row.key} className={styles.mobileItem} data-static data-tone={row.mirror ? 'danger' : undefined} data-testid="fac-trail-row" data-view={row.view}>
              <span className={styles.mobileItemHead}><strong>{label(row)}</strong><ViewBadge view={row.view} /></span>
              <span className={styles.mobileMeta}>{[text.owner(row), text.basis(row)].filter(Boolean).join(' · ')}</span>
              <span className={styles.mobileItemHead}>
                <span className={styles.mobileMeta}>{moments(row).join(' · ')}</span>
                <strong className={row.amount < 0 ? styles.negative : undefined}>{signedMoney(row.amount)}</strong>
              </span>
            </li>
          ))}
          <li className={styles.mobileTotal}>
            <span className={styles.mobileItemHead}><strong>{t('fac.trail.totalLabel', { count: rows.length })}</strong><strong>{money(reversed || refused ? allSum : originalSum)}</strong></span>
            <span className={styles.check} data-tone={jamiOk ? undefined : 'danger'}>{jamiOk ? <CircleCheck aria-hidden /> : <CircleX aria-hidden />}{jamiText}</span>
          </li>
        </ul>
      ) : (
        <div className={styles.scroll}>
          <table className={`${styles.table} ${styles.trailTable}`}>
            <caption className={styles.visuallyHidden}>{t('fac.trail.entriesTitle', { number: trail.order.number })}</caption>
            <thead>
              <tr>
                <th scope="col"><span className={styles.wideOnly}>{t('fac.col.account')}</span><span className={styles.compactInline}>{t('fac.col.accountBasis')}</span></th>
                <th scope="col" data-align="right">{t('fac.col.amount')}</th>
                <th scope="col"><span className={styles.wideOnly}>{t('fac.col.state')}</span><span className={styles.compactInline}>{t('fac.col.stateTime')}</span></th>
                <th scope="col" className={styles.wideCol}>{t('fac.col.held')}</th>
                <th scope="col" className={styles.wideCol}>{t('fac.col.availableAt')}</th>
                <th scope="col" className={styles.wideCol}>{t('fac.col.entryBasis')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key} data-tone={row.mirror ? 'danger' : undefined} data-testid="fac-trail-row" data-view={row.view}>
                  <td data-wrap>
                    <span className={styles.cellStack}>
                      <strong className={styles.cellMain}>{label(row)}</strong>
                      <span className={styles.cellSub}>
                        {text.owner(row)}
                        {/* Planshet (dizayn №222 planshet): yozuv asosi shu ustunda, alohida ustun yashiriladi. */}
                        {text.basis(row) ? <span className={styles.compactInline}>{text.owner(row) ? ' · ' : ''}{text.basis(row)}</span> : null}
                      </span>
                    </span>
                  </td>
                  <td data-align="right" data-strong><span className={row.amount < 0 ? styles.negative : undefined}>{signedMoney(row.amount)}</span></td>
                  <td>
                    <span className={styles.stateCell}>
                      <ViewBadge view={row.view} />
                      <span className={`${styles.cellSub} ${styles.compactStack}`}>{moments(row).map((line) => <span key={line}>{line}</span>)}</span>
                    </span>
                  </td>
                  <td className={styles.wideCol}>{row.mirror ? (row.reversedAt ? shortMoment(row.reversedAt) : '—') : row.heldAt ? shortMoment(row.heldAt) : '—'}</td>
                  <td className={styles.wideCol}>{row.mirror ? '—' : row.availableAt ? shortMoment(row.availableAt) : '—'}</td>
                  <td className={styles.wideCol} data-wrap><span className={styles.basis}>{text.basis(row)}</span></td>
                </tr>
              ))}
              <tr data-total>
                <td><strong>{t('fac.trail.totalLabel', { count: rows.length })}</strong></td>
                <td data-align="right">{money(reversed || refused ? allSum : originalSum)}</td>
                <td colSpan={3} className={styles.wideCol} />
                <td>
                  <span className={styles.check} data-tone={jamiOk ? undefined : 'danger'} style={{ color: jamiOk ? 'var(--color-success)' : undefined }}>
                    {jamiOk ? <CircleCheck aria-hidden /> : <CircleX aria-hidden />}{jamiText}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
      {keptAmount ? <p className={styles.note}>{t('fac.trail.kept', { amount: money(keptAmount) })}</p> : null}
      {refused ? (
        <p className={styles.note}>{t('fac.trail.refusedNote')}</p>
      ) : null}
    </section>
  );
}

function Events({ trail, rows, returnDays }: { trail: Trail; rows: TrailRow[]; returnDays: number | null }) {
  const { t } = useTranslation();
  const { order, cash } = trail;
  const item = useRemittanceItem(order.number);
  const originals = rows.filter((row) => !row.mirror).length;
  const events: Array<{ at: string | null; icon: ReactNode; tone?: string; title: string; text: string }> = [];
  if (order.createdAt) events.push({ at: order.createdAt, icon: <Inbox />, title: t('fac.trail.ev.created', { stream: order.streamCode ?? '' }), text: t('fac.trail.ev.createdText') });
  if (order.deliveredAt) {
    events.push({
      at: order.deliveredAt, icon: <Truck />, tone: 'warning', title: t('fac.trail.ev.delivered'),
      text: [t('fac.trail.ev.deliveredText', { count: originals }), trail.receipt ? t('fac.trail.ev.receipt', { number: trail.receipt.number }) : null].filter(Boolean).join(' '),
    });
  }
  for (const duplicate of trail.duplicates) events.push({ at: duplicate.at, icon: <Repeat2 />, title: t('fac.trail.duplicateTitle'), text: t('fac.trail.ev.duplicateText') });
  if (order.refusedAt) events.push({ at: order.refusedAt, icon: <Undo2 />, tone: 'danger', title: t('fac.trail.ev.refused'), text: t('fac.trail.ev.refusedText', { fee: money(cash?.refusalFee ?? 0) }) });
  if (order.remittedAt) {
    events.push({
      at: order.remittedAt, icon: <Banknote />, tone: 'success', title: t('fac.trail.ev.remitted', { amount: money(cash?.remittance ?? 0) }),
      text: [order.deliveredAt ? t('fac.trail.ev.remittedText', { count: originals }) : t('fac.trail.ev.remittedRefused'), order.status === 'SETTLED' ? t('fac.trail.ev.closed') : null].filter(Boolean).join(' '),
    });
  }
  if (item && item.receivedAt) {
    const state = itemSverka(item);
    events.push({ at: item.receivedAt, icon: <GitCompareArrows />, tone: state === 'diff' ? 'danger' : 'success', title: t('fac.trail.ev.sverka', { number: order.number, state: t(`fac.sverka.${state}`) }), text: state === 'matched' ? t('fac.trail.ev.sverkaMatched') : t('fac.trail.ev.sverkaOther') });
  }
  if (order.returnedAt) events.push({ at: order.returnedAt, icon: <Undo2 />, tone: 'danger', title: t('fac.trail.ev.returned'), text: t('fac.trail.ev.returnedText', { count: originals }) });
  events.sort((a, b) => String(a.at).localeCompare(String(b.at)));
  if (order.remittedAt && order.deliveredAt && !order.returnedAt) {
    events.push({
      at: null, icon: <Clock />, title: t('fac.trail.ev.next'),
      text: `${t('fac.trail.ev.nextSeller')} ${returnDays !== null ? t('fac.trail.ev.nextWholesaler', { days: returnDays }) : t('fac.trail.ev.nextWholesalerPlain')}`,
    });
  }
  return (
    <section className={styles.card} aria-labelledby="fac-trail-events" data-testid="fac-trail-events">
      <div className={styles.cardTitle}><h2 id="fac-trail-events">{t('fac.trail.events')}</h2><span>{t('fac.trail.eventsSub')}</span></div>
      <ol className={styles.timeline} style={{ margin: 0, padding: 0, listStyle: 'none' }}>
        {events.map((event, index) => (
          <li key={`${event.title}-${index}`} className={styles.event}>
            <span className={styles.eventIcon} data-tone={event.tone} aria-hidden>{event.icon}</span>
            <div className={styles.eventBody}>
              <span>{event.at ? tashkentDateTime(event.at) : t('fac.trail.ev.later')}</span>
              <strong>{event.title}</strong>
              <p>{event.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** FE-19 sverka qatori buyurtma raqami bo'yicha (haqiqiy `GET …/reconciliation/items?search=`). */
function useRemittanceItem(number: string): RemittanceItem | null {
  const items = useReconciliationItemsQuery({ day: '', search: number, page: 1, limit: 5 }).data?.items ?? [];
  const id = number.replace(/^L-/, '');
  return items.find((row) => (row.orderNumber ?? `L-${row.orderId}`) === number || row.orderId === id) ?? null;
}

/** «Elchi o‘tkazmasi» kartasi — haqiqiy sverka ma'lumoti (FE-19): qator, kun jami va kun farqi. */
function RemittanceCard({ number }: { number: string }) {
  const { t } = useTranslation();
  const item = useRemittanceItem(number);
  const day = item?.receivedAt ? tashkentDate(Date.parse(item.receivedAt)) : null;
  // SverkaBanner bilan bir xil oyna (oxirgi 31 kun) — so'rov keshdan, qo'shimcha chaqiruv yo'q.
  const today = tashkentDate();
  const range = useMemo(() => ({ from: addDays(today, -30), to: today }), [today]);
  const days = useReconciliationDaysQuery(range);
  const dayRow = day ? (days.data ?? []).find((row) => row.day === day) ?? null : null;
  const diffItems = useDayProblemsQuery(day ?? '', 'DIFF', Boolean(day && dayRow && dayRow.diffCount > 0)).data?.items ?? [];
  if (!item || !day) return null;
  const state = itemSverka(item);
  const otherDiffs = diffItems.filter((row) => row.id !== item.id);
  return (
    <section className={styles.card} aria-labelledby="fac-trail-remit" data-testid="fac-trail-remittance">
      <div className={styles.cardTitle}>
        <h2 id="fac-trail-remit">{t('fac.trail.remitTitle')}</h2>
        <span>{t('fac.trail.remitSub', { number, at: shortMoment(item.receivedAt ?? '') })}</span>
      </div>
      <dl className={styles.kv}>
        <div><dt>{t('fac.trail.remit.collected')}</dt><dd>{moneyOrDash(item.collectedFromCustomer)} {t('fac.som')}</dd></div>
        <div><dt>{t('fac.trail.remit.fee')}</dt><dd>{moneyOrDash(item.elchiFee)} {t('fac.som')}</dd></div>
        <div><dt>{t('fac.trail.remit.refusal')}</dt><dd>{item.refusalFee ? `${money(item.refusalFee)} ${t('fac.som')}` : '—'}</dd></div>
        <div><dt>{t('fac.trail.remit.transfer')}</dt><dd>{moneyOrDash(itemTransfer(item))} {t('fac.som')}</dd></div>
        <div>
          <dt>{t('fac.trail.remit.sverka')}</dt>
          <dd><span className={styles.kvCheck} data-tone={state === 'diff' ? 'danger' : undefined}>{state === 'diff' ? <CircleX aria-hidden /> : <CircleCheck aria-hidden />}{t(`fac.sverka.${state}`)}</span></dd>
        </div>
        {dayRow ? (
          <>
            <div data-sep><dt>{t('fac.trail.remit.day')}</dt><dd>{t('fac.trail.remit.dayValue', { day: fullDay(day), count: dayRow.orders })}</dd></div>
            <div><dt>{t('fac.trail.remit.dayTotal')}</dt><dd>{money(dayRow.elchiTotal)} {t('fac.som')}</dd></div>
          </>
        ) : null}
      </dl>
      {dayRow && dayRow.diffCount > 0 && state !== 'diff' ? (
        <p className={styles.noteIcon}>
          <ArrowLeftRight aria-hidden />
          <span>
            {otherDiffs[0]
              ? t('fac.trail.remit.dayDiff', { count: dayRow.diffCount, order: otherDiffs[0].orderNumber ?? `L-${otherDiffs[0].orderId}`, diff: money(otherDiffs[0].diff ?? dayRow.openDiff), number })
              : t('fac.trail.remit.dayDiffShort', { count: dayRow.diffCount, diff: money(dayRow.openDiff) })}
          </span>
        </p>
      ) : null}
      <Link className={styles.link} to={`/finance?kun=${encodeURIComponent(day)}`}>{t('fac.sverka.open')}<ChevronRight aria-hidden /></Link>
    </section>
  );
}

