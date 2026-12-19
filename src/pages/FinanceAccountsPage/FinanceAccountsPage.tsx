import { App, Dropdown } from 'antd';
import { ChevronDown, Download, EllipsisVertical, History, Inbox, Moon } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useCurrentUserQuery } from '../../features/auth/api/useCurrentUserQuery';
import { useMinuteNow } from '../../features/adminFraud/ui/useMinuteNow';
import { isRouteMissing } from '../../features/financeAccounts/api/accountsApi';
import {
  useAccountsExportMutation,
  useAccountsQuery,
  useAccountsSummaryQuery,
  useBalanceCheckQuery,
  useOpenWithdrawalsQuery,
  useReturnWindowQuery,
} from '../../features/financeAccounts/api/accountsQueries';
import { diffTypes, money, TYPE_ORDER } from '../../features/financeAccounts/lib/ledgerView';
import type { AccountRow, AccountsQuery, AccountType, BalanceCheck } from '../../features/financeAccounts/model/accountTypes';
import { EntriesPanel } from '../../features/financeAccounts/ui/EntriesPanel';
import { isMissing, accountStyles as styles, useAccountName, useCheckLabel, useDelayed } from '../../features/financeAccounts/ui/helpers';
import { useTariffNoteQuery } from '../../features/financeReconciliation/api/reconciliationQueries';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import { shortPersonName } from '../../shared/lib/personName';
import { tashkentClock, tashkentDate } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { Dialog } from '../../shared/ui/Dialog/Dialog';
import { usePageBack, usePageTitle } from '../../shared/ui/PageHeader/pageTitle';
import { SverkaBanner } from '../FinanceWithdrawalsPage/components/SverkaBanner';
import { AccountCard } from './components/AccountCard';
import { ACCOUNTS_PAGE, AccountsList } from './components/AccountsList';
import { BalancesSummary } from './components/BalancesSummary';
import { OrderTrail } from './components/OrderTrail';

type Section = 'BALANCES' | 'TRAIL';
type ExportFormat = 'csv' | 'pdf';

/** Ochiq yozuvlar paneli: hisob va sarlavha uchun balanslar. */
interface PanelTarget {
  id: string;
  type: AccountType;
  name: string;
  hold: number;
  available: number;
}

/** Telefonda ro'yxat «Yana 9 ta hisob» bilan o'sadi (bitta so'rovda 99 tagacha — `limit` ≤ 100). */
const PHONE_MAX = 99;

const DEFAULT_QUERY: AccountsQuery = { group: 'SELLERS', entries: 'WITH', sort: '-available', page: 1, limit: ACCOUNTS_PAGE };

/**
 * Moliya «Hisoblar» (moliya-hisoblar №221, moliya-pul-izi №222): «Qoldiqlar» — har hisob qoldig'i yozuvlar
 * yig'indisiga teng (MOL-1), kechki tekshiruv belgisi, hisob turlari, hisoblar ro'yxati va tanlangan hisob kartasi;
 * «Pul izi» — buyurtma raqami bo'yicha taqsimot, hodisalar va Elchi o'tkazmasi. URL: `?bolim=izi&buyurtma=L-1071`,
 * `?hisob=<id>`, pul yechish sahifasidan `?sotuvchi=<affiliateId>`. Telefonda tanlangan hisob — to'liq sahifa (R8).
 */
export default function FinanceAccountsPage() {
  const phone = useMediaQuery('(max-width: 767.98px)');
  const role = useCurrentUserQuery().data?.role;
  const [params, setParams] = useSearchParams();
  const section: Section = params.get('bolim') === 'izi' ? 'TRAIL' : 'BALANCES';
  const accountParam = params.get('hisob');
  const sellerParam = params.get('sotuvchi');
  const orderParam = params.get('buyurtma');

  const patchParams = (patch: Record<string, string | null>, replace = true) => {
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(patch)) {
        if (value === null) next.delete(key);
        else next.set(key, value);
      }
      return next;
    }, { replace });
  };

  // Pul yechish sahifasidan: `?sotuvchi=<affiliateId>` — shu sotuvchi hisobi tanlanadi.
  const sellerLookup = useAccountsQuery({ group: 'SELLERS', search: sellerParam ?? '', sort: '-available', page: 1, limit: 1 }, Boolean(sellerParam));
  const sellerRow = sellerParam && sellerLookup.data && !isMissing(sellerLookup.data) ? sellerLookup.data.items[0] ?? null : null;
  const sellerDone = Boolean(sellerParam) && (sellerLookup.isSuccess || sellerLookup.isError);
  useEffect(() => {
    if (!sellerDone) return;
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.delete('sotuvchi');
      if (sellerRow) next.set('hisob', sellerRow.id);
      return next;
    }, { replace: true });
  }, [sellerDone, sellerRow, setParams]);

  if (phone && section === 'BALANCES' && accountParam) {
    return <PhoneAccountPage accountId={accountParam} />;
  }
  return (
    <AccountsBoard
      phone={phone}
      section={section}
      accountParam={accountParam}
      orderParam={orderParam}
      canOpenOrder={role === 'SUPERADMIN'}
      onSection={(next) => patchParams({ bolim: next === 'TRAIL' ? 'izi' : null }, false)}
      onAccount={(id, push) => patchParams({ hisob: id, bolim: null }, !push)}
      onOrder={(number) => patchParams({ buyurtma: number, bolim: 'izi' }, false)}
    />
  );
}

interface BoardProps {
  phone: boolean;
  section: Section;
  accountParam: string | null;
  orderParam: string | null;
  canOpenOrder: boolean;
  onSection: (section: Section) => void;
  onAccount: (id: string, push: boolean) => void;
  onOrder: (number: string | null) => void;
}

function AccountsBoard({ phone, section, accountParam, orderParam, canOpenOrder, onSection, onAccount, onOrder }: BoardProps) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const nameOf = useAccountName();
  const checkLabel = useCheckLabel();
  const now = useMinuteNow();
  const [query, setQuery] = useState<AccountsQuery>(DEFAULT_QUERY);
  const [search, setSearch] = useState('');
  const [phoneLimit, setPhoneLimit] = useState(ACCOUNTS_PAGE);
  const [panel, setPanel] = useState<PanelTarget | null>(null);
  const [sheet, setSheet] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const debounced = useDebouncedValue(search.trim(), 300);

  const balances = section === 'BALANCES';
  const listQuery = useMemo<AccountsQuery>(() => ({
    ...query,
    search: debounced || undefined,
    ...(phone ? { page: 1, limit: phoneLimit } : {}),
  }), [query, debounced, phone, phoneLimit]);

  const summary = useAccountsSummaryQuery();
  const check = useBalanceCheckQuery();
  const withdrawals = useOpenWithdrawalsQuery();
  const returnDays = useReturnWindowQuery().data ?? null;
  const refusalFee = useTariffNoteQuery().data?.refusalFee ?? null;
  const list = useAccountsQuery(listQuery, balances);
  const exporter = useAccountsExportMutation();
  const showSkeleton = useDelayed(summary.isPending || list.isPending);

  const summaryData = summary.data && !isMissing(summary.data) ? summary.data : null;
  const latestCheck = check.data && !isMissing(check.data) ? check.data : null;
  const listData = list.data && !isMissing(list.data) ? list.data : null;
  const pilot = Boolean(summaryData && summaryData.withEntries === 0);
  const diffs = diffTypes(latestCheck, TYPE_ORDER);

  // Tanlangan hisob: URL dagi, bo'lmasa — mavjudi manfiy birinchi hisob, bo'lmasa ro'yxat boshi (faqat desktop/planshet).
  const fallback = listData?.items.find((row) => row.available < 0) ?? listData?.items[0] ?? null;
  const selectedId = accountParam ?? (phone ? null : fallback?.id ?? null);
  const selectedRow = listData?.items.find((row) => row.id === selectedId) ?? null;

  const changeQuery = (patch: Partial<AccountsQuery>) => {
    setQuery((current) => ({ ...current, ...patch }));
    if (patch.group || 'entries' in patch) setPhoneLimit(ACCOUNTS_PAGE);
  };
  const changeSearch = (value: string) => {
    setSearch(value);
    setQuery((current) => ({ ...current, page: 1 }));
    setPhoneLimit(ACCOUNTS_PAGE);
  };
  const openPanel = (account: Pick<AccountRow, 'id' | 'type' | 'ownerName' | 'hold' | 'available'>) => {
    setPanel({ id: account.id, type: account.type, name: nameOf(account.type, account.ownerName, shortPersonName), hold: account.hold, available: account.available });
  };

  const runExport = (format: ExportFormat) => {
    setSheet(false);
    setMenuOpen(false);
    exporter.mutate({ format, day: tashkentDate() }, {
      onSuccess: (file) => notification.success({
        title: t('fac.toast.exported'),
        description: summaryData ? t('fac.toast.exportedAccounts', { file: file.fileName, count: summaryData.accounts }) : file.fileName,
        placement: phone ? 'top' : 'bottomRight',
        duration: 5,
      }),
      onError: (error) => notification.error({
        title: t('fac.toast.exportFailed'),
        description: isRouteMissing(error) ? t('fac.notServed.export') : getApiErrorMessage(error),
        placement: phone ? 'top' : 'bottomRight',
      }),
    });
  };

  const exportItems = (['csv', 'pdf'] as const).map((format) => ({
    key: format,
    label: (
      <span className={styles.menuLabel}>
        <strong>{t(`fac.export.${format}`)}</strong>
        <span>{t(`fac.export.${format}Sub`)}</span>
      </span>
    ),
  }));

  const sections = (
    <div className={styles.tabs} role="tablist" aria-label={t('fac.sections')}>
      {(['BALANCES', 'TRAIL'] as const).map((value) => (
        <button
          key={value}
          type="button"
          role="tab"
          aria-selected={section === value}
          className={styles.pill}
          onClick={() => (section === value ? undefined : onSection(value))}
        >
          {t(value === 'BALANCES' ? 'fac.tab.balances' : 'fac.tab.trail')}
        </button>
      ))}
    </div>
  );

  let actions = null;
  if (balances && phone) {
    actions = (
      <button
        type="button"
        className={`${styles.button} ${styles.iconButton}`}
        aria-haspopup="dialog"
        aria-label={t('fac.actions.label')}
        title={t('fac.actions.label')}
        disabled={exporter.isPending}
        onClick={() => setSheet(true)}
        data-testid="fac-actions"
      >
        <EllipsisVertical aria-hidden />
      </button>
    );
  } else if (balances) {
    actions = (
      <div className={styles.actions}>
        <Dropdown
          trigger={['click']}
          placement="bottomRight"
          open={menuOpen}
          onOpenChange={setMenuOpen}
          menu={{ items: exportItems, onClick: ({ key }) => runExport(key as ExportFormat) }}
        >
          <button type="button" className={styles.button} aria-haspopup="menu" aria-expanded={menuOpen} disabled={exporter.isPending} data-testid="fac-export">
            <Download aria-hidden />
            {t('fac.export.button')}
            <ChevronDown aria-hidden />
          </button>
        </Dropdown>
      </div>
    );
  }

  const diffAccount = pickDiffAccount(latestCheck, diffs.map((row) => row.type));

  let content;
  if (!balances) {
    content = <OrderTrail number={orderParam} phone={phone} canOpenOrder={canOpenOrder} onFind={onOrder} onOpenAccount={(id) => onAccount(id, true)} />;
  } else {
    content = (
      <>
        <BalancesSummary
          summary={summary}
          check={check}
          withdrawals={withdrawals}
          returnDays={returnDays}
          refusalFee={refusalFee}
          phone={phone}
          showSkeleton={showSkeleton}
        />
        {pilot ? (
          <section className={styles.card} data-testid="fac-pilot-empty">
            <div className={styles.empty}>
              <span className={styles.emptyIcon} aria-hidden><Inbox /></span>
              <h3>{t('fac.pilot.title')}</h3>
              <p>{t('fac.pilot.text')}</p>
              <Link className={styles.button} to="/finance">{t('fac.pilot.link')}</Link>
            </div>
          </section>
        ) : (
          <div className={styles.split}>
            <div className={styles.splitMain}>
              <AccountsList
                query={phone ? { ...query, page: 1, limit: phoneLimit } : query}
                result={list}
                search={search}
                selectedId={selectedId}
                phone={phone}
                showSkeleton={showSkeleton}
                onSearch={changeSearch}
                onQuery={changeQuery}
                onSelect={(row) => onAccount(row.id, phone)}
                onMore={phone && phoneLimit < PHONE_MAX ? () => setPhoneLimit((value) => Math.min(PHONE_MAX, value + ACCOUNTS_PAGE)) : undefined}
              />
            </div>
            {!phone && selectedId ? (
              <div className={styles.splitSide}>
                <AccountCard key={selectedId} accountId={selectedId} row={selectedRow} onAllEntries={openPanel} />
              </div>
            ) : null}
          </div>
        )}
      </>
    );
  }

  return (
    <div className={styles.page} data-layout={phone ? 'phone' : 'wide'}>
      {diffAccount ? (
        <DiffBanner diffs={diffs} label={checkLabel(latestCheck as BalanceCheck)} onOpen={() => openPanel(diffAccount)} />
      ) : (
        <SverkaBanner now={now} canOpen />
      )}
      <div className={styles.toolbar}>
        {sections}
        {actions}
      </div>
      {content}
      {panel ? (
        <EntriesPanel
          open
          accountId={panel.id}
          accountType={panel.type}
          title={t('fac.entries.title', { name: panel.name })}
          subtitle={t('fac.entries.sub', { type: t(`fac.typeOne.${panel.type}`), hold: money(panel.hold), available: money(panel.available) })}
          onClose={() => setPanel(null)}
        />
      ) : null}
      {sheet ? (
        <Dialog
          open
          title={t('fac.actions.title')}
          description={summaryData ? t('fac.actions.sub', { count: summaryData.accounts, time: tashkentClock(Date.parse(summaryData.asOf)) }) : undefined}
          icon={<EllipsisVertical />}
          onClose={() => setSheet(false)}
          testId="fac-actions-sheet"
        >
          <ul className={styles.menu} role="menu">
            {(['csv', 'pdf'] as const).map((format) => (
              <li key={format} role="none">
                <button type="button" role="menuitem" className={styles.menuItem} onClick={() => runExport(format)}>
                  <strong>{t(`fac.export.${format}`)}</strong>
                  <span>{t(`fac.export.${format}Sub`)}</span>
                </button>
              </li>
            ))}
          </ul>
        </Dialog>
      ) : null}
    </div>
  );
}

/** Kechki tekshiruvda farqi bor birinchi hisob (yozuvlar paneli shu hisobni ochadi). */
function pickDiffAccount(check: BalanceCheck | null, types: readonly AccountType[]): Pick<AccountRow, 'id' | 'type' | 'ownerName' | 'hold' | 'available'> | null {
  if (!check || !types.length) return null;
  const row = check.details.accounts.find((account) => account.type === types[0] && (account.hold !== account.holdSum || account.available !== account.availableSum));
  if (!row || row.type === 'COD_CLEARING') return null;
  return { id: row.accountId, type: row.type, ownerName: null, hold: row.hold, available: row.available };
}

/**
 * TC1: kechki tekshiruvda farq ≠ 0 — qizil banner (holatlar №1): qaysi hisob turi, qancha ko'p yoki kam, tekshiruv
 * kuni va «Yozuvlarni ochish». Farq bo'lsa sverka banneri o'rnida turadi (sverka farqi «Elchi sverkasi»da ko'rinadi).
 */
function DiffBanner({ diffs, label, onOpen }: { diffs: Array<{ type: AccountType; diff: number }>; label: string; onOpen: () => void }) {
  const { t } = useTranslation();
  const parts = diffs.map(({ type, diff }) => t(diff > 0 ? 'fac.diff.more' : 'fac.diff.less', { type: t(`fac.type.${type}`), amount: money(Math.abs(diff)) }));
  return (
    <div className={styles.banner} role="alert" data-testid="fac-diff-banner">
      <Moon aria-hidden />
      <p><strong>{t('fac.diff.title')}</strong> {parts.join('; ')}. {t('fac.diff.when', { when: label })} {t('fac.diff.alerted')}</p>
      <button type="button" className={styles.button} data-size="small" onClick={onOpen}><History aria-hidden />{t('fac.diff.open')}</button>
    </div>
  );
}

/** Telefon (R8): tanlangan hisob — to'liq sahifa, yuqorida «orqaga: Hisoblar». */
function PhoneAccountPage({ accountId }: { accountId: string }) {
  const { t } = useTranslation();
  const nameOf = useAccountName();
  const [panel, setPanel] = useState<PanelTarget | null>(null);
  const [title, setTitle] = useState<string | null>(null);
  const onLoaded = useCallback((account: AccountRow) => setTitle(nameOf(account.type, account.ownerName, shortPersonName)), [nameOf]);
  usePageBack({ path: '/finance/accounts', label: t('nav.accounts') });
  usePageTitle(title ?? t('nav.accounts'));
  return (
    <div className={styles.page} data-layout="phone">
      <AccountCard
        accountId={accountId}
        row={null}
        onLoaded={onLoaded}
        onAllEntries={(account) => setPanel({ id: account.id, type: account.type, name: nameOf(account.type, account.ownerName, shortPersonName), hold: account.hold, available: account.available })}
      />
      {panel ? (
        <EntriesPanel
          open
          accountId={panel.id}
          accountType={panel.type}
          title={t('fac.entries.title', { name: panel.name })}
          subtitle={t('fac.entries.sub', { type: t(`fac.typeOne.${panel.type}`), hold: money(panel.hold), available: money(panel.available) })}
          onClose={() => setPanel(null)}
        />
      ) : null}
    </div>
  );
}
