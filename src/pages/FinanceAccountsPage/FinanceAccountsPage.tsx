import { App, Dropdown } from 'antd';
import { ChevronDown, Download, EllipsisVertical, History, Inbox, Moon } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useCurrentUserQuery } from '../../features/auth/api/useCurrentUserQuery';
import { useMinuteNow } from '../../features/adminFraud/ui/useMinuteNow';
import { isRouteMissing } from '../../features/financeAccounts/api/accountsApi';
import {
  useAccountsExportMutation,
  useAccountsOverviewQuery,
  useLastWithdrawals,
  useOpenWithdrawalsQuery,
  useReturnWindowQuery,
} from '../../features/financeAccounts/api/accountsQueries';
import { diffTypes, isOwnerId, money, parseRefKey, refKey, TYPE_ORDER } from '../../features/financeAccounts/lib/ledgerView';
import type { AccountRef, AccountType, BalanceCheck, FinanceAccount } from '../../features/financeAccounts/model/accountTypes';
import { EntriesPanel } from '../../features/financeAccounts/ui/EntriesPanel';
import { accountStyles as styles, useAccountName, useCheckLabel, useDelayed } from '../../features/financeAccounts/ui/helpers';
import { useTariffNoteQuery } from '../../features/financeReconciliation/api/reconciliationQueries';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import { tashkentClock, tashkentDate } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { Dialog } from '../../shared/ui/Dialog/Dialog';
import { usePageBack, usePageTitle } from '../../shared/ui/PageHeader/pageTitle';
import { SverkaBanner } from '../FinanceWithdrawalsPage/components/SverkaBanner';
import { AccountCard } from './components/AccountCard';
import { AccountsList } from './components/AccountsList';
import { BalancesSummary } from './components/BalancesSummary';
import { OrderTrail } from './components/OrderTrail';
import { ACCOUNTS_PAGE, useAccountsList, visibleAccounts, type ListState } from './model/accountsList';

type Section = 'BALANCES' | 'TRAIL';
type ExportFormat = 'csv' | 'pdf';

/** Ochiq yozuvlar paneli: hisob va sarlavha uchun balanslar. */
interface PanelTarget {
  ref: AccountRef;
  name: string;
  hold: number;
  available: number;
}

/** Telefonda ro'yxat «Yana 9 ta hisob» bilan o'sadi (bitta so'rovda 99 tagacha — `limit` ≤ 100). */
const PHONE_MAX = 99;

const DEFAULT_STATE: ListState = { group: 'SELLERS', entries: 'WITH', search: '', sortDesc: true, page: 1, limit: ACCOUNTS_PAGE };

/**
 * Moliya «Hisoblar» (moliya-hisoblar №221, moliya-pul-izi №222): «Qoldiqlar» — har hisob qoldig'i yozuvlar
 * yig'indisiga teng (MOL-1), kechki tekshiruv belgisi, hisob turlari, hisoblar ro'yxati va tanlangan hisob kartasi;
 * «Pul izi» — buyurtma raqami bo'yicha taqsimot, hodisalar va Elchi o'tkazmasi. URL: `?bolim=izi&buyurtma=L-1071`,
 * `?hisob=AFFILIATE:42` (tizim hisobi — `ELCHI:-`), pul yechish sahifasidan `?sotuvchi=<affiliateId>` (backend havolasi
 * `?type=AFFILIATE&ownerId=42` bilan bir xil hisob). Telefonda tanlangan hisob — to'liq sahifa (R8).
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

  // Pul yechish sahifasidan: `?sotuvchi=<affiliateId>` — shu sotuvchi hisobi (`AFFILIATE:<id>`) tanlanadi.
  useEffect(() => {
    if (!sellerParam) return;
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.delete('sotuvchi');
      if (isOwnerId(sellerParam)) next.set('hisob', refKey({ type: 'AFFILIATE', ownerId: sellerParam }));
      return next;
    }, { replace: true });
  }, [sellerParam, setParams]);
  const accountRef = parseRefKey(accountParam);

  if (phone && section === 'BALANCES' && accountRef) {
    return <PhoneAccountPage account={accountRef} />;
  }
  return (
    <AccountsBoard
      phone={phone}
      section={section}
      accountRef={accountRef}
      orderParam={orderParam}
      canOpenOrder={role === 'SUPERADMIN'}
      onSection={(next) => patchParams({ bolim: next === 'TRAIL' ? 'izi' : null }, false)}
      onAccount={(ref, push) => patchParams({ hisob: refKey(ref), bolim: null }, !push)}
      onOrder={(number) => patchParams({ buyurtma: number, bolim: 'izi' }, false)}
    />
  );
}

interface BoardProps {
  phone: boolean;
  section: Section;
  accountRef: AccountRef | null;
  orderParam: string | null;
  canOpenOrder: boolean;
  onSection: (section: Section) => void;
  onAccount: (ref: AccountRef, push: boolean) => void;
  onOrder: (number: string | null) => void;
}

function AccountsBoard({ phone, section, accountRef, orderParam, canOpenOrder, onSection, onAccount, onOrder }: BoardProps) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const nameOf = useAccountName();
  const checkLabel = useCheckLabel();
  const now = useMinuteNow();
  const [state, setState] = useState<ListState>(DEFAULT_STATE);
  const [search, setSearch] = useState('');
  const [phoneLimit, setPhoneLimit] = useState(ACCOUNTS_PAGE);
  const [panel, setPanel] = useState<PanelTarget | null>(null);
  const [sheet, setSheet] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const debounced = useDebouncedValue(search.trim(), 300);

  const balances = section === 'BALANCES';
  const listState = useMemo<ListState>(() => ({
    ...state,
    search: debounced,
    ...(phone ? { page: 1, limit: phoneLimit } : {}),
  }), [state, debounced, phone, phoneLimit]);

  const overview = useAccountsOverviewQuery();
  const withdrawals = useOpenWithdrawalsQuery();
  const returnDays = useReturnWindowQuery().data ?? null;
  const refusalFee = useTariffNoteQuery().data?.refusalFee ?? null;
  const list = useAccountsList(overview.data, listState, balances);
  const sellerIds = useMemo(() => (state.group === 'SELLERS' ? (list.data?.rows ?? []).map((row) => row.ref.ownerId ?? '').filter(Boolean) : []), [state.group, list.data]);
  const lastWithdrawals = useLastWithdrawals(sellerIds);
  const exporter = useAccountsExportMutation();
  const showSkeleton = useDelayed(overview.isPending || list.isPending);

  const overviewData = overview.data ?? null;
  const latestCheck = overviewData?.check ?? null;
  const pilot = Boolean(overviewData && visibleAccounts(overviewData) === 0);
  const diffs = diffTypes(latestCheck, TYPE_ORDER);

  // Tanlangan hisob: URL dagi, bo'lmasa — mavjudi manfiy birinchi hisob, bo'lmasa ro'yxat boshi (faqat desktop/planshet).
  const rows = list.data?.rows ?? [];
  const fallback = rows.find((row) => row.account.available < 0) ?? rows[0] ?? null;
  const selected = accountRef ?? (phone ? null : fallback?.ref ?? null);
  const selectedKey = selected ? refKey(selected) : null;

  const changeState = (patch: Partial<ListState>) => {
    setState((current) => ({ ...current, ...patch }));
    if (patch.group || 'entries' in patch) setPhoneLimit(ACCOUNTS_PAGE);
  };
  const changeSearch = (value: string) => {
    setSearch(value);
    setState((current) => ({ ...current, page: 1 }));
    setPhoneLimit(ACCOUNTS_PAGE);
  };
  const openPanel = (ref: AccountRef, account: Pick<FinanceAccount, 'hold' | 'available'>) => {
    setPanel({ ref, name: nameOf(ref, true), hold: account.hold, available: account.available });
  };

  const runExport = (format: ExportFormat) => {
    setSheet(false);
    setMenuOpen(false);
    exporter.mutate({ format, day: tashkentDate() }, {
      onSuccess: (file) => notification.success({
        title: t('fac.toast.exported'),
        description: overviewData ? t('fac.toast.exportedAccounts', { file: file.fileName, count: visibleAccounts(overviewData) }) : file.fileName,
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
  const accountOf = (ref: AccountRef) => rows.find((row) => row.key === refKey(ref))?.account ?? null;

  let content;
  if (!balances) {
    content = <OrderTrail number={orderParam} phone={phone} canOpenOrder={canOpenOrder} onFind={onOrder} onOpenAccount={(ref) => onAccount(ref, true)} />;
  } else {
    content = (
      <>
        <BalancesSummary
          overview={overview}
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
                state={{ ...listState, search }}
                data={list.data}
                status={list}
                withdrawals={lastWithdrawals}
                selectedKey={selectedKey}
                phone={phone}
                showSkeleton={showSkeleton}
                onSearch={changeSearch}
                onState={changeState}
                onSelect={(row) => onAccount(row.ref, phone)}
                onMore={phone && phoneLimit < PHONE_MAX ? () => setPhoneLimit((value) => Math.min(PHONE_MAX, value + ACCOUNTS_PAGE)) : undefined}
              />
            </div>
            {!phone && selected ? (
              <div className={styles.splitSide}>
                <AccountCard key={selectedKey} account={selected} onAllEntries={(account) => openPanel(selected, account)} />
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
        <DiffBanner diffs={diffs} label={checkLabel(latestCheck as BalanceCheck)} onOpen={() => openPanel(diffAccount.ref, accountOf(diffAccount.ref) ?? diffAccount)} />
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
          account={panel.ref}
          title={t('fac.entries.title', { name: panel.name })}
          subtitle={t('fac.entries.sub', { type: t(`fac.typeOne.${panel.ref.type}`), hold: money(panel.hold), available: money(panel.available) })}
          onClose={() => setPanel(null)}
        />
      ) : null}
      {sheet ? (
        <Dialog
          open
          title={t('fac.actions.title')}
          description={overviewData ? t('fac.actions.sub', { count: visibleAccounts(overviewData), time: tashkentClock(Date.parse(overviewData.generatedAt)) }) : undefined}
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

/** Kechki tekshiruvda farqi bor birinchi hisob (yozuvlar paneli shu hisobni ochadi; ro'yxat farq kamayishi bo'yicha). */
function pickDiffAccount(check: BalanceCheck | null, types: readonly AccountType[]): { ref: AccountRef; hold: number; available: number } | null {
  if (!check || !types.length) return null;
  const row = check.accountDiffs.find((account) => account.type === types[0]);
  if (!row) return null;
  return { ref: { type: row.type, ownerId: row.ownerId }, hold: row.hold, available: row.available };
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
function PhoneAccountPage({ account }: { account: AccountRef }) {
  const { t } = useTranslation();
  const nameOf = useAccountName();
  const [panel, setPanel] = useState<PanelTarget | null>(null);
  const [loaded, setLoaded] = useState(false);
  const onLoaded = useCallback(() => setLoaded(true), []);
  usePageBack({ path: '/finance/accounts', label: t('nav.accounts') });
  usePageTitle(loaded ? nameOf(account, true) : t('nav.accounts'));
  return (
    <div className={styles.page} data-layout="phone">
      <AccountCard
        account={account}
        onLoaded={onLoaded}
        onAllEntries={(data) => setPanel({ ref: account, name: nameOf(account, true), hold: data.hold, available: data.available })}
      />
      {panel ? (
        <EntriesPanel
          open
          account={panel.ref}
          title={t('fac.entries.title', { name: panel.name })}
          subtitle={t('fac.entries.sub', { type: t(`fac.typeOne.${panel.ref.type}`), hold: money(panel.hold), available: money(panel.available) })}
          onClose={() => setPanel(null)}
        />
      ) : null}
    </div>
  );
}
