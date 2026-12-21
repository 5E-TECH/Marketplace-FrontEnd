/**
 * «Operatorlar jamoasi» (FE-15, admin-operatorlar-jamoasi): jonli holat — BE-13/BE-25 `queue-summary`; softfon hisobi
 * va har operator ko'rsatkichlari — taklif (docs/api-taklif/fe-15-admin-foydalanuvchilar.md §13).
 */
export type WorkState = 'ONLINE' | 'BREAK' | 'OFFLINE';
export type ActivityKind = 'CONNECTING' | 'RINGING' | 'IN_CALL' | 'WRAP_UP' | 'IDLE';

export interface OperatorLive {
  operatorId: string;
  /** `queue-summary` dagi ism (to'liq bo'lishi mumkin — ko'rsatishda qisqartiriladi). */
  name: string;
  state: WorkState;
  /** Taklif: holat qachondan («13:15 dan»); backend bermasa — null. */
  since: string | null;
  activeBookings: number;
  maxBookings: number;
  scheduledCalls: number;
  /** Telefoniya ulanmagan bo'lsa — null. */
  activity: { kind: ActivityKind; leadId: string | null; since: string | null } | null;
}

/** Ish joyi: brauzer softfoni (WebRTC), stol telefoni (SIP); mobil ilova — 2-bosqich. */
export type Workspace = 'BROWSER' | 'SIP' | 'APP';
export const WORKSPACES: readonly Workspace[] = ['BROWSER', 'SIP', 'APP'];

/** Softfon hisobi holati: serverda ro'yxatda, ulanmagan, o'chirilgan (blokda). */
export type SoftphoneStatus = 'REGISTERED' | 'UNREGISTERED' | 'DISABLED';
export const SOFTPHONE_STATUSES: readonly SoftphoneStatus[] = ['REGISTERED', 'UNREGISTERED', 'DISABLED'];

/**
 * Softfon hisobi — faqat nazoratchi jamoasi taklifida (§14, `GET /supervisor/team`). Admin panelida backendda bor
 * operator telefoni ishlatiladi (FE-105, `operatorPhone.ts`).
 */
export interface Softphone {
  operatorId: string;
  /** SIP hisob — operator ID sidan («2088»). */
  account: string;
  status: SoftphoneStatus;
  /** Shu holat qachondan (ro'yxatdan o'tgan payt). */
  since: string | null;
  workspace: Workspace;
  /** Hali birinchi marta ulanmagan (yangi operator: «birinchi kirishda ulanadi»). */
  neverConnected: boolean;
  /** Ish joyi o'zgarishi suhbat tugagach kuchga kiradi. */
  pendingWorkspace: Workspace | null;
}

export type StatsPeriod = 'today' | 'week';

/**
 * Operator ko'rsatkichlari — BE-46/BE-55 `groupBy=OPERATOR` qatoridan (`operatorsApi.parseOperatorMetricsRow`): `valid` —
 * `worked`, `sold` / `shipped` — `delivered` / `delivered + refused`. Backend qatorni faqat davrda faoliyati bo'lgan operatorga beradi; qatori yo'q
 * operator ustunlarida «—» (dizayn: «bugun kirmagan» — «—»).
 */
export interface OperatorStatsRow {
  operatorId: string;
  attempts: number;
  confirmed: number;
  /** Tasdiq foizi maxraji: shu davrda ishlagan yaroqli lidlar. */
  valid: number;
  approveRate: number | null;
  firstCallMedianMinutes: number | null;
  /** Taklif (fe-11): sotilish foizi — mijoz olgan (`sold`) / jo'natilgan (`shipped`) buyurtmalar; yo'q — null. */
  sold?: number | null;
  shipped?: number | null;
  /** Taklif (fe-11): suhbat bo'lgan urinishlar — «25 suhbat, 13 javobsiz»; yo'q — null. */
  answered?: number | null;
}
