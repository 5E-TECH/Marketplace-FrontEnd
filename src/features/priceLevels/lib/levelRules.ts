import type { DeliveryMode } from '../../adminProducts/model/adminProductTypes';
import { POLICY_KEYS, type PolicyValues } from '../../categories/api/categoryPolicyApi';
import { tariffFor } from '../../platformSettings/lib/deliveryRules';
import type { ElchiTariffRow } from '../../platformSettings/model/platformSettingsTypes';

/**
 * Narx siyosati darajalari (TZ 2.4, NRX-8, BE-09): global → kategoriya → mahsulot; bo'sh (`null`) qiymat yuqori
 * darajadan. Hisob backend `paramsFor` va `deliveryView` nusxasi — ekran faqat ko'rsatadi, yakuniy tekshiruv serverda
 * (`assertVisibleWithinTariff`, 400 — xabari ekranda o'zgarishsiz).
 */

export type LevelKind = 'GLOBAL' | 'CATEGORY' | 'PRODUCT';
/** Qiymat qayerdan: shu darajaning o'zi, kategoriyadan yoki global sukutdan. */
export type LevelSource = 'own' | 'category' | 'global';
export type LevelKey = (typeof POLICY_KEYS)[number];
export type TariffInput = Pick<ElchiTariffRow, 'centerBase' | 'baseWeightGrams' | 'perExtraKg' | 'addressExtra'>;

export interface Resolved<T> {
  value: T;
  source: LevelSource;
}

export interface ResolvedLevel {
  deliveryMode: Resolved<DeliveryMode>;
  visibleCenter: Resolved<number>;
  visibleAddress: Resolved<number>;
  markupCapPercent: Resolved<number>;
}

/** Bo'sh qatlam: hamma qiymat yuqori darajadan. */
export const EMPTY_VALUES: PolicyValues = { markupCapPercent: null, deliveryMode: null, visibleCenter: null, visibleAddress: null };

/**
 * Daraja zanjiri (global → … → shu daraja) bo'yicha amaldagi qiymat va manbasi. Kategoriyaning otasi qatnashmaydi
 * (backend `layersFor`: global, mahsulot kategoriyasi, mahsulot).
 */
export function resolveLevel(global: PolicyValues, category: Partial<PolicyValues> | null, own: Partial<PolicyValues> | null, kind: LevelKind): ResolvedLevel {
  const pick = <K extends LevelKey>(key: K, fallback: NonNullable<PolicyValues[K]>): Resolved<NonNullable<PolicyValues[K]>> => {
    const ownValue = kind === 'GLOBAL' ? null : own?.[key] ?? null;
    if (ownValue !== null) return { value: ownValue as NonNullable<PolicyValues[K]>, source: 'own' };
    const categoryValue = kind === 'PRODUCT' ? category?.[key] ?? null : null;
    if (categoryValue !== null) return { value: categoryValue as NonNullable<PolicyValues[K]>, source: 'category' };
    return { value: (global[key] ?? fallback) as NonNullable<PolicyValues[K]>, source: kind === 'GLOBAL' ? 'own' : 'global' };
  };
  return {
    deliveryMode: pick('deliveryMode', 'PARTIAL'),
    visibleCenter: pick('visibleCenter', 0),
    visibleAddress: pick('visibleAddress', 0),
    markupCapPercent: pick('markupCapPercent', 0),
  };
}

export interface VisibleDelivery {
  center: number;
  address: number;
  tariffCenter: number;
  tariffAddress: number;
  /** Tovar narxiga yashirilgan qism (markazgacha bo'yicha). */
  hidden: number;
}

/**
 * Backend `deliveryView`: alohida — mijoz tarifni to'liq ko'radi; bepul — 0; qisman — markazgacha (tarifdan oshmaydi),
 * eshikkacha = eshik tarifi − yashirilgan qism (yozilgan eshikkacha summasi hisobda qatnashmaydi).
 */
export function visibleDelivery(mode: DeliveryMode, center: number, tariff: TariffInput, weightGrams: number): VisibleDelivery {
  const tariffCenter = tariffFor(tariff, weightGrams, false);
  const tariffAddress = tariffFor(tariff, weightGrams, true);
  if (mode === 'SEPARATE') return { center: tariffCenter, address: tariffAddress, tariffCenter, tariffAddress, hidden: 0 };
  if (mode === 'FREE') return { center: 0, address: 0, tariffCenter, tariffAddress, hidden: tariffCenter };
  const visibleCenter = Math.min(center, tariffCenter);
  return { center: visibleCenter, address: tariffAddress - (tariffCenter - visibleCenter), tariffCenter, tariffAddress, hidden: tariffCenter - visibleCenter };
}

/** Jadval qatori: mijoz ko'radigan summalar va har birining manbasi (qisman rejimda eshikkacha markazgachadan kelib chiqadi). */
export interface LevelView {
  mode: Resolved<DeliveryMode>;
  center: Resolved<number>;
  address: Resolved<number>;
  markup: Resolved<number>;
  tariffCenter: number;
  tariffAddress: number;
  /** Shu darajada yozilgan eshikkacha summasi hisobdagidan farq qiladi (qisman rejim qoidasi buzilgan). */
  storedAddress: number | null;
}

export function levelView(resolved: ResolvedLevel, own: Partial<PolicyValues> | null, tariff: TariffInput, weightGrams: number): LevelView {
  const mode = resolved.deliveryMode;
  const visible = visibleDelivery(mode.value, resolved.visibleCenter.value, tariff, weightGrams);
  const partial = mode.value === 'PARTIAL';
  const centerSource = partial ? resolved.visibleCenter.source : mode.source;
  const ownAddress = own?.visibleAddress ?? null;
  const addressSource: LevelSource = partial ? (ownAddress !== null ? 'own' : centerSource) : mode.source;
  return {
    mode,
    center: { value: visible.center, source: centerSource },
    address: { value: visible.address, source: addressSource },
    markup: resolved.markupCapPercent,
    tariffCenter: visible.tariffCenter,
    tariffAddress: visible.tariffAddress,
    storedAddress: partial && ownAddress !== null && ownAddress !== visible.address ? ownAddress : null,
  };
}

export type LevelError = 'overCenter' | 'overAddress' | 'partialAddress' | 'markupRange';

export interface LevelCheck {
  center: LevelError | null;
  address: LevelError | null;
  markup: LevelError | null;
  /** Qisman rejimda eshikkacha bo'lishi kerak bo'lgan summa (markazgacha + eshik qo'shimchasi). */
  expectedAddress: number | null;
  tariffCenter: number;
  tariffAddress: number;
}

/**
 * Saqlashdan oldingi tekshiruv — backend `assertVisibleWithinTariff` bilan bir xil: shu darajada yozilgan summa tarifdan
 * (kategoriya — bazaviy og'irlik, mahsulot — o'z og'irligi) oshmaydi; eshikkacha yuborilsa va natijaviy rejim qisman
 * bo'lsa — eshikkacha = amaldagi markazgacha + eshik qo'shimchasi.
 */
export function checkDraft(input: {
  draft: PolicyValues;
  global: PolicyValues;
  category: Partial<PolicyValues> | null;
  kind: Exclude<LevelKind, 'GLOBAL'>;
  tariff: TariffInput;
  weightGrams: number;
  sendsAddress: boolean;
}): LevelCheck {
  const { draft, tariff, weightGrams } = input;
  const tariffCenter = tariffFor(tariff, weightGrams, false);
  const tariffAddress = tariffFor(tariff, weightGrams, true);
  const center = draft.visibleCenter !== null && draft.visibleCenter > tariffCenter ? 'overCenter' : null;
  let address: LevelError | null = draft.visibleAddress !== null && draft.visibleAddress > tariffAddress ? 'overAddress' : null;
  const resolved = resolveLevel(input.global, input.category, draft, input.kind);
  const expectedAddress = resolved.deliveryMode.value === 'PARTIAL' ? visibleDelivery('PARTIAL', resolved.visibleCenter.value, tariff, weightGrams).address : null;
  if (!address && !center && input.sendsAddress && draft.visibleAddress !== null && expectedAddress !== null && draft.visibleAddress !== expectedAddress) address = 'partialAddress';
  const markupValue = draft.markupCapPercent;
  const markup = markupValue !== null && !(Number.isFinite(markupValue) && markupValue >= 0 && markupValue <= 100 && Math.abs(Math.round(markupValue * 100) - markupValue * 100) < 1e-6) ? 'markupRange' : null;
  return { center, address, markup, expectedAddress, tariffCenter, tariffAddress };
}

/** Darajaga yuboriladigan kalitlar: mahsulotda ustama yo'q (backend `ProductPricePolicyDto`). */
export const levelKeys = (kind: Exclude<LevelKind, 'GLOBAL'>): readonly LevelKey[] => (kind === 'PRODUCT' ? ['deliveryMode', 'visibleCenter', 'visibleAddress'] : POLICY_KEYS);

/**
 * PUT tanasi: faqat o'zgargan kalitlar (`null` — merosga qaytarish). Qisman rejimda eshikkacha shu darajada yozilgan
 * bo'lsa, markazgacha yoki rejim o'zgarganda u ham yuboriladi — server qoidani tekshirsin (yozilgan summa eskirib
 * qolmasin).
 */
export function draftBody(initial: PolicyValues, draft: PolicyValues, kind: Exclude<LevelKind, 'GLOBAL'>, partial: boolean): Partial<PolicyValues> {
  const body: Partial<PolicyValues> = {};
  for (const key of levelKeys(kind)) if (draft[key] !== initial[key]) Object.assign(body, { [key]: draft[key] });
  const touchesCenter = body.visibleCenter !== undefined || body.deliveryMode !== undefined;
  if (partial && touchesCenter && body.visibleAddress === undefined && draft.visibleAddress !== null) body.visibleAddress = draft.visibleAddress;
  return body;
}

/** Shu darajada o'z qiymati bormi (birortasi bo'lsa — «Merosga qaytarish» ma'noli). */
export const hasOwn = (values: Partial<PolicyValues> | null | undefined) => Boolean(values) && POLICY_KEYS.some((key) => (values?.[key] ?? null) !== null);

/** Audit yozuvidan bitta o'zgarish (`meta.before` → `meta.after`). */
export interface LevelChange {
  key: LevelKey;
  before: number | string | null;
  after: number | string | null;
}

/** Ikki qatlam orasidagi farq (audit `before`/`after` — `policyView` yoki qisman qatlam). */
export function layerChanges(before: Partial<PolicyValues> | null, after: Partial<PolicyValues> | null): LevelChange[] {
  return POLICY_KEYS
    .filter((key) => after !== null && key in after)
    .map((key) => ({ key, before: before?.[key] ?? null, after: after?.[key] ?? null }))
    .filter((change) => change.before !== change.after);
}
