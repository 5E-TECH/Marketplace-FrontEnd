import { useMemo } from 'react';
import { useAccountsOverviewQuery } from '../../../features/financeAccounts/api/accountsQueries';
import { isOwnerId, refKey } from '../../../features/financeAccounts/lib/ledgerView';
import type { AccountRef, AccountsOverview, AccountType, FinanceAccount } from '../../../features/financeAccounts/model/accountTypes';
import { useAccountName } from '../../../features/financeAccounts/ui/helpers';

/** Ro'yxat guruhi va «Yozuvi bor / yo‘q» filtri. */
export type AccountGroup = 'SELLERS' | 'WHOLESALERS' | 'PLATFORM';
export type EntriesFilter = 'WITH' | 'WITHOUT';
export const GROUPS: readonly AccountGroup[] = ['SELLERS', 'WHOLESALERS', 'PLATFORM'];

/** Dizayn: «1–9 / 32 ta hisob» — sahifada 9 ta hisob. */
export const ACCOUNTS_PAGE = 9;
/** Backend sahifa chegarasi (`limit ≤ 100`): egalar shundan ko'p bo'lmasa — ro'yxat bitta so'rovda to'liq keladi. */
export const OWNERS_MAX = 100;

export interface ListState {
  group: AccountGroup;
  entries?: EntriesFilter;
  search: string;
  sortDesc: boolean;
  page: number;
  limit: number;
}

export interface AccountListRow {
  key: string;
  ref: AccountRef;
  account: FinanceAccount;
  name: string;
  hasEntries: boolean;
}

export interface AccountsListData {
  rows: AccountListRow[];
  total: number;
  totals: { hold: number; available: number };
  counts: Record<AccountGroup, number> & { WITH: number; WITHOUT: number | null };
  /** Ro'yxat to'liq (bitta sahifada): qidiruv, saralash va «Yozuvi yo‘q» ekranda; aks holda — faqat ID bo'yicha. */
  complete: boolean;
}

const GROUP_TYPE: Record<Exclude<AccountGroup, 'PLATFORM'>, AccountType> = { SELLERS: 'AFFILIATE', WHOLESALERS: 'WHOLESALER' };
/** Platforma hisoblari (dizayn tartibi); `COD_CLEARING` — texnik hisob, ro'yxatga kirmaydi. */
const PLATFORM_TYPES: readonly AccountType[] = ['CALL_CENTER', 'ELCHI', 'TAX', 'PLATFORM_SERVICE'];

/** Tizim hisobi qatori turlar jamidan (bitta hisob — kesh qiymatlari aynan). */
function systemAccount(overview: AccountsOverview, type: AccountType): FinanceAccount {
  const row = overview.types.find((item) => item.type === type);
  return {
    accountId: row?.accountId ?? null, type, ownerId: null, hold: row?.hold ?? 0, available: row?.available ?? 0, balance: row?.balance ?? 0,
    reversed: row?.reversed ?? 0, feeHeld: row?.feeHeld ?? 0, nightlyDiff: row?.nightlyDiff ?? null, createdAt: null,
  };
}

/** Ekrandagi hisoblar soni: texnik kliring hisobi (`COD_CLEARING`) kirmaydi. */
export const visibleAccounts = (overview: AccountsOverview) => overview.types.filter((row) => !row.technical).reduce((total, row) => total + row.accountCount, 0);

const ownerCount = (overview: AccountsOverview | undefined, type: AccountType) => overview?.types.find((item) => item.type === type)?.accountCount ?? 0;

/**
 * «Hisoblar» ro'yxati backend BE-62 dan: sotuvchilar va optovik — `GET /admin/finance/accounts?type=…` egalar sahifasi
 * (balans kamayishi bo'yicha), platforma — turlar jamidagi tizim hisoblari. Egalar ≤ 100 bo'lsa — bitta so'rovda
 * hammasi, ism qidiruvi, «Mavjud» bo'yicha saralash va sahifalash ekranda; ko'p bo'lsa — server sahifasi, qidiruv
 * faqat ega ID si (`ownerId`). Ism — FE ma'lumotnomasidan (backend bermaydi).
 */
export function useAccountsList(overview: AccountsOverview | undefined, state: ListState, enabled: boolean) {
  const nameOf = useAccountName();
  const owners = state.group !== 'PLATFORM';
  const type = owners ? GROUP_TYPE[state.group as Exclude<AccountGroup, 'PLATFORM'>] : null;
  const count = type ? ownerCount(overview, type) : 0;
  const complete = !owners || count <= OWNERS_MAX;
  const idSearch = isOwnerId(state.search.trim()) ? state.search.trim() : undefined;
  const query = type
    ? complete
      ? { type, page: 1, limit: OWNERS_MAX }
      : { type, ownerId: idSearch, page: idSearch ? 1 : state.page, limit: state.limit }
    : {};
  const ownersQuery = useAccountsOverviewQuery(query, enabled && Boolean(overview) && owners);

  const data = useMemo<AccountsListData | null>(() => {
    if (!overview) return null;
    const counts = {
      SELLERS: ownerCount(overview, 'AFFILIATE'),
      WHOLESALERS: ownerCount(overview, 'WHOLESALER'),
      PLATFORM: PLATFORM_TYPES.length,
      WITH: 0,
      WITHOUT: null as number | null,
    };
    let base: AccountListRow[];
    if (owners) {
      const page = ownersQuery.data?.owners;
      if (!page || (complete && ownersQuery.isPlaceholderData)) return null;
      base = page.items.map((account) => {
        const ref = { type: account.type, ownerId: account.ownerId };
        return { key: refKey(ref), ref, account, name: nameOf(ref), hasEntries: true };
      });
      counts.WITH = count;
      if (!complete) {
        const typeTotal = overview.types.find((item) => item.type === type);
        const totals = idSearch
          ? { hold: base.reduce((sum, row) => sum + row.account.hold, 0), available: base.reduce((sum, row) => sum + row.account.available, 0) }
          : { hold: typeTotal?.hold ?? 0, available: typeTotal?.available ?? 0 };
        return { rows: state.entries === 'WITHOUT' ? [] : base, total: state.entries === 'WITHOUT' ? 0 : page.total, totals, counts, complete };
      }
    } else {
      base = PLATFORM_TYPES.map((item) => {
        const account = systemAccount(overview, item);
        const ref = { type: item, ownerId: null };
        return { key: refKey(ref), ref, account, name: nameOf(ref), hasEntries: account.accountId !== null };
      });
      counts.WITH = base.filter((row) => row.hasEntries).length;
      counts.WITHOUT = base.length - counts.WITH;
    }
    const needle = state.search.trim().toLocaleLowerCase('uz');
    const matched = base.filter((row) => !needle || row.ref.ownerId === state.search.trim() || row.name.toLocaleLowerCase('uz').includes(needle));
    const filtered = matched.filter((row) => !state.entries || (state.entries === 'WITH' ? row.hasEntries : !row.hasEntries));
    const direction = state.sortDesc ? -1 : 1;
    filtered.sort((a, b) => direction * (a.account.available - b.account.available) || b.account.hold - a.account.hold || a.name.localeCompare(b.name, 'uz'));
    const start = (state.page - 1) * state.limit;
    return {
      rows: filtered.slice(start, start + state.limit),
      total: filtered.length,
      totals: { hold: filtered.reduce((sum, row) => sum + row.account.hold, 0), available: filtered.reduce((sum, row) => sum + row.account.available, 0) },
      counts,
      complete,
    };
  }, [overview, owners, ownersQuery.data, ownersQuery.isPlaceholderData, nameOf, count, complete, type, idSearch, state]);

  return {
    data,
    isPending: owners ? ownersQuery.isPending : !overview,
    isFetching: ownersQuery.isFetching,
    isError: owners && ownersQuery.isError,
    error: ownersQuery.error,
    refetch: () => void ownersQuery.refetch(),
  };
}
