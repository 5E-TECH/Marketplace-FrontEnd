import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CalendarDays, ChartNoAxesColumn, ChevronRight, CloudOff, FileText, KeyRound, ShieldCheck, TriangleAlert } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { getAdminLeads } from '../../../features/adminLeads/api/adminLeadsApi';
import { useFraudActionsQuery, usePersonNames } from '../../../features/adminFraud/api/fraudQueries';
import type { FraudAction } from '../../../features/adminFraud/model/fraudTypes';
import { num, pct } from '../../../features/adminMetrics/lib/format';
import { rangeText, type Period } from '../../../features/adminMetrics/lib/period';
import { PeriodPicker } from '../../../features/adminMetrics/ui/PeriodPicker';
import { isMissing } from '../../../features/adminMetrics/model/metricsTypes';
import { useSellerIntegrationsQuery, useSellerLedgerQuery, useStreamsQuery } from '../../../features/adminSellers/api/sellersQueries';
import { maskSellerPhone } from '../../../features/adminSellers/lib/sellerRules';
import type { SellerLedgerEntry, SellerProfile, SellerStats, SellerStream } from '../../../features/adminSellers/model/sellerTypes';
import { StreamsCards, StreamsTable, type StreamAction } from '../../../features/adminSellers/ui/StreamsTable';
import { useWithdrawalsQuery } from '../../../features/financeWithdrawals/api/withdrawalQueries';
import { useUserHistoryQuery } from '../../../features/staff/api/staffQueries';
import { auditText } from '../../../features/staff/lib/auditText';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { shortPersonName } from '../../../shared/lib/personName';
import { tashkentClock, tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import { Badge, CodeBadge } from '../../../shared/ui/Badge/Badge';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import styles from '../AdminSellerPage.module.css';

const LEADS_LIMIT = 6;
const LEDGER_LIMIT = 3;
const LEDGER_ALL = 50;
type Translate = ReturnType<typeof useTranslation>['t'];

const sum = (value: number) => `${value < 0 ? '−' : ''}${formatMoney(Math.abs(Math.round(value)))}`;

export function Block({ id, title, sub, action, children, testId, className }: { id?: string; title: string; sub?: ReactNode; action?: ReactNode; children: ReactNode; testId?: string; className?: string }) {
  return (
    <section id={id} className={`${styles.block} ${className ?? ''}`} aria-labelledby={id ? `${id}-title` : undefined} data-testid={testId}>
      <div className={styles.blockHead}>
        <div className={styles.blockTitle}>
          <h2 id={id ? `${id}-title` : undefined}>{title}</h2>
          {sub ? <p>{sub}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Server hali bermaydigan qism: blok o'rnida qoladi, halol izoh bilan (soxta son yo'q). */
export function NotServed({ text, testId }: { text: string; testId?: string }) {
  return (
    <div className={styles.notServed} role="note" data-testid={testId ?? 'not-served'}>
      <CloudOff aria-hidden />
      <span>{text}</span>
    </div>
  );
}

function Kpi({ label, value, unit, sub, testId }: { label: string; value: string; unit?: string; sub: ReactNode; testId: string }) {
  return (
    <div className={styles.kpi} data-testid={testId}>
      <span className={styles.kpiLabel}>{label}</span>
      <span className={styles.kpiValue}>{value}{unit ? <span className={styles.kpiUnit}> {unit}</span> : null}</span>
      <span className={styles.kpiSub}>{sub}</span>
    </div>
  );
}

/** «Natija» (BE-46 `groupBy=AFFILIATE`, FE-22 «Hisobot: sotuvchi» bilan bir so'rov va kesh): 6 ko'rsatkich. */
export function ResultsBlock({ stats, period, today, onPeriod, updatedAt, loading, error, createdAt }: {
  stats: SellerStats | null;
  period: Period;
  today: string;
  onPeriod: (period: Period) => void;
  updatedAt: number;
  loading: boolean;
  error: ReactNode;
  createdAt: string;
}) {
  const { t } = useTranslation();
  const range = rangeText(period.from, period.to);
  const none = !loading && !error && (!stats || (stats.leads === 0 && !stats.clicks));
  const s = stats ?? { clicks: 0, leads: 0, validLeads: 0, validLeadRate: null, confirmed: 0, approveRate: null, delivered: 0, refused: 0, saleRate: null, inTransit: null, income: 0, epc: null, invalid: 0, duplicates: 0, inReview: null };
  const finished = s.delivered + s.refused;
  const [now] = useState(() => Date.now());
  const fresh = now - Date.parse(createdAt) < 86_400_000;
  return (
    <Block
      id="natija"
      title={t('sel.res.title')}
      sub={none && fresh ? t('sel.res.subNew', { range, at: tashkentDateTime(createdAt) }) : t('sel.res.sub', { range, time: tashkentClock(updatedAt || now) })}
      action={<PeriodPicker period={period} today={today} onChange={onPeriod} icon={CalendarDays} />}
      testId="seller-results"
    >
      {error ?? (
        <>
          <div className={styles.kpis} aria-busy={loading || undefined}>
            <Kpi testId="kpi-clicks" label={t('sel.res.clicks')} value={loading ? '…' : num(s.clicks ?? 0)} sub={none ? t('sel.res.noPages') : t('sel.res.clicksSub')} />
            <Kpi testId="kpi-leads" label={t('sel.res.leads')} value={loading ? '…' : num(s.leads)} sub={none ? '—' : t('sel.res.leadsSub')} />
            <Kpi testId="kpi-valid" label={t('sel.res.valid')} value={loading || none ? (loading ? '…' : '—') : num(s.validLeads)} sub={none ? t('sel.res.noLeads') : t('sel.res.validSub', { rate: pct(s.validLeadRate) })} />
            <Kpi testId="kpi-confirmed" label={t('sel.res.confirmed')} value={loading || none ? (loading ? '…' : '—') : num(s.confirmed)} sub={none ? t('sel.res.noLeads') : t('sel.res.confirmedSub', { rate: pct(s.approveRate), part: num(s.confirmed), whole: num(s.validLeads) })} />
            <Kpi
              testId="kpi-delivered"
              label={t('sel.res.delivered')}
              value={loading || none ? (loading ? '…' : '—') : num(s.delivered)}
              sub={none ? t('sel.res.noLeads') : finished
                ? t('sel.res.deliveredSub', { rate: pct(s.saleRate), part: num(s.delivered), whole: num(finished), refused: num(s.refused) })
                : s.inTransit ? t('sel.res.deliveredTransit', { count: s.inTransit }) : t('sel.res.deliveredNone')}
            />
            <Kpi
              testId="kpi-income"
              label={t('sel.res.income')}
              value={loading ? '…' : num(s.income)}
              unit={t('sel.unit')}
              sub={none ? '—' : s.epc !== null && s.clicks ? t('sel.res.epc', { epc: num(s.epc), income: num(s.income), clicks: num(s.clicks) }) : t('sel.res.incomeSub')}
            />
          </div>
          {none ? (
            <div className={styles.infoNote} data-testid="seller-results-empty">
              <ChartNoAxesColumn aria-hidden />
              <p><strong>{t('sel.res.emptyTitle')}</strong> {t('sel.res.emptyText')}</p>
            </div>
          ) : null}
        </>
      )}
    </Block>
  );
}

/** «Lidlar» (BE-42 `GET /admin/leads?affiliateId`): mijoz raqami faqat oxirgi 4 raqam bilan; sub1 — taklif. */
export function LeadsBlock({ sellerId, period, phone }: { sellerId: string; period: Period; phone: boolean }) {
  const { t } = useTranslation();
  const [openedAt] = useState(() => Date.now());
  const query = useQuery({
    queryKey: ['admin-sellers', 'leads', sellerId, period.from, period.to],
    queryFn: ({ signal }) => getAdminLeads({ affiliateId: sellerId, from: period.from, to: period.to, sort: '-createdAt', page: 1, limit: LEADS_LIMIT }, signal),
    retry: 1,
  });
  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  return (
    <Block id="lidlar" title={t('sel.leads.title')} sub={t('sel.leads.sub')} testId="seller-leads">
      {query.isError ? <NotServed text={t('sel.leads.error')} /> : !query.data ? <div className={styles.skeleton}><span /><span /></div> : items.length ? (
        <>
          {phone ? (
            <ul className={styles.rowList}>
              {items.map((lead) => {
                const sub1 = (lead as { sub1?: string | null }).sub1;
                return (
                  <li key={lead.id} data-testid={`seller-lead-${lead.id}`}>
                    <span className={styles.rowTop}>
                      <Link to={`/admin/leads/${encodeURIComponent(lead.id)}`} className={styles.plainLink}>{leadNumber(lead.id)}</Link>
                      <StatusBadge family="lead" code={lead.status} />
                    </span>
                    <span className={styles.rowMain}><strong>{lead.phoneMasked}</strong>{lead.streamCode ? ` · ${t('sel.leads.page', { code: lead.streamCode })}` : ''}</span>
                    <span className={styles.rowSub}>{[sub1 ? t('sel.leads.sub1', { value: sub1 }) : sub1 === null ? t('sel.leads.noSub1') : null, tashkentDateTime(lead.createdAt)].filter(Boolean).join(' · ')}</span>
                  </li>
                );
              })}
            </ul>
          ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <caption className={styles.visuallyHidden}>{t('sel.leads.title')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('sel.leads.col.time')}</th>
                  <th scope="col">{t('sel.leads.col.lead')}</th>
                  <th scope="col">{t('sel.leads.col.page')}</th>
                  <th scope="col">{t('sel.leads.col.sub1')}</th>
                  <th scope="col">{t('sel.leads.col.customer')}</th>
                  <th scope="col">{t('sel.leads.col.status')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((lead) => {
                  const sub1 = (lead as { sub1?: string | null }).sub1;
                  return (
                    <tr key={lead.id} data-testid={`seller-lead-${lead.id}`}>
                      <td className={styles.stackCell}><span className={styles.main}>{tashkentClock(Date.parse(lead.createdAt))}</span><span className={styles.sub}>{tashkentDay(lead.createdAt)}</span></td>
                      <td><Link to={`/admin/leads/${encodeURIComponent(lead.id)}`} className={styles.plainLink}>{leadNumber(lead.id)}</Link></td>
                      <td>{lead.streamCode ? <CodeBadge>{lead.streamCode}</CodeBadge> : '—'}</td>
                      <td>{sub1 || '—'}</td>
                      <td className={styles.num}>{lead.phoneMasked}</td>
                      <td><StatusBadge family="lead" code={lead.status} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          )}
          <div className={styles.blockFoot}>
            <span>{t('sel.leads.foot', { shown: items.length, total, time: tashkentClock(query.dataUpdatedAt || openedAt) })}</span>
            <Link to={`/admin/leads?affiliate=${encodeURIComponent(sellerId)}`} className={styles.link}>{t('sel.leads.all')}<ArrowRight aria-hidden /></Link>
          </div>
        </>
      ) : <p className={styles.emptyLine}>{t('sel.leads.empty')}</p>}
    </Block>
  );
}

const LEDGER_TONE: Record<SellerLedgerEntry['column'], 'warning' | 'success' | 'neutral' | 'danger'> = { HOLD: 'warning', AVAILABLE: 'success', PAID: 'neutral', REVERSED: 'danger' };

function ledgerTitle(entry: SellerLedgerEntry, t: Translate): string {
  if (entry.kind === 'WITHDRAWAL') return t('sel.ledger.withdrawal');
  if (entry.kind === 'TRANSFER') return t('sel.ledger.transfer');
  const lead = entry.leadId ? leadNumber(entry.leadId) : '';
  return t(entry.kind === 'REVERSAL' ? 'sel.ledger.reversal' : 'sel.ledger.delivered', { lead });
}

const WD_OPEN = new Set(['REQUESTED', 'APPROVED', 'PAYING']);

/** «Balans» (BE-22 hisobi): mavjud va ushlab turilgan, davr daromadi, pul yechish, oxirgi yozuvlar (taklif). */
export function BalanceBlock({ profile, stats, profileUpdatedAt, phone }: { profile: SellerProfile; stats: SellerStats | null; profileUpdatedAt: number; phone: boolean }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [openedAt] = useState(() => Date.now());
  const ledger = useSellerLedgerQuery(profile.id, expanded ? LEDGER_ALL : LEDGER_LIMIT);
  const withdrawals = useWithdrawalsQuery({ affiliateId: profile.id, page: 1, limit: 5 });
  const { available, hold } = profile.balance;
  const ledgerData = ledger.data && !isMissing(ledger.data) ? ledger.data : null;
  const lastWithdrawal = withdrawals.data?.items[0] ?? null;
  const openWithdrawal = withdrawals.data?.items.find((item) => WD_OPEN.has(item.status)) ?? null;
  const at = profile.balance.at ? Date.parse(profile.balance.at) : profileUpdatedAt;
  const withdrawalText = withdrawals.isError ? '—'
    : !withdrawals.data ? '…'
      : openWithdrawal ? t('sel.bal.wdOpen', { amount: sum(openWithdrawal.amount), status: t(`sel.wd.${openWithdrawal.status}`) })
        : lastWithdrawal ? t('sel.bal.wdLast', { amount: sum(lastWithdrawal.amount), date: tashkentDay(lastWithdrawal.createdAt), status: t(`sel.wd.${lastWithdrawal.status}`) })
          : t('sel.bal.wdNone');
  // «Hamma N yozuv»: kompyuterda sarlavha yonida, telefonda blok oxirida (admin-sotuvchi-karta.mobil).
  const allToggle = ledgerData && ledgerData.total > LEDGER_LIMIT ? (
    <button type="button" className={phone ? styles.footToggle : styles.linkButton} aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
      {expanded ? t('sel.bal.less') : t('sel.bal.all', { count: ledgerData.total })}
      {phone ? <ChevronRight aria-hidden /> : null}
    </button>
  ) : null;
  return (
    <Block
      id="balans"
      title={t('sel.bal.title')}
      sub={t('sel.bal.sub', { time: tashkentClock(at || openedAt) })}
      action={phone ? null : allToggle}
      testId="seller-balance"
    >
      <div className={styles.balanceGrid}>
      <div className={styles.balanceCol}>
      <div className={styles.balanceMain}>
        <span className={styles.balanceLabel}>{t('sel.bal.available')}</span>
        {available === null ? (
          <>
            <span className={styles.balanceValue} data-testid="balance-available">—</span>
            <span className={styles.balanceSub}>{t('sel.bal.availableMissing')}</span>
          </>
        ) : (
          <>
            <span className={styles.balanceValue} data-danger={available < 0 || undefined} data-testid="balance-available">{t('sel.sum', { amount: sum(available) })}</span>
            <span className={styles.balanceSub} data-danger={available < 0 || undefined}>{t(available < 0 ? 'sel.bal.negativeSub' : 'sel.bal.availableSub')}</span>
          </>
        )}
      </div>
      <div className={styles.balanceMain} data-second>
        <span className={styles.balanceLabel}>{t('sel.bal.hold')}</span>
        <span className={styles.balanceValueSmall} data-testid="balance-hold">{hold === null ? '—' : t('sel.sum', { amount: sum(hold) })}</span>
        <span className={styles.balanceSub}>{hold === null ? t('sel.bal.holdMissing') : t('sel.bal.holdSub')}</span>
      </div>
      {available !== null && available < 0 ? (
        <div className={styles.warnNote} role="note"><TriangleAlert aria-hidden /><p><strong>{t('sel.bal.negativeTitle')}</strong> {t('sel.bal.negativeText', { amount: sum(Math.abs(available)) })}</p></div>
      ) : null}
      <dl className={styles.pairs}>
        <div><dt>{t('sel.bal.income')}</dt><dd>{stats ? t('sel.sum', { amount: sum(stats.income) }) : '—'}</dd></div>
        <div><dt>{t('sel.bal.delivered')}</dt><dd>{stats ? t('sel.bal.count', { count: stats.delivered }) : '—'}</dd></div>
        <div><dt>{t('sel.bal.withdrawal')}</dt><dd data-testid="balance-withdrawal">{withdrawalText}</dd></div>
      </dl>
      </div>
      <div className={styles.balanceCol}>
      <div className={styles.ledger}>
        <h3>{t('sel.bal.recent')}</h3>
        {ledger.isPending ? <div className={styles.skeleton}><span /></div> : !ledgerData ? (
          <NotServed text={t('sel.bal.ledgerMissing')} testId="ledger-not-served" />
        ) : ledgerData.items.length ? (
          <ul>
            {ledgerData.items.map((entry) => (
              <li key={entry.id}>
                <span className={styles.ledgerTop}>
                  <strong>{ledgerTitle(entry, t)}</strong>
                  <strong data-danger={entry.amount < 0 || undefined}>{`${entry.amount > 0 ? '+' : ''}${t('sel.sum', { amount: sum(entry.amount) })}`}</strong>
                </span>
                <span className={styles.ledgerBottom}>
                  <span>{[tashkentDateTime(entry.at), entry.streamCode, entry.markup ? t('sel.ledger.markup', { amount: formatMoney(entry.markup) }) : null].filter(Boolean).join(' · ')}</span>
                  <Badge tone={LEDGER_TONE[entry.column]}>{t(`sel.ledger.col.${entry.column}`)}</Badge>
                </span>
              </li>
            ))}
          </ul>
        ) : <p className={styles.emptyLine}>{t('sel.bal.ledgerEmpty')}</p>}
      </div>
      <p className={styles.footnote}>{t('sel.bal.rules')}</p>
      </div>
      </div>
      {phone ? allToggle : null}
    </Block>
  );
}

/**
 * «Sahifalar»: BE-55 kartasidagi `streams` (100 tagacha, yangisi oldin) va `streamsTotal`. Karta sahifalarni bermasa
 * (yig'ilgan karta yoki manba ishlamadi) — `GET /admin/streams?affiliateId`.
 */
export function StreamsBlock({ profile, phone, tablet, onAction, onSelect }: { profile: SellerProfile; phone: boolean; tablet: boolean; onAction: (stream: SellerStream, action: StreamAction) => void; onSelect: (stream: SellerStream) => void }) {
  const { t } = useTranslation();
  const sellerId = profile.id;
  const fromCard = profile.streams !== null;
  const query = useStreamsQuery({ affiliateId: sellerId, page: 1, limit: 100 }, !fromCard);
  const listed = query.data && !isMissing(query.data) ? query.data : null;
  const data = fromCard ? { items: profile.streams ?? [], total: profile.streamsTotal ?? profile.streams?.length ?? 0 } : listed;
  const pending = !fromCard && query.isPending;
  // Dizayn: «hammasi «X» offerida»; bir necha offer bo'lsa — offerlar soni.
  const streamsSub = (items: SellerStream[]) => {
    const products = new Set(items.map((item) => item.productName));
    return products.size === 1 ? t('sel.streams.subOne', { product: items[0].productName }) : t('sel.streams.subMany', { count: products.size });
  };
  const missingFields = Boolean(data?.items.some((item) => item.sales === null || item.integrations === null || item.markup === null));
  return (
    <Block
      id="sahifalar"
      title={data ? t('sel.streams.title', { count: data.total }) : t('sel.streams.titlePlain')}
      sub={data?.items.length ? streamsSub(data.items) : undefined}
      action={<Link to={`/admin/sellers/pages?sotuvchi=${encodeURIComponent(sellerId)}`} className={styles.link}>{t('sel.streams.tab')}<ArrowRight aria-hidden /></Link>}
      testId="seller-streams"
    >
      {pending ? <div className={styles.skeleton}><span /><span /></div>
        : !fromCard && query.isError ? <NotServed text={t('sel.streams.error')} />
          : !data ? <NotServed text={t(profile.unavailable.includes('streams') ? 'sel.streams.error' : 'sel.streams.missing')} testId="streams-not-served" />
            : data.items.length ? (
              <>
                {phone ? <StreamsCards items={data.items} variant="card" onSelect={onSelect} /> : <StreamsTable items={data.items} variant="card" compact={tablet} onAction={onAction} />}
                <p className={styles.footnote}>{t('sel.streams.foot')}{tablet ? ` ${t('sel.streams.footTablet')}` : ''}{missingFields ? ` ${t('sel.streams.footMissing')}` : ''}</p>
              </>
            ) : (
              <div className={styles.emptyBox} data-testid="streams-empty">
                <FileText aria-hidden />
                <div><strong>{t('sel.streams.emptyTitle')}</strong><p>{t('sel.streams.emptyText')}</p></div>
              </div>
            )}
    </Block>
  );
}

/** «Lid API kalitlari va postback» (taklif `GET /admin/sellers/{id}/api-keys`). */
export function KeysBlock({ sellerId, phone, onRevoke }: { sellerId: string; phone: boolean; onRevoke: (key: { id: string; name: string; last4: string; createdAt: string; revokedAt: string | null }) => void }) {
  const { t } = useTranslation();
  const query = useSellerIntegrationsQuery(sellerId);
  const data = query.data && !isMissing(query.data) ? query.data : null;
  const journal = data?.journal ?? null;
  return (
    <Block id="kalitlar" title={t('sel.keys.title')} sub={t('sel.keys.sub')} testId="seller-keys">
      {query.isPending ? <div className={styles.skeleton}><span /></div> : query.isError ? <NotServed text={t('sel.keys.error')} /> : !data ? <NotServed text={t('sel.keys.missing')} testId="keys-not-served" /> : (
        <>
          {data.keys.length && phone ? (
            <ul className={styles.rowList}>
              {data.keys.map((key) => (
                <li key={key.id} data-testid={`seller-key-${key.id}`}>
                  <span className={styles.rowTop}>
                    <strong>{key.name}</strong>
                    {key.revokedAt ? <Badge tone="neutral">{t('sel.keys.revoked')}</Badge> : <Badge tone="success" icon={ShieldCheck}>{t('sel.keys.active')}</Badge>}
                  </span>
                  <span className={styles.rowSub}>{`••••${key.last4} · ${t('sel.keys.createdAt', { date: tashkentDay(key.createdAt) })}`}</span>
                  {key.revokedAt ? null : <button type="button" className={`${styles.dangerSoft} ${styles.rowAction}`} onClick={() => onRevoke(key)}><KeyRound aria-hidden />{t('sel.keys.revoke')}</button>}
                </li>
              ))}
            </ul>
          ) : data.keys.length ? (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <caption className={styles.visuallyHidden}>{t('sel.keys.title')}</caption>
                <thead><tr><th scope="col">{t('sel.keys.col.name')}</th><th scope="col">{t('sel.keys.col.key')}</th><th scope="col">{t('sel.keys.col.created')}</th><th scope="col">{t('sel.keys.col.status')}</th><th scope="col" className={styles.endCol}>{t('sel.keys.col.action')}</th></tr></thead>
                <tbody>
                  {data.keys.map((key) => (
                    <tr key={key.id} data-testid={`seller-key-${key.id}`}>
                      <td className={styles.main}>{key.name}</td>
                      <td className={styles.num}>{`••••${key.last4}`}</td>
                      <td className={styles.num}>{tashkentDay(key.createdAt)}</td>
                      <td>{key.revokedAt ? <Badge tone="neutral">{t('sel.keys.revoked')}</Badge> : <Badge tone="success" icon={ShieldCheck}>{t('sel.keys.active')}</Badge>}</td>
                      <td className={styles.endCol}>
                        {key.revokedAt ? '—' : <button type="button" className={styles.dangerSoft} onClick={() => onRevoke(key)}><KeyRound aria-hidden />{t('sel.keys.revoke')}</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className={styles.emptyLine}>{t('sel.keys.empty')}</p>}
          <p className={styles.footnote}>{t('sel.keys.foot')}</p>
          <div className={styles.journal}>
            <div className={styles.journalHead}><h3>{t('sel.keys.journal')}</h3>{journal ? <span>{t('sel.keys.journalAt', { code: journal.streamCode ?? '—', time: journal.at ? tashkentClock(Date.parse(journal.at)) : '—' })}</span> : null}</div>
            {journal ? (
              <dl className={styles.pairs}>
                <div><dt>{t('sel.keys.postback')}</dt><dd>{t('sel.keys.sent', { count: journal.postback })}</dd></div>
                <div><dt>{t('sel.keys.capi')}</dt><dd>{t('sel.keys.sent', { count: journal.capi })}</dd></div>
                <div><dt>{t('sel.keys.lastError')}</dt><dd data-danger={journal.lastError ? true : undefined}>{journal.lastError ? [tashkentDateTime(journal.lastError.at), journal.lastError.leadId ? leadNumber(journal.lastError.leadId) : null, journal.lastError.attempts, journal.lastError.status ? t('sel.keys.status', { status: journal.lastError.status }) : null].filter(Boolean).join(' · ') : t('sel.keys.noError')}</dd></div>
              </dl>
            ) : <p className={styles.emptyLine}>{t('sel.keys.journalEmpty')}</p>}
          </div>
        </>
      )}
    </Block>
  );
}

/** «Audit jurnalidan» (BE-27 `GET /admin/audit?entityType=User&entityId`): pul, rol va bloklash yozuvlari. */
export function AuditBlock({ sellerId }: { sellerId: string }) {
  const { t } = useTranslation();
  const query = useUserHistoryQuery(sellerId);
  const items = (query.data ?? []).slice(0, 3);
  return (
    <Block
      id="audit"
      title={t('sel.audit.title')}
      sub={t('sel.audit.sub')}
      action={<Link to={`/admin/audit?entityType=User&entityId=${encodeURIComponent(sellerId)}`} className={styles.link}>{t('sel.audit.all')}<ArrowRight aria-hidden /></Link>}
      testId="seller-audit"
    >
      {query.isError ? <NotServed text={t('sel.audit.error')} /> : !query.data ? <div className={styles.skeleton}><span /></div> : items.length ? (
        <ul className={styles.feed}>
          {items.map((entry) => {
            const text = auditText(entry, t);
            return (
              <li key={entry.id}>
                <strong>{text.title}</strong>
                <span>{[tashkentDateTime(entry.createdAt), entry.actorName ? shortPersonName(entry.actorName) : t('sel.audit.system'), text.detail].filter(Boolean).join(' · ')}</span>
              </li>
            );
          })}
        </ul>
      ) : <p className={styles.emptyLine}>{t('sel.audit.empty')}</p>}
    </Block>
  );
}

/** «Profil va hujjatlar»: telefon (niqoblangan), JShShIR (oxirgi 4), faoliyat, oferta va karta (taklif), ro'yxat sanasi. */
export function ProfileBlock({ profile }: { profile: SellerProfile }) {
  const { t } = useTranslation();
  const se = profile.selfEmployed;
  const ready = se?.status === 'VERIFIED';
  const row = (label: string, value: ReactNode, sub?: ReactNode, testId?: string) => (
    <div data-testid={testId}>
      <dt>{label}</dt>
      <dd><span className={styles.main}>{value}</span>{sub ? <span className={styles.sub}>{sub}</span> : null}</dd>
    </div>
  );
  return (
    <Block id="profil" title={t('sel.prof.title')} sub={ready ? t('sel.prof.ready') : t('sel.prof.notReady')} testId="seller-profile">
      <dl className={styles.profile}>
        {row(t('sel.prof.phone'), maskSellerPhone(profile.phone), profile.phoneVerifiedAt ? t('sel.prof.phoneSub', { date: tashkentDay(profile.phoneVerifiedAt) }) : t('sel.prof.phoneSms'), 'profile-phone')}
        {row(t('sel.prof.pinfl'), se?.pinflLast4 ? `···· ${se.pinflLast4}` : '—', se ? [t(`sel.prof.se.${se.status}`), se.checkedAt ? tashkentDateTime(se.checkedAt) : null].filter(Boolean).join(' · ') : t('sel.se.unknown'))}
        {row(t('sel.prof.activity'), se?.activity || '—', se?.activity ? t('sel.prof.activitySub') : undefined)}
        {row(t('sel.prof.offer'), profile.offer ? t('sel.prof.offerVersion', { version: profile.offer.version }) : '—', profile.offer ? t('sel.prof.offerSub', { at: tashkentDateTime(profile.offer.acceptedAt) }) : profile.offer === undefined ? t('sel.prof.notServed') : undefined)}
        {row(t('sel.prof.card'), profile.payoutCard ? [profile.payoutCard.system, `···· ${profile.payoutCard.mask.slice(-4)}`].filter(Boolean).join(' ') : '—', profile.payoutCard ? t('sel.prof.cardSub', { date: profile.payoutCard.addedAt ? tashkentDay(profile.payoutCard.addedAt) : '—' }) : profile.payoutCard === undefined ? t('sel.prof.notServed') : t('sel.prof.noCard'))}
        {row(t('sel.prof.registered'), tashkentDay(profile.createdAt), t('sel.prof.registeredSub'))}
      </dl>
    </Block>
  );
}

const ACTION_TONE: Partial<Record<FraudAction['action'], 'warning' | 'danger' | 'success' | 'neutral'>> = {
  WARN: 'warning', HOLD_FEE: 'warning', STOP_STREAM: 'danger', BLOCK_AFFILIATE: 'danger', RELEASE_FEE: 'success', DISMISS: 'neutral',
};

/** «Choralar» (BE-35 `GET /admin/fraud/actions?affiliateId`): har qaror sababi va dalili bilan, o'chirilmaydi. */
export function ActionsBlock({ sellerId }: { sellerId: string }) {
  const { t } = useTranslation();
  const query = useFraudActionsQuery({ affiliateId: sellerId, page: 1, limit: 5 });
  const items = query.data?.items ?? [];
  const names = usePersonNames(items.filter((item) => !item.actorName).map((item) => item.actorId));
  const who = (item: FraudAction) => (item.actorId ? (item.actorName ? shortPersonName(item.actorName) : names.get(item.actorId) ?? null) : t('sel.audit.system'));
  return (
    <Block
      id="choralar"
      title={t('sel.act.title')}
      sub={t('sel.act.sub')}
      action={<Link to="/admin/fraud" className={styles.link}>{t('sel.act.center')}<ArrowRight aria-hidden /></Link>}
      testId="seller-actions"
    >
      {query.isError ? <NotServed text={t('sel.act.error')} /> : !query.data ? <div className={styles.skeleton}><span /></div> : items.length ? (
        <ul className={styles.feed}>
          {items.map((item) => (
            <li key={item.id} data-testid={`seller-action-${item.id}`}>
              <span className={styles.feedTop}>
                <strong>{t(`fr.action.${item.action}`)}</strong>
                <Badge tone={ACTION_TONE[item.action] ?? 'neutral'}>{item.rule ? t(`fr.rule.${item.rule}`) : t(`fr.action.${item.action}`)}</Badge>
              </span>
              <span>{[tashkentDateTime(item.createdAt), who(item), item.reason].filter(Boolean).join(' · ')}</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className={styles.emptyBox} data-testid="seller-actions-empty">
          <ShieldCheck aria-hidden />
          <div><strong>{t('sel.act.emptyTitle')}</strong><p>{t('sel.act.emptyText')}</p></div>
        </div>
      )}
    </Block>
  );
}

